import { ApiError, streamChat } from "../../core/api/client";
import { findRejectedParam, type ChatError } from "../../core/api/errors";
import { buildChatBody } from "../../core/api/request-builder";
import { buildContext, costOf, DEFAULT_CONTEXT_TOKENS, replayPlan, type ReplayWork } from "../../core/context/context-builder";
import { db, newId } from "../../core/db/db";
import { activePath, childrenMap } from "../../core/db/repositories/conversations";
import { imageNumbers } from "../../core/db/repositories/attachments";
import { rememberRejectedParam } from "../../core/db/repositories/providers";
import { getSettings } from "../../core/db/repositories/settings";
import { TITLE_PROMPT } from "../../core/context/prompts";
import type { Attachment, Conversation, GhAvailability, Message, MessageError, Model, PromptLogEntry, Provider, Source, TokenUsage, ToolStep } from "../../core/db/types";
import type { WireMessage, WirePart } from "../../core/api/request-builder";
import { phoneGuide, phoneState, phoneToolDefinitions } from "../tools/phone-tools";
import { WRITE_GUIDE, writeToolDefinitions } from "../tools/file-write-tools";
import { memoryGuide, memoryToolDefinitions } from "../tools/memory-tools";
import { REMINDER_GUIDE, reminderToolDefinitions } from "../tools/reminder-tools";
import { batchToolDefinitions } from "../tools/batch-tools";
import { contentSearchDefinitions } from "../tools/content-search";
import { PLAN_GUIDE, planToolDefinitions } from "../tools/plan-tools";
import { GITHUB_GUIDE, githubContextNote, githubToolDefinitions } from "../github/tools";
import { githubReady, useGitHub } from "../github/auth";
import { parseLeakedCalls } from "./leaked-calls";
import { startPatch } from "./start-patch";
import { isExpired, memoriesForPrompt, memoryBlock } from "../memory/memory";
import { isNative } from "../../core/platform";
import { phoneMemo } from "../phone/memo";
import { cleanModelText } from "../response/clean";
import type { ToolCall } from "../../core/api/client";
import { readSecret } from "../../core/platform/secrets";
import { FORCE_WEB_NOTE, PARALLEL_TOOLS, parseArgs, runTool, TOOL_GUIDE, toolDefinitions } from "../tools/registry";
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
  /** Lanjutkan pekerjaan yang berhenti di batas putaran (v1.7): alat tetap aktif, hasil lama dipakai. */
  resume?: boolean;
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
export async function sendMessage(conversationId: string | null, text: string, pending: PendingAttachment[] = [], opts: { web?: boolean; tool?: string } = {}): Promise<string> {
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

    const user = { ...userMessage(conv.id, conv.currentLeafId, text, now), ...(opts.web ? { web: true } : {}), ...(opts.tool ? { forceTool: opts.tool } : {}) };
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

/**
 * Lanjutkan pekerjaan yang berhenti di batas putaran atau tanpa jawaban akhir (v1.7, docs/BLUEPRINT.md
 * 15.R). Langkah dan hasil alat sebelumnya dipakai lagi, anggaran putaran diisi ulang, dan jawaban
 * baru disambung di pesan yang sama. Hanya untuk jawaban terakhir di cabangnya.
 */
export async function resumeWork(conversationId: string, messageId: string) {
  const job = claim(conversationId, messageId);
  try {
    const msg = await db.messages.get(messageId);
    const hasChildren = msg ? (childrenMap(await db.messages.where("conversationId").equals(conversationId).toArray()).get(msg.id)?.length ?? 0) > 0 : true;
    if (!msg || msg.role !== "assistant" || hasChildren) return release(job);
    const text = msg.content.trimEnd();
    job.base = { text: text ? `${text}\n\n` : "", reasoning: msg.reasoning ?? "", reasoningMs: msg.reasoningMs ?? null, usage: msg.usage };
    job.resume = true;
    await db.messages.update(messageId, { status: "streaming", error: null, finishReason: null, workStop: null, updatedAt: Date.now() });
  } catch (e) {
    release(job);
    throw e;
  }
  void runAssistant(job);
}

/** "Cukup": menutup pemberitahuan pekerjaan yang berhenti. */
export async function dismissWorkStop(messageId: string) {
  await db.messages.update(messageId, { workStop: null });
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
  // Lama berpikir dijumlahkan dari semua putaran (v1.9.1); sebelumnya hanya putaran pertama.
  let thinkMs = base?.reasoningMs ?? 0;
  let thinkingSince: number | null = null;
  const stopThinking = () => {
    if (thinkingSince === null) return;
    thinkMs += Date.now() - thinkingSince;
    thinkingSince = null;
  };
  const reasoningMsNow = () => (thinkingSince !== null ? thinkMs + Date.now() - thinkingSince : thinkMs) || null;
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
    const working = !base || !!job.resume;
    // Alat internet ikut setiap kali kunci pencarian ada (v1.9.1), agar daftar alat dan prompt sistem
    // tidak berubah saat ikon Internet dinyalakan atau dimatikan per pesan (cache prompt). Jika
    // Internet mati untuk pesan ini, blok konteks memberi tahu model dan panggilannya ditolak.
    const webAllowed = forceWeb || settings.autoSearch;
    const searchKey = toolCapable && working ? await readSecret(searchKeyName(settings.searchProvider)) : null;
    const webTools = searchKey?.status === "ok" ? toolDefinitions(settings) : [];
    // Akses HP (docs/BLUEPRINT.md 15.G): tidak butuh kunci pencarian, hanya pengaturan dan izin Android.
    const phone = await phoneState(settings);
    const withTools = toolCapable && working;
    const phoneTools = withTools ? [...phoneToolDefinitions(phone, vision), ...writeToolDefinitions(phone), ...batchToolDefinitions(phone), ...contentSearchDefinitions(phone)] : [];
    // Ingatan dan pengingat (docs/BLUEPRINT.md 15.M) tidak butuh izin HP.
    const memoryTools = withTools ? memoryToolDefinitions() : [];
    const reminderTools = withTools ? reminderToolDefinitions() : [];
    // Kartu rencana (15.N): tersedia jika ada alat persetujuan yang bisa menjadi langkahnya.
    const planTools = withTools ? planToolDefinitions([...phoneTools, ...reminderTools].map((t) => t.function.name)) : [];
    // GitHub (docs/BLUEPRINT.md 15.S): hanya jika akun terhubung dan sakelarnya menyala.
    const ghIn = await githubReady();
    const ghStatus = useGitHub.getState().status;
    const githubTools = withTools && settings.githubTools && ghIn ? githubToolDefinitions() : [];
    // Alasan alat GitHub tidak ada di jawaban ini, untuk prompt dan pemberitahuan di jawaban.
    const ghAvail: GhAvailability = githubTools.length ? "on" : ghStatus === "expired" ? "expired" : !ghIn ? "none" : !settings.githubTools ? "off" : !toolCapable ? "model" : "on";
    const ghWanted =
      ghAvail !== "on" &&
      working &&
      (!!userMsg?.forceTool?.startsWith("gh_") ||
        (userMsg?.role === "user" && /\b(github|repo|commit|pull request|PR ?#?\d*|merge|branch|CI|issue)\b/i.test(userMsg.content)) ||
        path.slice(-3).some((m) => m.toolSteps?.some((st) => st.name.startsWith("gh_"))));
    const allTools = [...webTools, ...phoneTools, ...memoryTools, ...reminderTools, ...planTools, ...githubTools];
    const tools = allTools.length ? allTools : undefined;
    const toolNames = new Set(allTools.map((t) => t.function.name));
    const guides = [
      allTools.length ? WORK_GUIDE : "",
      webTools.length ? TOOL_GUIDE : "",
      phoneTools.length ? `${phoneGuide(phone)}${phone.files === "on" ? `\n${WRITE_GUIDE}` : ""}` : "",
      memoryTools.length ? memoryGuide(settings.memoryAuto) : "",
      githubTools.length ? GITHUB_GUIDE : "",
      reminderTools.length || planTools.length ? `More tools:\n${[reminderTools.length ? REMINDER_GUIDE : "", planTools.length ? PLAN_GUIDE : ""].filter(Boolean).join("\n")}` : "",
    ].filter(Boolean);
    const memList = await memoriesForPrompt(userMsg?.role === "user" ? userMsg.content : "");
    const memIds = memList.map((x) => x.id);
    const memory = memoryBlock(memList);
    // Catatan yang berubah per pesan ikut blok konteks aplikasi, bukan prompt sistem (cache prompt).
    const appNotes = [
      webTools.length && forceWeb ? FORCE_WEB_NOTE : "",
      webTools.length && !webAllowed ? WEB_OFF_NOTE : "",
      githubTools.length ? await githubContextNote(conv.id) : "",
    ].filter(Boolean);
    // Riwayat persis seperti yang dulu dikirim (v1.9.1, cache prompt antar-pesan). Catatannya per
    // jawaban: blok konteks yang ditempel di pesan user induknya, dan percakapan alatnya. Hanya catatan
    // jawaban di jalur ini dan jawaban ini sendiri yang dibaca, bukan seluruh chat.
    const logs = new Map((await db.promptLog.bulkGet([...path.map((m) => m.id), id])).filter((l): l is PromptLogEntry => !!l).map((l) => [l.messageId, l]));
    const memNow = new Map((await db.memories.toArray()).map((x) => [x.id, x]));
    // Blok lama yang memuat ingatan yang sudah diubah, dihapus, atau kedaluwarsa tidak dikirim lagi.
    const ctxStillValid = (l: PromptLogEntry) =>
      !!l.context &&
      (l.memoryIds ?? []).every((mid) => {
        const x = memNow.get(mid);
        return !!x && x.updatedAt <= (l.contextAt ?? l.at) && !isExpired(x);
      });
    const sentContexts = new Map<string, string>();
    /** Pesan user lama → catatan jawabannya di jalur ini, jika bloknya masih boleh dikirim. */
    const pairOf = new Map<string, PromptLogEntry>();
    for (let i = 0; i + 1 < path.length; i++) {
      const l = path[i].role === "user" && path[i + 1].role === "assistant" ? logs.get(path[i + 1].id) : undefined;
      if (l && ctxStillValid(l)) {
        sentContexts.set(path[i].id, l.context!);
        pairOf.set(path[i].id, l);
      }
    }
    // Percakapan alat lama hanya dikirim jika permintaan ini juga membawa daftar alat, hanya dari model
    // yang sama, dan hanya sejak jeda terakhir yang lebih dari REPLAY_TTL_MS (lihat replayPlan).
    const replay = new Map<string, ReplayWork>();
    const cap = replayCap(model.contextLength);
    if (allTools.length) {
      const byId = new Map(path.map((m) => [m.id, m]));
      const plan = replayPlan(
        path,
        (mid) => {
          const l = logs.get(mid);
          return l?.work ? l.tokens : undefined;
        },
        (mid) => byId.get(mid)?.providerId === model.providerId && byId.get(mid)?.modelId === model.modelId,
        cap,
        REPLAY_TTL_MS,
      );
      for (const rid of plan.keep) {
        const l = logs.get(rid)!;
        replay.set(rid, { work: l.work!, answerFrom: l.answerFrom ?? 0 });
      }
      // Percakapan alat yang tidak akan pernah dikirim ulang dihapus agar tabelnya tidak terus membesar.
      // Blok konteksnya tetap disimpan (kecil, dan masih dikirim di riwayat).
      await Promise.all(plan.prune.map((pid) => db.promptLog.update(pid, { work: undefined, tokens: undefined, answerFrom: undefined })));
    }
    // Continue dan Lanjutkan memakai blok konteks yang sama dengan permintaan sebelumnya, kecuali jika
    // ingatan di dalamnya sudah diubah atau dihapus.
    const ownLog = logs.get(id);
    const reusedContext = base && ownLog && ctxStillValid(ownLog) ? ownLog.context : undefined;
    // Blok ringkas (v1.9.1): daftar ingatan yang sama dengan blok lengkap terakhir ditulis "tidak
    // berubah", dan catatan hasil alat hanya untuk jawaban terakhir (yang lebih lama ada di blok
    // sebelumnya) dan tidak untuk jawaban yang percakapan alatnya dikirim ulang. Hanya jika blok yang
    // dirujuk ikut terkirim; jika tidak (riwayat dipangkas), blok dibuat lengkap.
    let memoryAnchor: string | undefined;
    if (memIds.length) {
      for (let i = path.length - 2; i >= 0; i--) {
        if (path[i].role !== "user") continue;
        const l = pairOf.get(path[i].id);
        if (!l || !sameIds(l.memoryIds ?? [], memIds)) break;
        if (l.memoryFull) {
          memoryAnchor = path[i].id;
          break;
        }
      }
    }
    const prevUser = path.length >= 3 && path[path.length - 3].role === "user" ? path[path.length - 3] : undefined;
    const prevAnswer = path.length >= 2 ? path[path.length - 2] : undefined;
    const prevSent = !!prevUser && sentContexts.has(prevUser.id);
    const buildWith = (compact: boolean) => {
      const relied = new Set<string>();
      if (compact && memoryAnchor) relied.add(memoryAnchor);
      if (compact && prevSent) relied.add(prevUser!.id);
      const built = buildContext({
        attachments,
        appVersion: __APP_VERSION__,
        toolGuide: guides.length ? guides.join("\n\n") : undefined,
        web: webTools.length > 0,
        phone,
        memory: compact && memoryAnchor ? MEMORY_SAME : memory,
        voice: isNative,
        github: ghAvail,
        appNotes,
        appContext: reusedContext,
        sentContexts,
        replay,
        toolMemo: (m) => {
          if (compact && replay.has(m.id)) {
            relied.add(m.id);
            return null;
          }
          if (compact && prevSent && m.id !== prevAnswer?.id) return null;
          return phoneMemo(m);
        },
        inlineImages: settings.inlineImages,
        path,
        continuation: job.resume ? undefined : base?.text,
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
      return { built, ok: [...relied].every((rid) => built.sentIds.has(rid)) };
    };
    let compact = !reusedContext;
    let { built: ctx, ok } = buildWith(compact);
    if (!ok) {
      compact = false;
      ctx = buildWith(false).built;
    }
    const bodyFor = (extra: WireMessage[], withTools: boolean) =>
      buildChatBody({
        modelId: model.modelId,
        messages: [...ctx.messages, ...extra],
        params: conv.params,
        providerOptions: provider.options,
        rejectedParams: model.overrides.rejectedParams,
        tools: withTools ? tools : undefined,
        // Tombol kartu: alat yang diminta wajib dipanggil di giliran pertama.
        forceTool: extra.length === 0 && !job.resume ? userMsg?.forceTool : undefined,
      });
    let body = bodyFor([], !!tools);
    // Blok konteks disimpan di catatan jawaban ini. Percobaan baru (kirim, ulangi, coba lagi) mengganti
    // seluruh catatan lama; Continue dan Lanjutkan mempertahankan percakapan alatnya.
    if (!reusedContext && userMsg?.role === "user") {
      const now = Date.now();
      await db.promptLog.put({
        ...(base ? ownLog : undefined),
        messageId: id,
        conversationId: conv.id,
        context: ctx.appContext,
        memoryIds: memIds,
        memoryFull: !(compact && memoryAnchor),
        contextAt: now,
        at: now,
      });
    } else if (!base) await db.promptLog.delete(id);
    await update(startPatch(job.resume ? "resume" : base ? "continue" : "fresh", ctx.trimmed, ghWanted ? ghAvail : null));
    if (await stoppedEarly()) return;

    if (settings.keepAwake) {
      held = true;
      await holdAwake();
    }
    const flushLive = () => {
      raf = 0;
      // Saat berpikir, hitungan di layar berjalan dari total putaran sebelumnya.
      useLive.getState().setLive(id, { text, reasoning, reasoningStart: thinkingSince !== null ? thinkingSince - thinkMs : null, reasoningMs: thinkingSince !== null ? null : thinkMs || null });
    };
    saveTimer = setInterval(() => {
      void db.messages.update(id, { content: text, reasoning: reasoning || null, reasoningMs: reasoningMsNow(), updatedAt: Date.now() });
    }, SAVE_EVERY_MS);

    try {
      // Putaran alat (docs/BLUEPRINT.md 15.D, 15.R): model meminta alat, Mei menjalankannya, hasilnya
      // dikirim balik, sampai model menjawab tanpa meminta alat lagi. Batasnya per putaran (satu giliran
      // model, berapa pun alat yang diminta sekaligus) ditambah batas keras jumlah panggilan.
      // - Teks yang ditulis bersama permintaan alat adalah catatan kerja: disimpan di langkahnya
      //   (tampil di blok Aktivitas), bukan di jawaban. Kecuali setelah persetujuan (laporan untuk
      //   pengguna) atau jika alatnya hanya ingatan (jawabannya sudah lengkap; tidak ada giliran lagi).
      // - Batas tercapai: alat dimatikan dan model diminta merangkum. Jawaban kosong setelah alat:
      //   diminta sekali lagi. Keduanya ditandai `workStop` agar pengguna bisa Lanjutkan.
      const extra: WireMessage[] = [];
      const steps: ToolStep[] = job.resume ? [...(msg.toolSteps ?? [])] : [];
      const sources: Source[] = job.resume ? [...(msg.sources ?? [])] : [];
      const earlierSteps = path.flatMap((m) => m.toolSteps ?? []);
      const seen = new Set(steps.map(callKey));
      let round = Math.max(0, ...steps.map((st) => st.round ?? 0));
      let roundsUsed = 0;
      let callsUsed = 0;
      let imagesSent = 0;
      const maxRounds = Math.max(1, settings.maxToolSteps);
      let rateWaits = 0;
      let toolsOn = !!tools;
      let limitHit = false;
      let nudged = false;
      let prevApproval = false;
      const answerStart = () => (steps.length ? Math.max(baseText.length, ...steps.map((st) => st.textOffset ?? 0)) : baseText.length);
      if (job.resume) {
        // Percakapan alat yang tersimpan dikirim persis (cache prompt); tanpa itu disusun dari langkahnya.
        const log = logs.get(id);
        const answer = log?.work ? cleanModelText(msg.content.slice(log.answerFrom ?? 0)).trim() : "";
        const prior: WireMessage[] = log?.work ? [...log.work, ...(answer ? [{ role: "assistant" as const, content: answer }] : [])] : rebuildWork(steps, baseText);
        extra.push(...prior, { role: "user", content: RESUME_NOTE });
        body = bodyFor(extra, toolsOn);
      }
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
              thinkingSince ??= Date.now();
              if (!newReasoning && reasoning) reasoning += "\n\n";
              newReasoning = true;
              reasoning += ev.text;
            } else if (ev.type === "text") {
              stopThinking();
              text += ev.text;
            } else if (ev.type === "tool_calls") {
              stopThinking();
              calls = ev.calls;
            } else if (ev.type === "usage") usage = addUsage(usage, ev.usage);
            else if (ev.type === "finish") finishReason = ev.reason;
            if (!raf) raf = requestAnimationFrame(flushLive);
          }
          stopThinking();
        } catch (e) {
          stopThinking();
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
        // Panggilan alat yang ditulis sebagai teks: dijalankan sungguhan, teks karangan sesudahnya dibuang.
        if (!calls.length && toolsOn && tools) {
          const leaked = parseLeakedCalls(text.slice(turnStart.length), toolNames);
          if (leaked) {
            calls = leaked.calls;
            text = turnStart + leaked.before;
          }
        }
        // Permintaan alat saat alat sudah dimatikan diabaikan; teksnya dianggap jawaban.
        if (!toolsOn) calls = [];
        if (!calls.length) {
          const answered = cleanModelText(text.slice(answerStart())).trim();
          if (!answered && steps.length && !nudged && finishReason !== "length") {
            nudged = true;
            text = turnStart;
            extra.push({ role: "user", content: FINAL_NOTE });
            toolsOn = false;
            body = bodyFor(extra, false);
            continue;
          }
          break;
        }

        round++;
        roundsUsed++;
        const pre = cleanModelText(text.slice(turnStart.length)).trim();
        const silent = calls.every((c) => SILENT_TOOLS.has(c.name));
        const keep = !!pre && (silent || prevApproval);
        text = keep ? `${turnStart}${pre}\n\n` : turnStart;
        const textOffset = text.length;
        extra.push({
          role: "assistant",
          content: pre || null,
          // Argumen rusak tidak dikirim ulang apa adanya: sebagian provider menolak riwayat dengan JSON tidak valid.
          tool_calls: calls.map((c, i) => ({ id: c.id || `call_${round}_${i}`, type: "function", function: { name: c.name, arguments: parseArgs(c.arguments).error ? "{}" : c.arguments || "{}" } })),
        });
        const images: WirePart[] = [];
        let narration = keep ? "" : pre;
        let approvalThisRound = false;
        // Rencana per panggilan, berurutan (batas, duplikat, Internet mati, argumen rusak), lalu dijalankan.
        // Alat baca yang berurutan dalam satu putaran berjalan bersamaan (v1.10.1); alat lain, termasuk
        // yang menunggu persetujuan, satu per satu. Hasil dikirim ke model sesuai urutan panggilan.
        type Plan = { reply: string } | { bad: string; args: Record<string, unknown> } | { run: Record<string, unknown> };
        const argsCut = finishReason === "length";
        const callIds = calls.map((c, i) => c.id || `call_${round}_${i}`);
        const plans: Plan[] = calls.map((c) => {
          const parsed = parseArgs(c.arguments, argsCut);
          if (!webAllowed && WEB_TOOL_NAMES.has(c.name)) return { reply: WEB_OFF_RESULT };
          if (callsUsed >= MAX_CALLS) return { reply: "Skipped: the tool-call limit for this reply was reached. Answer with what you have." };
          if (parsed.error) {
            callsUsed++;
            return { bad: parsed.error, args: parsed.args };
          }
          const k = callKey({ name: c.name, args: parsed.args });
          if (seen.has(k)) return { reply: DUPLICATE_NOTE };
          seen.add(k);
          callsUsed++;
          return { run: parsed.args };
        });
        const replies: string[] = plans.map((pl) => ("reply" in pl ? pl.reply : "bad" in pl ? pl.bad : ""));
        const toolImages: { label: string; dataUrl: string }[][] = calls.map(() => []);
        const save = () => update({ toolSteps: [...steps], sources: [...sources] });
        const newStep = (i: number, args: Record<string, unknown>): ToolStep => {
          const step: ToolStep = {
            id: `${callIds[i]}-${round}-${i}`,
            name: calls[i].name,
            args,
            status: "running",
            summary: "",
            startedAt: Date.now(),
            textOffset,
            round,
            callId: callIds[i],
            ...(narration ? { narration } : {}),
          };
          narration = "";
          steps.push(step);
          return step;
        };
        const runOne = async (i: number, step: ToolStep) => {
          let out;
          try {
            out = await runTool(calls[i].name, step.args, {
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
            throw e;
          }
          Object.assign(step, out.step, { endedAt: Date.now(), result: out.content.length > RESULT_KEEP ? `${out.content.slice(0, RESULT_KEEP)}\n[... cut ...]` : out.content });
          if (step.approval) approvalThisRound = true;
          await save();
          replies[i] = out.content;
          toolImages[i] = out.images ?? [];
        };
        for (let i = 0; i < calls.length; ) {
          const pl = plans[i];
          if ("reply" in pl) {
            i++;
            continue;
          }
          if ("bad" in pl) {
            const step = newStep(i, pl.args);
            Object.assign(step, { status: "error", summary: "Argumen rusak", error: pl.bad, endedAt: Date.now() });
            await save();
            i++;
            continue;
          }
          // Kelompok alat baca yang berurutan.
          let end = i + 1;
          if (PARALLEL_TOOLS.has(calls[i].name)) {
            while (end < calls.length && (!("run" in plans[end]) || PARALLEL_TOOLS.has(calls[end].name))) {
              if ("bad" in plans[end]) break;
              end++;
            }
          }
          const group: [number, ToolStep][] = [];
          for (let j = i; j < end; j++) {
            const pj = plans[j];
            if ("run" in pj) group.push([j, newStep(j, pj.run)]);
          }
          await save();
          const results = await Promise.allSettled(group.map(([j, st]) => runOne(j, st)));
          const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
          if (failed) {
            await save();
            throw failed.reason;
          }
          i = end;
        }
        for (const [i] of calls.entries()) {
          extra.push({ role: "tool", tool_call_id: callIds[i], content: replies[i] || "Done." });
          for (const img of toolImages[i]) {
            if (imagesSent >= MAX_TOOL_IMAGES) break;
            imagesSent++;
            images.push({ type: "text", text: img.label }, { type: "image_url", image_url: { url: img.dataUrl } });
          }
        }
        // Gambar tidak bisa dikirim di pesan alat, jadi dikirim sebagai pesan user setelahnya.
        if (images.length) extra.push({ role: "user", content: [{ type: "text", text: "Images from the tool results above (sent by the app, not typed by the user):" }, ...images] });
        if (await stoppedEarly()) return;
        // Jawaban sudah lengkap dan alatnya hanya menyimpan ingatan: tidak perlu giliran lagi.
        if (silent && keep) break;
        prevApproval = approvalThisRound;
        const out = roundsUsed >= maxRounds || callsUsed >= MAX_CALLS;
        if (out && !limitHit) {
          limitHit = true;
          extra.push({ role: "user", content: LIMIT_NOTE });
        }
        toolsOn = !!tools && !out;
        body = bodyFor(extra, toolsOn);
      }
      stopThinking();
      const reasoningMs = reasoningMsNow();
      cleanupLocal();
      usage = addUsage(base?.usage ?? null, usage);
      const exhausted = finishReason === "length" && !text.slice(baseText.length).trim();
      // Tanpa teks apa pun untuk pengguna setelah alat berjalan: tandai agar bisa Lanjutkan.
      const wrote = cleanModelText(text.slice(baseText.length)).trim();
      const workStop = limitHit ? "limit" : steps.length && !wrote && !exhausted ? "no_answer" : null;
      const finalSources = (await db.messages.get(id))?.sources ?? [];
      // Sisa sintaks alat yang bocor ke teks dibersihkan sebelum disimpan, agar riwayat tidak
      // mengajari model menirunya. Bagian sebelum langkah alat sudah bersih, jadi posisinya tetap.
      const lastOffset = answerStart();
      text = (text.slice(0, lastOffset) + cleanModelText(text.slice(lastOffset))).trimEnd();
      // Percakapan alat disimpan untuk dikirim ulang di pesan berikutnya (v1.9.1, cache prompt).
      if (steps.length) {
        const work = extra.map(withoutImages);
        const tokens = work.reduce((n, w) => n + costOf(w), 0);
        // Lebih besar dari separuh batas: tidak pernah dikirim ulang (replayWindow), jadi tidak disimpan.
        const cur = await db.promptLog.get(id);
        if (tokens <= cap / 2) await db.promptLog.put({ ...cur, messageId: id, conversationId: conv.id, work, answerFrom: lastOffset, tokens, at: Date.now() });
        else if (cur) await db.promptLog.update(id, { work: undefined, tokens: undefined, answerFrom: undefined });
      }
      await settle({
        content: text,
        reasoning: reasoning || null,
        reasoningMs,
        usage,
        finishReason,
        // Semua sumber disimpan; daftar sumber memisahkan yang dikutip dari yang hanya dibaca.
        sources: finalSources,
        workStop,
        // Hasil alat hanya disimpan selama pekerjaan bisa dilanjutkan, agar database dan cadangan tetap kecil.
        ...(workStop || !steps.length ? {} : { toolSteps: steps.map(({ result: _r, ...st }) => st) }),
        status: exhausted ? "error" : "complete",
        error: exhausted ? { code: "reasoning_exhausted", message: "" } : null,
      });
      await db.conversations.update(conv.id, { updatedAt: Date.now() });
      if (!exhausted) void autoTitle(conv.id, model, provider, key.value);
    } catch (e) {
      cleanupLocal();
      stopThinking();
      const partial = { content: text, reasoning: reasoning || null, reasoningMs: reasoningMsNow(), usage: addUsage(base?.usage ?? null, usage) };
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

/**
 * Batas token percakapan alat lama yang dikirim ulang di riwayat (v1.9.1). Dari cache harganya kecil
 * (DeepSeek V4.1 Flash di Kenari: Rp95 per 1 juta token, ±Rp4,6 per permintaan untuk 48 ribu token),
 * tetapi tetap dibatasi agar konteks model tidak habis: paling banyak 35% konteks model.
 */
const REPLAY_CAP = 48_000;
/**
 * Jeda yang dianggap membuat cache provider kedaluwarsa (v1.9.1). Setelah jeda ini, percakapan alat
 * sebelumnya tidak dikirim ulang: tanpa cache harganya penuh (±Rp156 untuk 48 ribu token).
 */
const REPLAY_TTL_MS = 60 * 60_000;
const replayCap = (contextLength: number | null) => Math.min(REPLAY_CAP, Math.floor((contextLength ?? DEFAULT_CONTEXT_TOKENS) * 0.35));

/** Gambar dari hasil alat tidak dikirim ulang di riwayat; diganti teks penanda. */
function withoutImages(w: WireMessage): WireMessage {
  if (!Array.isArray(w.content)) return w;
  return { ...w, content: w.content.map((p) => (p.type === "image_url" ? { type: "text" as const, text: "[Image from a tool result; not sent again.]" } : p)) };
}

const MEMORY_SAME = "What you remember about the user: unchanged since an earlier app context block in this chat (use the latest full list there; the ids are the same).";
const sameIds = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

const WEB_TOOL_NAMES = new Set(["web_search", "fetch_page"]);
const WEB_OFF_NOTE = `Internet is off for this message (the "Internet" button is not on and automatic search is off): do not call web_search or fetch_page. If the answer needs current or online information, say you cannot check it now and suggest tapping "Internet" under the message box.`;
const WEB_OFF_RESULT = `Not run: Internet is off for this message. Answer without the web, and suggest tapping "Internet" under the message box if online information is needed.`;

/** Alat yang tidak butuh giliran model sesudahnya jika jawabannya sudah ditulis (v1.7). */
const SILENT_TOOLS = new Set(["remember", "forget"]);
/** Batas keras panggilan alat per jawaban (v1.7), di samping batas putaran dari pengaturan. */
const MAX_CALLS = 30;
/** Panjang hasil alat yang disimpan di langkah untuk Lanjutkan. */
const RESULT_KEEP = 6000;

const WORK_GUIDE = `How replies with tools are shown: text you write in the same turn as
a tool call appears only as a small work note above the answer, not as
the answer. Keep that note to one short sentence about what you will
check next, or write none. Write the complete answer after your last
tool call, and never repeat an answer you already gave. When you need
several independent reads or searches, request them all in the same
turn instead of one per turn. Exceptions:
right after the user approves or rejects an action card, open with a
short report for the user; and when you only call remember or forget,
you may write the whole answer in that same turn (nothing comes after).`;

const LIMIT_NOTE = `(Sent by the app, not typed by the user.) The tool limit for this reply is reached, so tools are off now. Write your final answer from the results above: give what you found, and say plainly what is still unchecked. The user can tap "Lanjutkan" to let you continue.`;
const FINAL_NOTE = `(Sent by the app, not typed by the user.) You have not written an answer yet. Write your final answer to the user now from the tool results above. Do not call tools.`;
const DUPLICATE_NOTE = "Skipped: you already made this exact call earlier in this reply. Use that result, or change the arguments.";
const RESUME_NOTE = `(Sent by the app, not typed by the user.) The user tapped "Lanjutkan". Continue the task from where you stopped; your earlier tool calls and results are above. Do not redo finished steps. When done, write the complete final answer.`;

function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v as object).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(v);
}

/** Kunci panggilan alat untuk mengenali panggilan yang sama persis (v1.7). */
function callKey(st: Pick<ToolStep, "name" | "args">): string {
  return `${st.name}:${stable(st.args)}`;
}

/**
 * Menyusun ulang percakapan alat dari langkah yang tersimpan, untuk Lanjutkan (v1.7): satu pesan
 * assistant per putaran berisi panggilan alatnya, diikuti hasilnya, lalu jawaban yang sudah ada.
 */
function rebuildWork(steps: ToolStep[], answer: string): WireMessage[] {
  const out: WireMessage[] = [];
  const rounds = new Map<string, ToolStep[]>();
  steps.forEach((st, i) => {
    const k = st.round !== undefined ? `r${st.round}` : `s${i}`;
    rounds.set(k, [...(rounds.get(k) ?? []), st]);
  });
  let n = 0;
  for (const group of rounds.values()) {
    const ids = group.map((st) => st.callId || `call_resume_${n++}`);
    out.push({
      role: "assistant",
      content: group[0].narration || null,
      tool_calls: group.map((st, i) => ({ id: ids[i], type: "function", function: { name: st.name, arguments: JSON.stringify(st.args ?? {}) } })),
    });
    group.forEach((st, i) => out.push({ role: "tool", tool_call_id: ids[i], content: st.result ?? (st.status === "error" ? `Error: ${st.error ?? st.summary}` : st.summary || "Done.") }));
  }
  const text = cleanModelText(answer).trim();
  if (text) out.push({ role: "assistant", content: text });
  return out;
}

function addUsage(a: TokenUsage | null, b: TokenUsage | null): TokenUsage | null {
  if (!a) return b;
  if (!b) return a;
  const sum = (x?: number, y?: number) => (x === undefined && y === undefined ? undefined : (x ?? 0) + (y ?? 0));
  return {
    promptTokens: sum(a.promptTokens, b.promptTokens),
    completionTokens: sum(a.completionTokens, b.completionTokens),
    totalTokens: sum(a.totalTokens, b.totalTokens),
    cachedTokens: sum(a.cachedTokens, b.cachedTokens),
    reasoningTokens: sum(a.reasoningTokens, b.reasoningTokens),
    requests: sum(a.requests, b.requests),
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

