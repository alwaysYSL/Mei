import { ApiError, streamChat } from "../../core/api/client";
import type { ChatError } from "../../core/api/errors";
import { buildChatBody } from "../../core/api/request-builder";
import { buildContext } from "../../core/context/context-builder";
import { db, newId } from "../../core/db/db";
import { activePath } from "../../core/db/repositories/conversations";
import { rememberRejectedParam } from "../../core/db/repositories/providers";
import { getSettings } from "../../core/db/repositories/settings";
import type { Conversation, Message, MessageError, TokenUsage } from "../../core/db/types";
import { holdAwake, releaseAwake } from "../../core/platform/keep-awake";
import { readApiKey } from "../../core/platform/secrets";
import { currentQuota, useLive } from "../../stores/live";

// Mesin chat (docs/BLUEPRINT.md 4.A, 8, 10).
// - Satu stream aktif per percakapan.
// - Isi pesan disimpan ke database setiap ±1 detik selama streaming; UI membaca store `live`.
// - 429: pesan diantrekan dan dikirim ulang otomatis sekali setelah retry-after (8.G).
// - 400 karena parameter opsional: ulangi sekali tanpa parameter itu dan ingat per model (8.C).

const SAVE_EVERY_MS = 1000;
const DEFAULT_RETRY_S = 30;

const controllers = new Map<string, AbortController>();
const queueTimers = new Map<string, ReturnType<typeof setTimeout>>();

export class NoModelError extends Error {
  constructor() {
    super("Belum ada model yang dipilih.");
    this.name = "NoModelError";
  }
}

const titleFrom = (text: string) => {
  const one = text.replace(/\s+/g, " ").trim();
  return one.length > 60 ? `${one.slice(0, 57).trimEnd()}…` : one || "Chat baru";
};

/** Mengirim pesan pengguna. Membuat percakapan baru jika `conversationId` null. Mengembalikan id percakapan. */
export async function sendMessage(conversationId: string | null, text: string): Promise<string> {
  const settings = await getSettings();
  const now = Date.now();
  let conv: Conversation | undefined = conversationId ? await db.conversations.get(conversationId) : undefined;
  const modelRef = conv?.modelRef ?? settings.defaultModelRef;
  const model = modelRef ? await db.models.get(modelRef) : undefined;
  if (!model) throw new NoModelError();

  if (!conv) {
    conv = {
      id: newId(),
      title: titleFrom(text),
      titleSource: "auto",
      modelRef: model.id,
      persona: settings.defaultPersona,
      customInstructions: "",
      params: {},
      currentLeafId: null,
      pinned: false,
      archived: false,
      createdAt: now,
      updatedAt: now,
    };
  }
  if (useLive.getState().active[conv.id]) throw new Error("Mei masih menjawab di percakapan ini.");

  const user: Message = {
    id: newId(), conversationId: conv.id, parentId: conv.currentLeafId, role: "user", content: text.trim(),
    reasoning: null, status: "complete", error: null, finishReason: null, providerId: null, modelId: null, usage: null,
    createdAt: now, updatedAt: now,
  };
  const assistant: Message = {
    id: newId(), conversationId: conv.id, parentId: user.id, role: "assistant", content: "", reasoning: null,
    status: "streaming", error: null, finishReason: null, providerId: model.providerId, modelId: model.modelId, usage: null,
    createdAt: now + 1, updatedAt: now + 1,
  };
  const saved: Conversation = { ...conv, modelRef: conv.modelRef ?? model.id, currentLeafId: assistant.id, updatedAt: now };

  await db.transaction("rw", db.conversations, db.messages, async () => {
    await db.conversations.put(saved);
    await db.messages.bulkAdd([user, assistant]);
  });

  useLive.getState().setActive(saved.id, assistant.id);
  void runAssistant(assistant.id);
  return saved.id;
}

/** Menghentikan stream atau membatalkan antrean di percakapan ini. */
export async function stopConversation(conversationId: string) {
  const id = useLive.getState().active[conversationId];
  if (!id) return;
  const c = controllers.get(id);
  if (c) {
    c.abort();
    return;
  }
  const t = queueTimers.get(id);
  if (t) {
    clearTimeout(t);
    queueTimers.delete(id);
    await db.messages.update(id, { status: "stopped", error: null, updatedAt: Date.now() });
    useLive.getState().setActive(conversationId, null);
  }
}

/** Mengulang jawaban yang gagal atau terputus di pesan yang sama. */
export async function retryMessage(messageId: string, opts: { modelRef?: string } = {}) {
  const msg = await db.messages.get(messageId);
  if (!msg || msg.role !== "assistant") return;
  if (useLive.getState().active[msg.conversationId]) return;
  const t = queueTimers.get(messageId);
  if (t) clearTimeout(t);
  queueTimers.delete(messageId);

  const patch: Partial<Message> = { content: "", reasoning: null, reasoningMs: null, status: "streaming", error: null, finishReason: null, usage: null, updatedAt: Date.now() };
  if (opts.modelRef) {
    const model = await db.models.get(opts.modelRef);
    if (!model) return;
    patch.providerId = model.providerId;
    patch.modelId = model.modelId;
    await db.conversations.update(msg.conversationId, { modelRef: model.id });
  }
  await db.messages.update(messageId, patch);
  useLive.getState().setActive(msg.conversationId, messageId);
  void runAssistant(messageId);
}

async function fail(msg: Message, error: MessageError, status: Message["status"] = "error") {
  await db.messages.update(msg.id, { status, error, updatedAt: Date.now() });
}

function toMessageError(e: ChatError): MessageError {
  return { code: e.code, message: e.message, status: e.status };
}

async function runAssistant(messageId: string, attempt = { rate: 0, param: 0 }): Promise<void> {
  const live = useLive.getState();
  const msg = await db.messages.get(messageId);
  if (!msg) return;
  const conv = await db.conversations.get(msg.conversationId);
  const finish = () => {
    live.setActive(msg.conversationId, null);
    live.clearLive(msg.id);
  };
  if (!conv) return finish();

  const modelRef = conv.modelRef;
  const model = modelRef ? await db.models.get(modelRef) : undefined;
  const provider = model ? await db.providers.get(model.providerId) : undefined;
  if (!model || !provider || !model.available || !provider.enabled) {
    await fail(msg, { code: "no_model", message: "" });
    return finish();
  }
  const key = await readApiKey(provider.id);
  if (key.status !== "ok") {
    await fail(msg, { code: "missing_key", message: key.status === "unreadable" ? key.error : "" });
    return finish();
  }

  // Kuota sudah diketahui habis: antrekan sampai reset tanpa mengirim request.
  const quota = currentQuota(useLive.getState().rates[model.id]);
  if (quota && quota.remaining <= 0 && quota.resetAt && attempt.rate === 0) {
    return queue(msg, quota.resetAt + 1000, attempt, { code: "rate_limit", message: "" });
  }

  const settings = await getSettings();
  const all = await db.messages.where("conversationId").equals(conv.id).toArray();
  const path = activePath(all, msg.parentId);
  const ctx = buildContext({
    path,
    persona: conv.persona,
    userName: settings.userName,
    address: settings.address,
    globalInstructions: settings.globalInstructions,
    customInstructions: conv.customInstructions,
    modelName: model.name,
    providerName: provider.name,
    contextLength: model.contextLength,
    maxTokens: conv.params.maxTokens,
  });
  const body = buildChatBody({
    modelId: model.modelId,
    messages: ctx.messages,
    params: conv.params,
    providerOptions: provider.options,
    rejectedParams: model.overrides.rejectedParams,
  });

  const controller = new AbortController();
  controllers.set(msg.id, controller);
  if (settings.keepAwake) await holdAwake();

  let text = "";
  let reasoning = "";
  let reasoningStart: number | null = null;
  let reasoningMs: number | null = null;
  let finishReason: string | null = null;
  let usage: TokenUsage | null = null;
  let raf = 0;
  const flushLive = () => {
    raf = 0;
    useLive.getState().setLive(msg.id, { text, reasoning, reasoningStart, reasoningMs });
  };
  const scheduleLive = () => {
    if (!raf) raf = requestAnimationFrame(flushLive);
  };
  const saveTimer = setInterval(() => {
    void db.messages.update(msg.id, { content: text, reasoning: reasoning || null, reasoningMs, updatedAt: Date.now() });
  }, SAVE_EVERY_MS);

  await db.messages.update(msg.id, { contextTrimmed: ctx.trimmed });

  try {
    for await (const ev of streamChat({
      baseUrl: provider.baseUrl,
      apiKey: key.value,
      body,
      signal: controller.signal,
      onRate: (r) => useLive.getState().setRate(model.id, r),
    })) {
      if (ev.type === "reasoning") {
        reasoningStart ??= Date.now();
        reasoning += ev.text;
      } else if (ev.type === "text") {
        if (reasoningStart !== null && reasoningMs === null) reasoningMs = Date.now() - reasoningStart;
        text += ev.text;
      } else if (ev.type === "usage") usage = ev.usage;
      else if (ev.type === "finish") finishReason = ev.reason;
      scheduleLive();
    }
    if (reasoningStart !== null && reasoningMs === null) reasoningMs = Date.now() - reasoningStart;

    const exhausted = finishReason === "length" && !text.trim();
    await db.messages.update(msg.id, {
      content: text,
      reasoning: reasoning || null,
      reasoningMs,
      usage,
      finishReason,
      status: exhausted ? "error" : "complete",
      error: exhausted ? { code: "reasoning_exhausted", message: "" } : null,
      updatedAt: Date.now(),
    });
    await db.conversations.update(conv.id, { updatedAt: Date.now() });
  } catch (e) {
    const partial = { content: text, reasoning: reasoning || null, reasoningMs, usage, updatedAt: Date.now() };
    if ((e as Error).name === "AbortError") {
      await db.messages.update(msg.id, { ...partial, status: "stopped", error: null });
    } else {
      const err = e instanceof ApiError ? e.error : ({ code: "network", message: String((e as Error)?.message ?? e) } as ChatError);
      await db.messages.update(msg.id, partial);

      if (err.code === "rate_limit" && attempt.rate === 0 && !text) {
        cleanup();
        const r = currentQuota(useLive.getState().rates[model.id]);
        const at = err.retryAfter !== undefined ? Date.now() + err.retryAfter * 1000 : (r?.resetAt ?? Date.now() + DEFAULT_RETRY_S * 1000);
        return queue(msg, at + 500, attempt, toMessageError(err));
      }
      if (err.code === "bad_param" && err.rejectedParam && attempt.param === 0 && !text) {
        cleanup();
        await rememberRejectedParam(model.id, err.rejectedParam);
        return runAssistant(msg.id, { ...attempt, param: 1 });
      }
      await db.messages.update(msg.id, { status: err.code === "interrupted" ? "interrupted" : "error", error: toMessageError(err) });
    }
  }
  cleanup();
  finish();

  function cleanup() {
    clearInterval(saveTimer);
    if (raf) cancelAnimationFrame(raf);
    controllers.delete(messageId);
    if (settings.keepAwake) void releaseAwake();
  }
}

async function queue(msg: Message, at: number, attempt: { rate: number; param: number }, error: MessageError) {
  await db.messages.update(msg.id, { status: "queued", error: { ...error, retryAt: at }, updatedAt: Date.now() });
  useLive.getState().setActive(msg.conversationId, msg.id);
  const t = setTimeout(() => {
    queueTimers.delete(msg.id);
    void db.messages.update(msg.id, { status: "streaming", error: null }).then(() => runAssistant(msg.id, { ...attempt, rate: attempt.rate + 1 }));
  }, Math.max(0, at - Date.now()));
  queueTimers.set(msg.id, t);
}
