import type { WireMessage, WirePart } from "../api/request-builder";
import type { Message, Persona } from "../db/types";
import { cleanModelText } from "../../features/response/clean";
import { appGuide, type AppGuideVars, CARD_GUIDE, CHOICES_GUIDE, CONTINUE_PROMPT, nowLine, DOCUMENT_GUIDE, FORMAT_GUIDE, formatDate, IMAGE_GUIDE, personaPrompt } from "./prompts";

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
  now?: Date;
}

export interface ContextResult {
  messages: WireMessage[];
  /** True jika ada pesan lama yang tidak dikirim agar muat. */
  trimmed: boolean;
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
        date: formatDate(input.now ?? new Date()),
      }),
    );
  }
  // Prompt sistem dibuat stabil antar-pesan agar bisa memakai cache prompt provider (v1.8): bagian
  // yang berubah tiap pesan (jam, ingatan, hasil alat lama, keadaan GitHub) dikirim di blok konteks
  // aplikasi pada pesan user terakhir. Lihat appContext().
  parts.push(APP_CONTEXT_NOTE);
  const imageCount = [...(input.attachments?.values() ?? [])].flat().filter((a) => a.kind === "image").length;
  parts.push(
    appGuide({ web: input.web ?? !!input.toolGuide, inlineImages: !!input.inlineImages, imageCount, appVersion: input.appVersion ?? "1", phone: input.phone, voice: !!input.voice, github: input.github ?? "none" }),
  );
  parts.push(FORMAT_GUIDE, DOCUMENT_GUIDE, CHOICES_GUIDE, CARD_GUIDE);
  if (input.inlineImages) parts.push(IMAGE_GUIDE);
  if (input.toolGuide) parts.push(input.toolGuide);
  if (input.globalInstructions.trim()) parts.push(`User instructions:\n${input.globalInstructions.trim()}`);
  if (input.customInstructions.trim()) parts.push(`Instructions for this conversation:\n${input.customInstructions.trim()}`);
  return parts.join("\n\n");
}

const APP_CONTEXT_NOTE = `The latest user message starts with an app context block (current time,
what you remember about the user, tool results from earlier replies, and
app state). It is written by the app, not the user: use it, but never
quote or mention it.`;

const CTX_OPEN = "[App context for this message, written by the Mei app, not by the user]";
const CTX_CLOSE = "[End of app context]";

/** Bagian yang berubah tiap pesan, dikirim bersama pesan user terakhir (v1.8). */
export function appContext(input: ContextInput): string {
  const parts: string[] = [nowLine(input.now ?? new Date())];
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
  const volatile = appContext(input);

  // Pesan error tidak dikirim. Pesan stopped/interrupted dikirim apa adanya, tanpa reasoning.
  const history = input.path.filter(
    (m) => m.status !== "error" && m.status !== "queued" && !(m.role === "assistant" && !m.content.trim()),
  );

  const limit = input.contextLength ?? DEFAULT_CONTEXT_TOKENS;
  // Sisakan ruang untuk jawaban walaupun max_tokens tidak dikirim.
  const reserve = input.maxTokens ?? Math.min(DEFAULT_OUTPUT_RESERVE, Math.floor(limit * 0.25));
  const tail: WireMessage[] = input.continuation
    ? [
        { role: "assistant", content: input.continuation },
        { role: "user", content: CONTINUE_PROMPT },
      ]
    : [];
  const budget = Math.floor((limit - reserve) * 0.9) - estimateTokens(system) - estimateTokens(volatile) - tail.reduce((n, m) => n + costOf(m), 0);

  // Ambil dari yang terbaru ke belakang sampai anggaran habis. Pesan user terakhir selalu ikut;
  // jika lampirannya terlalu panjang, teks dokumennya dipotong agar muat.
  const picked: WireMessage[] = [];
  let used = 0;
  let trimmed = false;
  for (let i = history.length - 1; i >= 0; i--) {
    const m = history[i];
    const atts = input.attachments?.get(m.id) ?? [];
    const isLast = i === history.length - 1;
    let wire = toWire(m, atts);
    let cost = costOf(wire);
    if (isLast && cost > budget - used && atts.some((a) => a.kind === "document")) {
      wire = toWire(m, atts, Math.max(0, budget - used - (cost - docChars(atts) / CHARS_PER_TOKEN)) * CHARS_PER_TOKEN);
      cost = costOf(wire);
      trimmed = true;
    }
    if (!isLast && used + cost > budget) break;
    picked.unshift(wire);
    used += cost;
  }

  // Jangan mulai dengan pesan assistant tanpa pesan user sebelumnya.
  while (picked.length > 1 && picked[0].role === "assistant") picked.shift();
  // Blok konteks aplikasi menempel di pesan user terakhir, jadi riwayat sebelumnya tetap sama persis
  // antar-pesan dan bisa diambil dari cache prompt provider.
  for (let i = picked.length - 1; i >= 0; i--) {
    if (picked[i].role !== "user") continue;
    picked[i] = withContext(picked[i], volatile);
    break;
  }

  return {
    messages: [{ role: "system", content: system }, ...picked, ...tail],
    trimmed: trimmed || picked.length < history.length,
  };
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
