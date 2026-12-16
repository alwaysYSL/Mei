import { ApiError, streamChat } from "../../core/api/client";
import { findRejectedParam, type ChatError } from "../../core/api/errors";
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
// - Satu job per percakapan, diklaim secara sinkron sebelum await pertama, sehingga ketukan ganda
//   tidak bisa memulai dua stream dan tombol stop selalu punya sesuatu untuk dihentikan.
// - Isi pesan disimpan ke database setiap ±1 detik selama streaming; UI membaca store `live`.
// - 429: pesan diantrekan dan dikirim ulang otomatis sekali setelah retry-after (8.G).
// - 400 karena parameter opsional yang dikirim: ulangi sekali tanpa parameter itu dan ingat per model (8.C).

const SAVE_EVERY_MS = 1000;
const DEFAULT_RETRY_S = 30;
/** Penanda job yang sudah diklaim tetapi pesan assistant-nya belum dibuat. */
const PENDING = "pending";

interface Job {
  conversationId: string;
  messageId: string;
  controller: AbortController;
  queueTimer?: ReturnType<typeof setTimeout>;
}

const jobs = new Map<string, Job>();

export class NoModelError extends Error {
  constructor() {
    super("Belum ada model yang dipilih.");
    this.name = "NoModelError";
  }
}

export class BusyError extends Error {
  constructor() {
    super("Mei masih menjawab di percakapan ini.");
    this.name = "BusyError";
  }
}

function claim(conversationId: string, messageId: string): Job {
  if (jobs.has(conversationId)) throw new BusyError();
  const job: Job = { conversationId, messageId, controller: new AbortController() };
  jobs.set(conversationId, job);
  useLive.getState().setActive(conversationId, messageId);
  return job;
}

function release(job: Job) {
  if (jobs.get(job.conversationId) !== job) return;
  jobs.delete(job.conversationId);
  if (job.queueTimer) clearTimeout(job.queueTimer);
  const live = useLive.getState();
  live.setActive(job.conversationId, null);
  live.clearLive(job.messageId);
}

const titleFrom = (text: string) => {
  const one = text.replace(/\s+/g, " ").trim();
  return one.length > 60 ? `${one.slice(0, 57).trimEnd()}…` : one || "Chat baru";
};

/** Mengirim pesan pengguna. Membuat percakapan baru jika `conversationId` null. Mengembalikan id percakapan. */
export async function sendMessage(conversationId: string | null, text: string): Promise<string> {
  let job: Job | null = conversationId ? claim(conversationId, PENDING) : null;
  try {
    const settings = await getSettings();
    const now = Date.now();
    let conv: Conversation | undefined = conversationId ? await db.conversations.get(conversationId) : undefined;
    const modelRef = conv?.modelRef ?? settings.defaultModelRef;
    const model = modelRef ? await db.models.get(modelRef) : undefined;
    if (!model) throw new NoModelError();

    if (!conv) {
      conv = {
        id: conversationId ?? newId(),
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
    job ??= claim(conv.id, PENDING);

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

    job.messageId = assistant.id;
    useLive.getState().setActive(saved.id, assistant.id);
    void runAssistant(job);
    return saved.id;
  } catch (e) {
    if (job) release(job);
    throw e;
  }
}

/** Menghentikan stream, persiapan request, atau antrean di percakapan ini. */
export async function stopConversation(conversationId: string) {
  const job = jobs.get(conversationId);
  if (!job) return;
  job.controller.abort();
  if (job.queueTimer) {
    clearTimeout(job.queueTimer);
    job.queueTimer = undefined;
    await db.messages.update(job.messageId, { status: "stopped", error: null, updatedAt: Date.now() });
    release(job);
  }
  // Selain antrean, runAssistant memeriksa sinyal setelah setiap langkah dan menutup job sendiri.
}

/** Mengulang jawaban yang gagal, terputus, atau diantrekan di pesan yang sama. */
export async function retryMessage(conversationId: string, messageId: string, opts: { modelRef?: string } = {}) {
  let job: Job;
  try {
    job = claim(conversationId, messageId);
  } catch {
    return;
  }
  try {
    const msg = await db.messages.get(messageId);
    if (!msg || msg.role !== "assistant") return release(job);

    const patch: Partial<Message> = { content: "", reasoning: null, reasoningMs: null, status: "streaming", error: null, finishReason: null, usage: null, updatedAt: Date.now() };
    if (opts.modelRef) {
      const model = await db.models.get(opts.modelRef);
      if (!model) return release(job);
      patch.providerId = model.providerId;
      patch.modelId = model.modelId;
      await db.conversations.update(conversationId, { modelRef: model.id });
    }
    await db.messages.update(messageId, patch);
  } catch (e) {
    release(job);
    throw e;
  }
  void runAssistant(job);
}

function toMessageError(e: ChatError): MessageError {
  return { code: e.code, message: e.message, status: e.status };
}

async function runAssistant(job: Job, attempt = { rate: 0, param: 0 }): Promise<void> {
  const id = job.messageId;
  const signal = job.controller.signal;
  let keepJob = false;
  let settled = false;
  let saveTimer: ReturnType<typeof setInterval> | null = null;
  let raf = 0;
  let held = false;

  const update = (patch: Partial<Message>) => db.messages.update(id, { ...patch, updatedAt: Date.now() });
  const settle = async (patch: Partial<Message>) => {
    settled = true;
    await update(patch);
  };
  const cleanupLocal = () => {
    if (saveTimer) clearInterval(saveTimer);
    saveTimer = null;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (held) void releaseAwake();
    held = false;
  };
  /** True jika pengguna menekan stop selama persiapan; pesan ditandai dihentikan. */
  const stoppedEarly = async () => {
    if (!signal.aborted) return false;
    await settle({ status: "stopped", error: null });
    return true;
  };

  let text = "";
  let reasoning = "";
  let reasoningStart: number | null = null;
  let reasoningMs: number | null = null;
  let finishReason: string | null = null;
  let usage: TokenUsage | null = null;

  try {
    const msg = await db.messages.get(id);
    if (!msg) {
      settled = true;
      return;
    }
    const conv = await db.conversations.get(msg.conversationId);
    if (!conv) {
      settled = true;
      return;
    }
    if (await stoppedEarly()) return;

    const model = conv.modelRef ? await db.models.get(conv.modelRef) : undefined;
    const provider = model ? await db.providers.get(model.providerId) : undefined;
    if (!model || !provider || !model.available || !provider.enabled) return void (await settle({ status: "error", error: { code: "no_model", message: "" } }));

    const key = await readApiKey(provider.id);
    if (await stoppedEarly()) return;
    if (key.status !== "ok") {
      return void (await settle({ status: "error", error: { code: "missing_key", message: key.status === "unreadable" ? key.error : "" } }));
    }

    // Kuota sudah diketahui habis: antrekan sampai reset tanpa mengirim request.
    const quota = currentQuota(useLive.getState().rates[model.id]);
    if (quota && quota.remaining <= 0 && quota.resetAt && attempt.rate === 0) {
      keepJob = settled = true;
      return await queue(job, quota.resetAt + 1000, attempt, { code: "rate_limit", message: "" });
    }

    const settings = await getSettings();
    const all = await db.messages.where("conversationId").equals(conv.id).toArray();
    const ctx = buildContext({
      path: activePath(all, msg.parentId),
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
    await update({ contextTrimmed: ctx.trimmed });
    if (await stoppedEarly()) return;

    if (settings.keepAwake) {
      held = true;
      await holdAwake();
    }
    const flushLive = () => {
      raf = 0;
      useLive.getState().setLive(id, { text, reasoning, reasoningStart, reasoningMs });
    };
    saveTimer = setInterval(() => {
      void db.messages.update(id, { content: text, reasoning: reasoning || null, reasoningMs, updatedAt: Date.now() });
    }, SAVE_EVERY_MS);

    try {
      for await (const ev of streamChat({
        baseUrl: provider.baseUrl,
        apiKey: key.value,
        body,
        signal,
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
        if (!raf) raf = requestAnimationFrame(flushLive);
      }
      if (reasoningStart !== null && reasoningMs === null) reasoningMs = Date.now() - reasoningStart;
      cleanupLocal();

      const exhausted = finishReason === "length" && !text.trim();
      await settle({
        content: text,
        reasoning: reasoning || null,
        reasoningMs,
        usage,
        finishReason,
        status: exhausted ? "error" : "complete",
        error: exhausted ? { code: "reasoning_exhausted", message: "" } : null,
      });
      await db.conversations.update(conv.id, { updatedAt: Date.now() });
    } catch (e) {
      cleanupLocal();
      const partial = { content: text, reasoning: reasoning || null, reasoningMs, usage };
      if ((e as Error).name === "AbortError") return void (await settle({ ...partial, status: "stopped", error: null }));

      const err = e instanceof ApiError ? e.error : ({ code: "network", message: String((e as Error)?.message ?? e) } as ChatError);
      if (err.code === "rate_limit" && attempt.rate === 0 && !text) {
        keepJob = settled = true;
        await update(partial);
        const r = currentQuota(useLive.getState().rates[model.id]);
        const at = err.retryAfter !== undefined ? Date.now() + err.retryAfter * 1000 : (r?.resetAt ?? Date.now() + DEFAULT_RETRY_S * 1000);
        return await queue(job, at + 500, attempt, toMessageError(err));
      }
      const param = err.code === "bad_param" ? findRejectedParam(err.message, Object.keys(body)) : undefined;
      if (param && attempt.param === 0 && !text) {
        keepJob = settled = true;
        await rememberRejectedParam(model.id, param);
        return await runAssistant(job, { ...attempt, param: 1 });
      }
      await settle({ ...partial, status: err.code === "interrupted" ? "interrupted" : "error", error: toMessageError(err) });
    }
  } catch (e) {
    // Kesalahan tak terduga (database, plugin): jangan biarkan pesan tertahan di "streaming".
    if (!settled) {
      settled = true;
      await update({ content: text, status: "error", error: { code: "network", message: String((e as Error)?.message ?? e) } }).catch(() => {});
    }
  } finally {
    cleanupLocal();
    if (!keepJob) release(job);
  }
}

async function queue(job: Job, at: number, attempt: { rate: number; param: number }, error: MessageError) {
  await db.messages.update(job.messageId, { status: "queued", error: { ...error, retryAt: at }, updatedAt: Date.now() });
  if (job.controller.signal.aborted) {
    await db.messages.update(job.messageId, { status: "stopped", error: null, updatedAt: Date.now() });
    return release(job);
  }
  job.queueTimer = setTimeout(() => {
    job.queueTimer = undefined;
    void (async () => {
      if (job.controller.signal.aborted) return;
      await db.messages.update(job.messageId, { status: "streaming", error: null });
      await runAssistant(job, { ...attempt, rate: attempt.rate + 1 });
    })().catch(() => release(job));
  }, Math.max(0, at - Date.now()));
}
