import { ApiError, streamChat } from "../../core/api/client";
import { findRejectedParam, type ChatError } from "../../core/api/errors";
import { buildChatBody } from "../../core/api/request-builder";
import { buildContext } from "../../core/context/context-builder";
import { db, newId } from "../../core/db/db";
import { activePath, childrenMap } from "../../core/db/repositories/conversations";
import { imageNumbers } from "../../core/db/repositories/attachments";
import { rememberRejectedParam } from "../../core/db/repositories/providers";
import { getSettings } from "../../core/db/repositories/settings";
import { TITLE_PROMPT } from "../../core/context/prompts";
import type { Attachment, Conversation, Message, MessageError, Model, Provider, Source, TokenUsage, ToolStep } from "../../core/db/types";
import type { WireMessage, WirePart } from "../../core/api/request-builder";
import { phoneGuide, phoneState, phoneToolDefinitions } from "../tools/phone-tools";
import { WRITE_GUIDE, writeToolDefinitions } from "../tools/file-write-tools";
import { memoryGuide, memoryToolDefinitions } from "../tools/memory-tools";
import { REMINDER_GUIDE, reminderToolDefinitions } from "../tools/reminder-tools";
import { batchToolDefinitions } from "../tools/batch-tools";
import { contentSearchDefinitions } from "../tools/content-search";
import { PLAN_GUIDE, planToolDefinitions } from "../tools/plan-tools";
import { memoriesForPrompt, memoryBlock } from "../memory/memory";
import { isNative } from "../../core/platform";
import { phoneMemo } from "../phone/memo";
import { cleanModelText } from "../response/clean";
import type { ToolCall } from "../../core/api/client";
import { readSecret } from "../../core/platform/secrets";
import { FORCE_WEB_NOTE, parseArgs, runTool, TOOL_GUIDE, toolDefinitions } from "../tools/registry";
import { searchKeyName } from "../tools/search";
import type { ContextAttachment } from "../../core/context/context-builder";
import { effectiveCapabilities } from "../models/mappers";
import type { PendingAttachment } from "../attachments/process";
import { holdAwake, releaseAwake } from "../../core/platform/keep-awake";
import { isOnline, onReconnect } from "../../core/platform/online";
import { readApiKey } from "../../core/platform/secrets";
import { currentQuota, useLive } from "../../stores/live";

// Mesin chat (docs/BLUEPRINT.md 4.A, 8, 10).
// - Satu job per percakapan, diklaim secara sinkron sebelum await pertama, sehingga ketukan ganda
//   tidak bisa memulai dua stream dan tombol stop selalu punya sesuatu untuk dihentikan.
// - Isi pesan disimpan ke database setiap ±1 detik selama streaming; UI membaca store `live`.
// - 429: pesan diantrekan dan dikirim ulang otomatis sekali setelah retry-after (8.G).
// - 400 karena parameter opsional yang dikirim: ulangi sekali tanpa parameter itu dan ingat per model (8.C).
// - Regenerate dan edit prompt membuat cabang baru di pohon pesan (7.E); Continue menyambung
//   jawaban yang terpotong di pesan yang sama.

const SAVE_EVERY_MS = 1000;
const DEFAULT_RETRY_S = 30;
/** Batas foto dari alat yang dilihat model dalam satu jawaban. */
const MAX_TOOL_IMAGES = 12;
/** Penanda job yang sudah diklaim tetapi pesan assistant-nya belum dibuat. */
const PENDING = "pending";

/** Isi jawaban yang sudah ada saat Continue; teks baru disambung di belakangnya. */
interface ContinueBase {
  text: string;
  reasoning: string;
  reasoningMs: number | null;
  usage: TokenUsage | null;
}

interface Job {
  conversationId: string;
  messageId: string;
  controller: AbortController;
  queueTimer?: ReturnType<typeof setTimeout>;
  base?: ContinueBase;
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

function userMessage(conversationId: string, parentId: string | null, text: string, now: number): Message {
  return {
    id: newId(), conversationId, parentId, role: "user", content: text.trim(), reasoning: null, status: "complete", error: null,
    finishReason: null, providerId: null, modelId: null, usage: null, createdAt: now, updatedAt: now,
  };
}

function assistantMessage(conversationId: string, parentId: string, model: Model, now: number): Message {
  return {
    id: newId(), conversationId, parentId, role: "assistant", content: "", reasoning: null, status: "streaming", error: null,
    finishReason: null, providerId: model.providerId, modelId: model.modelId, usage: null, createdAt: now, updatedAt: now,
  };
}

/** Menyimpan pesan baru (dan lampirannya), menjadikan `leaf` cabang yang tampil, lalu menjalankan job. */
async function startBranch(job: Job, conv: Conversation, messages: Message[], leaf: Message, model: Model, attachments: Attachment[] = []) {
  const now = Date.now();
  const saved: Conversation = { ...conv, modelRef: model.id, currentLeafId: leaf.id, updatedAt: now };
  await db.transaction("rw", db.conversations, db.messages, db.attachments, async () => {
    await db.conversations.put(saved);
    await db.messages.bulkAdd(messages);
    if (attachments.length) await db.attachments.bulkAdd(attachments);
  });
  job.messageId = leaf.id;
  useLive.getState().setActive(conv.id, leaf.id);
  void runAssistant(job);
}

function toAttachments(items: PendingAttachment[], messageId: string, conversationId: string, now: number): Attachment[] {
  return items
    .filter((a) => a.status === "ready" && a.blob)
    .map((a, i) => ({
      id: newId(),
      messageId,
      conversationId,
      kind: a.kind,
      name: a.name,
      mimeType: a.mimeType,
      size: a.size,
      extractedText: a.extractedText ?? null,
      pages: a.pages ?? null,
      noText: a.noText ?? false,
      width: a.width ?? null,
      height: a.height ?? null,
      blob: a.blob!,
      createdAt: now + i,
    }));
}

const titleFrom = (text: string) => {
  const one = text.replace(/\s+/g, " ").trim();
  return one.length > 60 ? `${one.slice(0, 57).trimEnd()}…` : one || "Chat baru";
};

/** Mengirim pesan pengguna. Membuat percakapan baru jika `conversationId` null. Mengembalikan id percakapan. */
export async function sendMessage(conversationId: string | null, text: string, pending: PendingAttachment[] = [], opts: { web?: boolean } = {}): Promise<string> {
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
        title: titleFrom(text || pending.find((a) => a.status === "ready")?.name || ""),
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

    const user = { ...userMessage(conv.id, conv.currentLeafId, text, now), ...(opts.web ? { web: true } : {}) };
    const assistant = assistantMessage(conv.id, user.id, model, now + 1);
    const atts = toAttachments(pending, user.id, conv.id, now);
    await startBranch(job, { ...conv, modelRef: conv.modelRef ?? model.id }, [user, assistant], assistant, model, atts);
    return conv.id;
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

/** Menghentikan semua job (sebelum import "ganti semua" atau hapus semua data). */
export async function stopAll() {
  await Promise.all([...jobs.keys()].map((id) => stopConversation(id)));
}

/**
 * Regenerate: jawaban alternatif sebagai saudara jawaban `messageId` (anak dari pesan user yang
 * sama). Jawaban lama tetap ada dan bisa dibuka lewat navigasi cabang.
 */
export async function regenerateMessage(conversationId: string, messageId: string, opts: { modelRef?: string } = {}) {
  const job = claim(conversationId, PENDING);
  try {
    const conv = await db.conversations.get(conversationId);
    const msg = await db.messages.get(messageId);
    if (!conv || !msg || msg.role !== "assistant" || !msg.parentId) return release(job);
    const modelRef = opts.modelRef ?? conv.modelRef;
    const model = modelRef ? await db.models.get(modelRef) : undefined;
    if (!model) throw new NoModelError();
    const assistant = assistantMessage(conv.id, msg.parentId, model, Date.now());
    await startBranch(job, conv, [assistant], assistant, model);
  } catch (e) {
    release(job);
    throw e;
  }
}

/** Edit prompt: pesan user baru sebagai saudara pesan `messageId`, lalu jawaban baru di bawahnya. */
export async function editMessage(conversationId: string, messageId: string, text: string) {
  const job = claim(conversationId, PENDING);
  try {
    const conv = await db.conversations.get(conversationId);
    const orig = await db.messages.get(messageId);
    if (!conv || !orig || orig.role !== "user") return release(job);
    const model = conv.modelRef ? await db.models.get(conv.modelRef) : undefined;
    if (!model) throw new NoModelError();
    const now = Date.now();
    const user = { ...userMessage(conv.id, orig.parentId, text, now), ...(orig.web ? { web: true } : {}) };
    const assistant = assistantMessage(conv.id, user.id, model, now + 1);
    // Lampiran pesan asli ikut ke versi editan.
    const original = await db.attachments.where("messageId").equals(orig.id).sortBy("createdAt");
    const atts = original.map((a, i) => ({ ...a, id: newId(), messageId: user.id, createdAt: now + i }));
    await startBranch(job, conv, [user, assistant], assistant, model, atts);
  } catch (e) {
    release(job);
    throw e;
  }
}

/**
 * Continue: melanjutkan jawaban yang terpotong (batas token), terputus, atau dihentikan.
 * Teks baru disambung ke pesan yang sama. Hanya untuk jawaban terakhir di cabangnya.
 */
export async function continueMessage(conversationId: string, messageId: string) {
  const job = claim(conversationId, messageId);
  try {
    const msg = await db.messages.get(messageId);
    const hasChildren = msg ? (childrenMap(await db.messages.where("conversationId").equals(conversationId).toArray()).get(msg.id)?.length ?? 0) > 0 : true;
    if (!msg || msg.role !== "assistant" || !msg.content.trim() || hasChildren) return release(job);
    job.base = { text: msg.content, reasoning: msg.reasoning ?? "", reasoningMs: msg.reasoningMs ?? null, usage: msg.usage };
    await db.messages.update(messageId, { status: "streaming", error: null, finishReason: null, updatedAt: Date.now() });
  } catch (e) {
    release(job);
    throw e;
  }
  void runAssistant(job);
}

const AUTO_RETRY_WINDOW_MS = 30 * 60_000;
const RECONNECT_DELAY_MS = 1500;

/**
 * Jawaban yang gagal karena offline dikirim ulang otomatis saat koneksi kembali (blueprint 8.F).
 * Hanya jawaban terakhir di cabang yang tampil dan yang gagal dalam 30 menit terakhir; jawaban yang
 * sudah sebagian masuk dilanjutkan (Continue). Setiap
 * kali koneksi kembali, tiap pesan dicoba sekali. Mengembalikan fungsi pelepas listener.
 */
export function installAutoRetry(): () => void {
  const onOnline = () => {
    void (async () => {
      // Jaringan baru tersambung sering belum bisa dipakai di detik pertama (Wi-Fi/DNS).
      await new Promise((r) => setTimeout(r, RECONNECT_DELAY_MS));
      if (!isOnline()) return;
      const since = Date.now() - AUTO_RETRY_WINDOW_MS;
      const failed = await db.messages.filter((m) => m.status === "error" && m.error?.code === "offline" && m.updatedAt >= since).toArray();
      for (const m of failed) {
        const conv = await db.conversations.get(m.conversationId);
        if (conv?.currentLeafId !== m.id || jobs.has(conv.id)) continue;
        // Jawaban yang terputus di tengah dilanjutkan, bukan diulang dari awal.
        if (m.content.trim()) await continueMessage(conv.id, m.id).catch(() => {});
        else await retryMessage(conv.id, m.id).catch(() => {});
      }
    })();
  };
  return onReconnect(onOnline);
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

  // Continue: mulai dari isi yang sudah ada. `fresh` = belum ada teks baru dari request ini.
  const base = job.base;
  const baseText = base?.text ?? "";
  let text = baseText;
  let reasoning = base?.reasoning ?? "";
  let reasoningStart: number | null = null;
  let reasoningMs: number | null = base?.reasoningMs ?? null;
  let finishReason: string | null = null;
  let usage: TokenUsage | null = null;
  let newReasoning = false;
  const fresh = () => text === baseText;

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
    const path = activePath(all, msg.parentId);
    const attachments = await contextAttachments(conv.id, path, effectiveCapabilities(model).vision !== false);
    if (await stoppedEarly()) return;
    // Alat (docs/BLUEPRINT.md 15.D): hanya jika model mendukung, kunci pencarian ada, dan
    // pengguna menyalakan ikon internet atau pencarian otomatis aktif. Tidak untuk Continue.
    const userMsg = path[path.length - 1];
    const forceWeb = !!userMsg?.web;
    const vision = effectiveCapabilities(model).vision !== false;
    const toolCapable = effectiveCapabilities(model).tools !== false && !model.overrides.rejectedParams?.includes("tools");
    const searchKey = toolCapable && !base && (forceWeb || settings.autoSearch) ? await readSecret(searchKeyName(settings.searchProvider)) : null;
    const webTools = searchKey?.status === "ok" ? toolDefinitions(settings) : [];
    // Akses HP (docs/BLUEPRINT.md 15.G): tidak butuh kunci pencarian, hanya pengaturan dan izin Android.
    const phone = await phoneState(settings);
    const withTools = toolCapable && !base;
    const phoneTools = withTools ? [...phoneToolDefinitions(phone, vision), ...writeToolDefinitions(phone), ...batchToolDefinitions(phone), ...contentSearchDefinitions(phone)] : [];
    // Ingatan dan pengingat (docs/BLUEPRINT.md 15.M) tidak butuh izin HP.
    const memoryTools = withTools ? memoryToolDefinitions() : [];
    const reminderTools = withTools ? reminderToolDefinitions() : [];
    // Kartu rencana (15.N): tersedia jika ada alat persetujuan yang bisa menjadi langkahnya.
    const planTools = withTools ? planToolDefinitions([...phoneTools, ...reminderTools].map((t) => t.function.name)) : [];
    const allTools = [...webTools, ...phoneTools, ...memoryTools, ...reminderTools, ...planTools];
    const tools = allTools.length ? allTools : undefined;
    const guides = [
      webTools.length ? (forceWeb ? `${TOOL_GUIDE}\n\n${FORCE_WEB_NOTE}` : TOOL_GUIDE) : "",
      phoneTools.length ? `${phoneGuide(phone)}${phone.files === "on" ? `\n${WRITE_GUIDE}` : ""}` : "",
      memoryTools.length ? memoryGuide(settings.memoryAuto) : "",
      reminderTools.length || planTools.length ? `More tools:\n${[reminderTools.length ? REMINDER_GUIDE : "", planTools.length ? PLAN_GUIDE : ""].filter(Boolean).join("\n")}` : "",
    ].filter(Boolean);
    const memory = memoryBlock(await memoriesForPrompt(userMsg?.role === "user" ? userMsg.content : ""));
    const ctx = buildContext({
      attachments,
      appVersion: __APP_VERSION__,
      toolGuide: guides.length ? guides.join("\n\n") : undefined,
      web: webTools.length > 0,
      phone,
      memory,
      voice: isNative,
      toolMemo: phoneMemo,
      inlineImages: settings.inlineImages,
      path,
      continuation: base?.text,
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
    const bodyFor = (extra: WireMessage[], withTools: boolean) =>
      buildChatBody({
        modelId: model.modelId,
        messages: [...ctx.messages, ...extra],
        params: conv.params,
        providerOptions: provider.options,
        rejectedParams: model.overrides.rejectedParams,
        tools: withTools ? tools : undefined,
      });
    let body = bodyFor([], !!tools);
    await update({ contextTrimmed: ctx.trimmed, toolSteps: [], sources: [] });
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
      // Putaran alat: model meminta alat, Mei menjalankannya, hasilnya dikirim balik, sampai model
      // menjawab tanpa meminta alat lagi atau batas langkah tercapai.
      const extra: WireMessage[] = [];
      const steps: ToolStep[] = [];
      const sources: Source[] = [];
      const earlierSteps = path.flatMap((m) => m.toolSteps ?? []);
      let imagesSent = 0;
      const maxSteps = Math.max(1, settings.maxToolSteps);
      let rateWaits = 0;
      for (;;) {
        const turnStart = text;
        let calls: ToolCall[] = [];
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
              if (!newReasoning && reasoning) reasoning += "\n\n";
              newReasoning = true;
              reasoning += ev.text;
            } else if (ev.type === "text") {
              if (reasoningStart !== null && reasoningMs === null) reasoningMs = Date.now() - reasoningStart;
              text += ev.text;
            } else if (ev.type === "tool_calls") calls = ev.calls;
            else if (ev.type === "usage") usage = addUsage(usage, ev.usage);
            else if (ev.type === "finish") finishReason = ev.reason;
            if (!raf) raf = requestAnimationFrame(flushLive);
          }
        } catch (e) {
          // Kuota habis di tengah putaran alat: tunggu di tempat agar hasil alat tidak dibuang.
          const err = e instanceof ApiError ? e.error : null;
          if (err?.code === "rate_limit" && steps.length > 0 && rateWaits < 2) {
            rateWaits++;
            text = turnStart;
            const at = Date.now() + Math.min(75, err.retryAfter ?? DEFAULT_RETRY_S) * 1000;
            await update({ status: "queued", error: { ...toMessageError(err), retryAt: at } });
            await waitUntil(at, signal);
            await update({ status: "streaming", error: null });
            continue;
          }
          throw e;
        }
        if (!calls.length || steps.length >= maxSteps) break;

        // Teks pengantar sebelum memanggil alat ("Saya carikan dulu…") tetap bagian jawaban; langkah
        // alat tampil di bawahnya, lalu jawaban berlanjut sebagai paragraf baru.
        const pre = cleanModelText(text.slice(turnStart.length));
        text = pre.trim() ? `${turnStart}${pre.trimEnd()}\n\n` : turnStart;
        const textOffset = text.length;
        extra.push({
          role: "assistant",
          content: pre.trim() || null,
          tool_calls: calls.map((c, i) => ({ id: c.id || `call_${steps.length + i}`, type: "function", function: { name: c.name, arguments: c.arguments || "{}" } })),
        });
        const images: WirePart[] = [];
        for (const [i, c] of calls.entries()) {
          const callId = c.id || `call_${steps.length}`;
          if (steps.length >= maxSteps) {
            extra.push({ role: "tool", tool_call_id: callId, content: "Skipped: step limit reached. Answer with what you have." });
            continue;
          }
          const args = parseArgs(c.arguments);
          const step: ToolStep = { id: `${callId}-${i}`, name: c.name, args, status: "running", summary: "", startedAt: Date.now(), textOffset };
          steps.push(step);
          const save = () => update({ toolSteps: [...steps], sources: [...sources] });
          await save();
          let out;
          try {
            out = await runTool(c.name, args, {
              settings,
              signal,
              sources,
              conversationId: conv.id,
              messageId: id,
              step,
              steps: [...earlierSteps, ...steps],
              save,
              vision,
            });
          } catch (e) {
            // Dihentikan saat menunggu persetujuan: simpan status kartunya sebelum keluar.
            Object.assign(step, { status: "error", summary: "Dihentikan", endedAt: Date.now() });
            await save();
            throw e;
          }
          Object.assign(step, out.step, { endedAt: Date.now() });
          await save();
          extra.push({ role: "tool", tool_call_id: callId, content: out.content });
          for (const img of out.images ?? []) {
            if (imagesSent >= MAX_TOOL_IMAGES) break;
            imagesSent++;
            images.push({ type: "text", text: img.label }, { type: "image_url", image_url: { url: img.dataUrl } });
          }
        }
        // Gambar tidak bisa dikirim di pesan alat, jadi dikirim sebagai pesan user setelahnya.
        if (images.length) extra.push({ role: "user", content: [{ type: "text", text: "Images from the tool results above (sent by the app, not typed by the user):" }, ...images] });
        if (await stoppedEarly()) return;
        body = bodyFor(extra, steps.length < maxSteps);
      }
      if (reasoningStart !== null && reasoningMs === null) reasoningMs = Date.now() - reasoningStart;
      cleanupLocal();
      usage = addUsage(base?.usage ?? null, usage);
      // Hanya sumber yang disitasi yang tampil (nomornya tetap sama dengan di teks); jika model tidak
      // menyitasi apa pun, semua sumber yang dibaca ditampilkan.
      const cited = new Set([...text.matchAll(/\[(\d{1,2})\]/g)].map((m) => Number(m[1])));

      const exhausted = finishReason === "length" && !text.slice(baseText.length).trim();
      const finalSources = (await db.messages.get(id))?.sources ?? [];
      // Sisa sintaks alat yang bocor ke teks dibersihkan sebelum disimpan, agar riwayat tidak
      // mengajari model menirunya. Bagian sebelum langkah alat sudah bersih, jadi posisinya tetap.
      const lastOffset = Math.max(0, ...steps.map((s) => s.textOffset ?? 0));
      text = text.slice(0, lastOffset) + cleanModelText(text.slice(lastOffset));
      await settle({
        content: text,
        reasoning: reasoning || null,
        reasoningMs,
        usage,
        finishReason,
        sources: finalSources.some((x) => cited.has(x.n)) ? finalSources.filter((x) => cited.has(x.n)) : finalSources,
        status: exhausted ? "error" : "complete",
        error: exhausted ? { code: "reasoning_exhausted", message: "" } : null,
      });
      await db.conversations.update(conv.id, { updatedAt: Date.now() });
      if (!exhausted) void autoTitle(conv.id, model, provider, key.value);
    } catch (e) {
      cleanupLocal();
      const partial = { content: text, reasoning: reasoning || null, reasoningMs, usage: addUsage(base?.usage ?? null, usage) };
      if ((e as Error).name === "AbortError") return void (await settle({ ...partial, status: "stopped", error: null }));

      const err = e instanceof ApiError ? e.error : ({ code: "network", message: String((e as Error)?.message ?? e) } as ChatError);
      if (err.code === "rate_limit" && attempt.rate === 0 && fresh()) {
        keepJob = settled = true;
        await update(partial);
        const r = currentQuota(useLive.getState().rates[model.id]);
        const at = err.retryAfter !== undefined ? Date.now() + err.retryAfter * 1000 : (r?.resetAt ?? Date.now() + DEFAULT_RETRY_S * 1000);
        return await queue(job, at + 500, attempt, toMessageError(err));
      }
      const param = err.code === "bad_param" ? findRejectedParam(err.message, Object.keys(body)) : undefined;
      // Gateway yang menolak `tools` diingat per model, lalu dijawab tanpa alat.
      if (param && attempt.param === 0 && fresh()) {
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

function addUsage(a: TokenUsage | null, b: TokenUsage | null): TokenUsage | null {
  if (!a) return b;
  if (!b) return a;
  const sum = (x?: number, y?: number) => (x === undefined && y === undefined ? undefined : (x ?? 0) + (y ?? 0));
  return {
    promptTokens: sum(a.promptTokens, b.promptTokens),
    completionTokens: sum(a.completionTokens, b.completionTokens),
    totalTokens: sum(a.totalTokens, b.totalTokens),
  };
}

const TITLE_TIMEOUT_MS = 30_000;

/** Membersihkan jawaban model menjadi judul satu baris. */
export function cleanTitle(raw: string): string {
  const line = raw.replace(/<think>[\s\S]*?<\/think>/gi, "").trim().split("\n")[0] ?? "";
  const t = line
    .replace(/^(title|judul)\s*:\s*/i, "")
    .replace(/[*_#`]/g, "")
    .replace(/^["'“”‘’«»\s]+|["'“”‘’«»\s]+$/g, "")
    .replace(/[.!?。:;,]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
  return t.length > 60 ? `${t.slice(0, 57).trimEnd()}…` : t;
}

/**
 * Judul otomatis lewat model (setting, default mati). Satu request kecil setelah jawaban pertama
 * selesai, memakai model percakapan itu. Dilewati jika kuota diketahui habis, dan judul yang
 * sudah diganti pengguna tidak pernah ditimpa. Kegagalan diabaikan; judul potongan pesan tetap.
 */
async function autoTitle(conversationId: string, model: Model, provider: Provider, apiKey: string) {
  try {
    const settings = await getSettings();
    const conv = await db.conversations.get(conversationId);
    if (!settings.autoTitle || !conv || conv.titleSource !== "auto") return;
    const quota = currentQuota(useLive.getState().rates[model.id]);
    if (quota && quota.remaining <= 0) return;

    const all = await db.messages.where("conversationId").equals(conversationId).toArray();
    const path = activePath(all, conv.currentLeafId);
    const user = path.find((m) => m.role === "user");
    const answer = path.find((m) => m.role === "assistant" && m.content.trim());
    if (!user || !answer) return;

    const levels = model.reasoningLevels;
    const lowest = ["none", "minimal", "low"].find((l) => levels.includes(l));
    const body = buildChatBody({
      modelId: model.modelId,
      messages: [
        { role: "system", content: TITLE_PROMPT },
        { role: "user", content: `User:\n${user.content.slice(0, 1500)}\n\nAssistant:\n${answer.content.slice(0, 1500)}` },
      ],
      params: { reasoningEffort: lowest },
      providerOptions: provider.options,
      rejectedParams: model.overrides.rejectedParams,
    });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TITLE_TIMEOUT_MS);
    let raw = "";
    try {
      for await (const ev of streamChat({
        baseUrl: provider.baseUrl,
        apiKey,
        body,
        signal: controller.signal,
        onRate: (r) => useLive.getState().setRate(model.id, r),
      })) {
        if (ev.type === "text") raw += ev.text;
        if (raw.length > 400) break;
      }
    } finally {
      clearTimeout(timer);
    }
    const title = cleanTitle(raw);
    if (!title) return;
    await db.transaction("rw", db.conversations, async () => {
      const cur = await db.conversations.get(conversationId);
      if (cur?.titleSource === "auto") await db.conversations.update(conversationId, { title, titleSource: "model" });
    });
  } catch {
    // Judul otomatis tidak penting; abaikan semua kegagalan.
  }
}

/** Gambar hanya dikirim untuk pesan user terakhir yang membawa gambar sebanyak ini; yang lebih lama diganti teks penanda. */
const IMAGE_MESSAGES_SENT = 2;

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/** Lampiran di jalur aktif, siap untuk context builder (docs/BLUEPRINT.md 15.B). */
async function contextAttachments(conversationId: string, path: Message[], vision: boolean): Promise<Map<string, ContextAttachment[]>> {
  const out = new Map<string, ContextAttachment[]>();
  const ids = new Set(path.map((m) => m.id));
  const all = (await db.attachments.where("conversationId").equals(conversationId).sortBy("createdAt")).filter((a) => ids.has(a.messageId));
  if (!all.length) return out;
  const withImages = path.filter((m) => all.some((a) => a.messageId === m.id && a.kind === "image")).map((m) => m.id);
  // Nomor gambar mengikuti urutan semua gambar di percakapan (sama dengan pratinjau HTML).
  const numbers = await imageNumbers(conversationId);
  const sendImagesFor = new Set(vision ? withImages.slice(-IMAGE_MESSAGES_SENT) : []);
  for (const a of all) {
    const list = out.get(a.messageId) ?? [];
    if (a.kind === "image") {
      list.push({ kind: "image", name: a.name, n: numbers.get(a.id) ?? 0, dataUrl: sendImagesFor.has(a.messageId) ? await blobToDataUrl(a.blob) : null });
    } else {
      list.push({ kind: "document", name: a.name, text: a.extractedText ?? "", pages: a.pages, noText: a.noText });
    }
    out.set(a.messageId, list);
  }
  return out;
}

function waitUntil(at: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new DOMException("Dihentikan", "AbortError"));
    const t = setTimeout(done, Math.max(0, at - Date.now()));
    function done() {
      signal.removeEventListener("abort", abort);
      resolve();
    }
    function abort() {
      clearTimeout(t);
      reject(new DOMException("Dihentikan", "AbortError"));
    }
    signal.addEventListener("abort", abort, { once: true });
  });
}

