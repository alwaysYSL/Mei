import type { WireMessage, WirePart } from "../api/request-builder";
import type { Message, Persona } from "../db/types";
import { cleanModelText } from "../../features/response/clean";
import { appGuide, type AppGuideVars, CARD_GUIDE, CHOICES_GUIDE, CONTINUE_PROMPT, nowLine, DOCUMENT_GUIDE, FORMAT_GUIDE, IMAGE_GUIDE, personaPrompt } from "./prompts";

// Penyusun konteks (docs/BLUEPRINT.md 10.D).

export const DEFAULT_CONTEXT_TOKENS = 32_000;
const DEFAULT_OUTPUT_RESERVE = 4096;
const CHARS_PER_TOKEN = 3.5;

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / CHARS_PER_TOKEN);
}

/** Perkiraan biaya satu gambar dalam token (gambar dikompres ke maks. 1.600 px). */
export const IMAGE_TOKENS = 1000;

/** Lampiran yang sudah disiapkan pemanggil untuk dikirim. */
export type ContextAttachment =
  | {
      kind: "image";
      name: string;
      /** Nomor gambar di percakapan, untuk penanda lampiran:N di pratinjau HTML. */
      n: number;
      /** `null`: tidak dikirim (model tanpa vision atau gambar lama). */
      dataUrl: string | null;
    }
  | { kind: "document"; name: string; text: string; pages?: number | null; noText?: boolean };

export interface ContextInput {
  /** Jalur pesan aktif, urut dari yang tertua. Pesan terakhir adalah pesan user yang baru. */
  path: Message[];
  persona: Persona;
  userName: string;
  address: string;
  globalInstructions: string;
  customInstructions: string;
  modelName: string;
  providerName: string;
  contextLength: number | null;
  maxTokens?: number;
  /**
   * Continue: isi jawaban yang terpotong. Dikirim sebagai pesan assistant setelah jalur,
   * diikuti instruksi untuk melanjutkan.
   */
  continuation?: string;
  /** Panduan alat (docs/BLUEPRINT.md 15.D), jika alat dikirim. */
  toolGuide?: string;
  /** Izinkan model menyisipkan penanda gambar (docs/BLUEPRINT.md 15.C). */
  inlineImages?: boolean;
  /** Versi aplikasi untuk panduan aplikasi. */
  appVersion?: string;
  /** Alat internet dikirim (default: ada panduan alat). */
  web?: boolean;
  /** Status akses HP untuk panduan aplikasi. */
  phone?: AppGuideVars["phone"];
  /** Ingatan Mei tentang pengguna (docs/BLUEPRINT.md 15.M), sudah diformat. */
  memory?: string | null;
  /** Input suara tersedia (aplikasi Android). */
  voice?: boolean;
  /** Ketersediaan alat GitHub untuk jawaban ini (docs/BLUEPRINT.md 15.S). */
  github?: "on" | "model" | "expired" | "off" | "none";
  /** Catatan hasil alat yang disambung ke jawaban lama (docs/BLUEPRINT.md 15.H). */
  toolMemo?: (m: Message) => string | null;
  /** messageId → lampiran pesan itu. */
  attachments?: Map<string, ContextAttachment[]>;
  /** Catatan aplikasi lain untuk pesan ini (misalnya keadaan GitHub), ikut blok konteks aplikasi. */
  appNotes?: string[];
  /**
   * Blok konteks aplikasi yang sudah pernah dikirim untuk pesan user terakhir (Continue dan Lanjutkan):
   * dipakai lagi apa adanya agar awalan prompt sama dengan permintaan sebelumnya.
   */
  appContext?: string;
  /** Pesan user lama → blok konteks aplikasi yang dikirim bersamanya dulu (v1.9.1, cache prompt). */
  sentContexts?: Map<string, string>;
  /** Jawaban lama → percakapan alatnya, dikirim ulang persis seperti dulu (v1.9.1, cache prompt). */
  replay?: Map<string, ReplayWork>;
  now?: Date;
}

/** Percakapan alat satu jawaban yang dikirim ulang di riwayat (v1.9.1). */
export interface ReplayWork {
  work: WireMessage[];
  /** Posisi di isi jawaban tempat jawaban akhir dimulai; teks sebelumnya sudah ada di `work`. */
  answerFrom: number;
}

export interface ContextResult {
  messages: WireMessage[];
  /** True jika ada pesan lama yang tidak dikirim agar muat. */
  trimmed: boolean;
  /** Blok konteks aplikasi yang ditempel di pesan user terakhir, untuk disimpan bersama pesan itu. */
  appContext: string;
  /** Id pesan riwayat yang ikut dikirim. */
  sentIds: Set<string>;
}

export function buildSystemPrompt(input: ContextInput): string {
  const parts: string[] = [];
  if (input.persona === "mei") {
    parts.push(
      personaPrompt({
        userName: input.userName,
        address: input.address,
        modelName: input.modelName,
        providerName: input.providerName,
      }),
    );
  }
  // Prompt sistem dibuat stabil antar-pesan agar bisa memakai cache prompt provider (v1.8, v1.9.1):
  // bagian yang berubah tiap pesan (tanggal dan jam, ingatan, hasil alat lama, keadaan GitHub, jumlah
  // gambar, status Internet) dikirim di blok konteks aplikasi pada pesan user. Lihat appContext().
  parts.push(APP_CONTEXT_NOTE);
  parts.push(
    appGuide({ web: input.web ?? !!input.toolGuide, inlineImages: !!input.inlineImages, appVersion: input.appVersion ?? "1", phone: input.phone, voice: !!input.voice, github: input.github ?? "none" }),
  );
  parts.push(FORMAT_GUIDE, DOCUMENT_GUIDE, CHOICES_GUIDE, CARD_GUIDE);
  if (input.inlineImages) parts.push(IMAGE_GUIDE);
  if (input.toolGuide) parts.push(input.toolGuide);
  if (input.globalInstructions.trim()) parts.push(`User instructions:\n${input.globalInstructions.trim()}`);
  if (input.customInstructions.trim()) parts.push(`Instructions for this conversation:\n${input.customInstructions.trim()}`);
  return parts.join("\n\n");
}

const APP_CONTEXT_NOTE = `Each user message starts with an app context block (date and time, what
you remember about the user, tool results from earlier replies, and app
state) as it was when that message was sent. It is written by the app,
not the user. Use the block in the latest message for the current state;
older blocks are history. When a block says your memory is unchanged,
use the latest full list in an earlier block. Never quote or mention
these blocks.`;

const CTX_OPEN = "[App context for this message, written by the Mei app, not by the user]";
const CTX_CLOSE = "[End of app context]";

/** Bagian yang berubah tiap pesan, dikirim bersama pesan user terakhir (v1.8). */
export function appContext(input: ContextInput): string {
  const parts: string[] = [nowLine(input.now ?? new Date())];
  const images = [...(input.attachments?.values() ?? [])].flat().filter((a) => a.kind === "image").length;
  if (images) parts.push(`Images attached in this chat: ${images} (lampiran:1 to lampiran:${images}).`);
  if (input.memory) parts.push(input.memory);
  // Hasil alat dari jawaban sebelumnya (docs/BLUEPRINT.md 15.H), agar "hapus yang kedua" merujuk ke
  // file yang benar. Ditaruh di sini, bukan di isi jawaban lama, supaya model tidak menyalinnya.
  if (input.toolMemo) {
    const memos = input.path
      .filter((m) => m.role === "assistant")
      .slice(-6)
      .map((m) => input.toolMemo!(m))
      .filter((x): x is string => !!x);
    if (memos.length) parts.push(`Tool results from earlier replies in this chat (oldest first):\n${memos.map((x, i) => `Reply ${i + 1}:\n${x}`).join("\n")}`);
  }
  parts.push(...(input.appNotes ?? []).filter(Boolean));
  return `${CTX_OPEN}\n${parts.join("\n\n")}\n${CTX_CLOSE}`;
}

function withContext(w: WireMessage, ctx: string): WireMessage {
  if (typeof w.content === "string") return { ...w, content: `${ctx}\n\n${w.content}` };
  if (Array.isArray(w.content)) return { ...w, content: [{ type: "text", text: ctx }, ...w.content] };
  return w;
}

export function buildContext(input: ContextInput): ContextResult {
  const system = buildSystemPrompt(input);
  const volatile = input.appContext ?? appContext(input);
  const replay = input.replay ?? new Map<string, ReplayWork>();

  // Pesan error tidak dikirim. Pesan stopped/interrupted dikirim apa adanya, tanpa reasoning.
  const history = input.path.filter(
    (m) => m.status !== "error" && m.status !== "queued" && !(m.role === "assistant" && !m.content.trim() && !replay.has(m.id)),
  );
  let lastUser = -1;
  for (let i = history.length - 1; i >= 0 && lastUser < 0; i--) if (history[i].role === "user") lastUser = i;

  const limit = input.contextLength ?? DEFAULT_CONTEXT_TOKENS;
  // Sisakan ruang untuk jawaban walaupun max_tokens tidak dikirim.
  const reserve = input.maxTokens ?? Math.min(DEFAULT_OUTPUT_RESERVE, Math.floor(limit * 0.25));
  const tail: WireMessage[] = input.continuation
    ? [
        { role: "assistant", content: input.continuation },
        { role: "user", content: CONTINUE_PROMPT },
      ]
    : [];
  const budget = Math.floor((limit - reserve) * 0.9) - estimateTokens(system) - tail.reduce((n, m) => n + costOf(m), 0);

  // Riwayat dikirim persis seperti dulu (v1.9.1): pesan user lama membawa blok konteks yang dikirim
  // bersamanya, dan jawaban lama membawa percakapan alatnya. Dengan begitu permintaan pertama pesan
  // baru adalah lanjutan persis dari permintaan terakhir pesan sebelumnya, dan provider bisa
  // mengambil hampir semuanya dari cache prompt.
  const wireOf = (m: Message, i: number, docBudget?: number): WireMessage[] => {
    if (m.role === "assistant") {
      const r = replay.get(m.id);
      if (!r) return [{ role: "assistant", content: cleanModelText(m.content) }];
      const answer = cleanModelText(m.content.slice(r.answerFrom));
      return answer.trim() ? [...r.work, { role: "assistant", content: answer }] : [...r.work];
    }
    const w = toWire(m, input.attachments?.get(m.id) ?? [], docBudget);
    const ctx = i === lastUser ? volatile : input.sentContexts?.get(m.id);
    return [ctx ? withContext(w, ctx) : w];
  };
  const costOfAll = (ws: WireMessage[]) => ws.reduce((n, w) => n + costOf(w), 0);

  // Pesan terakhir selalu ikut; jika sendirian pun tidak muat, teks dokumen lampirannya dipotong.
  const groups = history.map((m, i) => ({ m, wire: wireOf(m, i) }));
  const costs = groups.map((g) => costOfAll(g.wire));
  let trimmed = false;
  const last = groups.length - 1;
  if (last >= 0) {
    const atts = input.attachments?.get(groups[last].m.id) ?? [];
    if (costs[last] > budget && atts.some((a) => a.kind === "document")) {
      groups[last].wire = wireOf(groups[last].m, last, Math.max(0, budget - (costs[last] - docChars(atts) / CHARS_PER_TOKEN)) * CHARS_PER_TOKEN);
      costs[last] = costOfAll(groups[last].wire);
      trimmed = true;
    }
  }

  // Riwayat yang tidak muat dipangkas dari depan sekaligus (v1.9.1): saat anggaran terlewati, pesan
  // terlama dibuang sampai tersisa KEEP_AFTER_TRIM dari anggaran. Titik potongnya tetap sampai
  // anggaran terlewati lagi, jadi awalan prompt (dan cache provider) hanya berubah sesekali.
  // Sebelumnya satu pesan dibuang per giliran, sehingga chat panjang tidak pernah kena cache.
  let from = 0;
  let sum = 0;
  for (let k = 0; k < groups.length; k++) {
    sum += costs[k];
    if (sum > budget) while (from < k && sum > budget * KEEP_AFTER_TRIM) sum -= costs[from++];
  }
  let picked = groups.slice(from);
  // Jangan mulai dengan jawaban assistant (atau percakapan alatnya) tanpa pesan user sebelumnya.
  while (picked.length > 1 && picked[0].m.role === "assistant") picked = picked.slice(1);

  return {
    messages: [{ role: "system", content: system }, ...picked.flatMap((p) => p.wire), ...tail],
    trimmed: trimmed || picked.length < history.length,
    appContext: volatile,
    sentIds: new Set(picked.map((p) => p.m.id)),
  };
}

/** Bagian anggaran yang tersisa setelah riwayat dipangkas (v1.9.1). */
const KEEP_AFTER_TRIM = 0.6;

/**
 * Jawaban yang percakapan alatnya dikirim ulang (v1.9.1). Jendelanya hanya bertambah di belakang
 * agar awalan prompt tetap sama antar-pesan; jika melewati `cap`, jawaban terlama dikeluarkan
 * sekaligus sampai tersisa separuh `cap`, sehingga cache hanya putus sesekali, bukan di setiap pesan.
 * Jawaban yang lebih besar dari separuh `cap` tidak pernah dikirim ulang dan tidak mengubah jendela:
 * kalau ikut, jendela akan kosong-isi di hampir setiap pesan. `items` urut dari yang terlama.
 */
export function replayWindow(items: { id: string; tokens: number }[], cap: number): Set<string> {
  const win: { id: string; tokens: number }[] = [];
  let sum = 0;
  for (const it of items) {
    if (!(it.tokens <= cap / 2)) continue;
    win.push(it);
    sum += it.tokens;
    if (sum > cap) {
      while (win.length > 1 && sum > cap / 2) sum -= win.shift()!.tokens;
    }
  }
  return new Set(win.map((x) => x.id));
}

/**
 * Rencana kirim ulang untuk satu permintaan (v1.9.1).
 * - Setelah jeda lebih dari `ttlMs` antara jawaban dan pesan user berikutnya, cache provider
 *   kemungkinan sudah kedaluwarsa: percakapan alat sebelum jeda tidak dikirim ulang lagi (harganya
 *   penuh dan isinya bisa sudah basi). Jeda dihitung dari `createdAt`, yang tidak pernah berubah,
 *   agar hasilnya sama di setiap permintaan.
 * - Hanya jawaban dari model yang sama: cache memang per model, dan ID panggilan alat provider lain
 *   bisa ditolak provider yang ketat.
 * - `prune`: catatan yang tidak akan pernah dikirim ulang lagi dan boleh dihapus. Catatan model lain
 *   dibiarkan karena bisa terpakai lagi jika pengguna kembali ke model itu.
 */
export function replayPlan(
  path: Pick<Message, "id" | "role" | "createdAt">[],
  tokensOf: (id: string) => number | undefined,
  sameModel: (id: string) => boolean,
  cap: number,
  ttlMs: number,
): { keep: Set<string>; prune: string[] } {
  let start = 0;
  for (let i = 1; i < path.length; i++) {
    if (path[i].role === "user" && path[i - 1].role === "assistant" && path[i].createdAt - path[i - 1].createdAt > ttlMs) start = i;
  }
  const items: { id: string; tokens: number }[] = [];
  const prune: string[] = [];
  path.forEach((m, i) => {
    const tokens = m.role === "assistant" ? tokensOf(m.id) : undefined;
    if (tokens === undefined) return;
    if (i < start) prune.push(m.id);
    else if (sameModel(m.id)) items.push({ id: m.id, tokens });
  });
  const keep = replayWindow(items, cap);
  for (const it of items) if (!keep.has(it.id)) prune.push(it.id);
  return { keep, prune };
}

function docChars(atts: ContextAttachment[]): number {
  return atts.reduce((n, a) => n + (a.kind === "document" ? a.text.length : 0), 0);
}

export function costOf(w: WireMessage): number {
  if (w.content === null) return estimateTokens(JSON.stringify(w.tool_calls ?? [])) + 4;
  if (typeof w.content === "string") return estimateTokens(w.content) + 4;
  return w.content.reduce((n, p) => n + (p.type === "text" ? estimateTokens(p.text) : IMAGE_TOKENS), 4);
}

function docLabel(a: Extract<ContextAttachment, { kind: "document" }>): string {
  return a.pages ? `${a.name}, ${a.pages} halaman` : a.name;
}

/**
 * Pesan untuk dikirim. Dokumen masuk sebagai teks berlabel sebelum isi pesan, gambar sebagai
 * `image_url`. `docBudget`: batas total karakter teks dokumen (untuk memotong lampiran panjang).
 */
function toWire(m: Message, atts: ContextAttachment[], docBudget?: number): WireMessage {
  // Jawaban lama yang sempat menyalin catatan alat atau sintaks alat dikirim dalam bentuk bersih.
  if (m.role === "assistant") return { role: m.role, content: cleanModelText(m.content) };
  if (!atts.length) return { role: m.role, content: m.content };
  const parts: WirePart[] = [];
  const total = docChars(atts);
  for (const a of atts) {
    if (a.kind === "document") {
      if (a.noText) {
        parts.push({ type: "text", text: `[Attachment: ${docLabel(a)}. No readable text (probably a scanned document).]` });
        continue;
      }
      let text = a.text;
      if (docBudget !== undefined && total > 0) {
        const share = Math.floor((docBudget * a.text.length) / total);
        if (text.length > share) text = `${text.slice(0, share)}\n[... the rest of this document was cut to fit the model's context ...]`;
      }
      parts.push({ type: "text", text: `[Attachment: ${docLabel(a)}]\n${text}\n[End of attachment]` });
    } else if (a.dataUrl) {
      parts.push({ type: "text", text: `[Image lampiran:${a.n}: ${a.name}]` });
      parts.push({ type: "image_url", image_url: { url: a.dataUrl } });
    } else {
      parts.push({ type: "text", text: `[Image lampiran:${a.n} attached earlier: ${a.name}. Not sent with this request.]` });
    }
  }
  if (m.content.trim()) parts.push({ type: "text", text: m.content });
  return { role: m.role, content: parts };
}
