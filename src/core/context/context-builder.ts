import type { WireMessage } from "../api/request-builder";
import type { Message, Persona } from "../db/types";
import { CONTINUE_PROMPT, FORMAT_GUIDE, formatDate, personaPrompt } from "./prompts";

// Penyusun konteks (docs/BLUEPRINT.md 10.D).

export const DEFAULT_CONTEXT_TOKENS = 32_000;
const DEFAULT_OUTPUT_RESERVE = 4096;
const CHARS_PER_TOKEN = 3.5;

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / CHARS_PER_TOKEN);
}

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
  parts.push(FORMAT_GUIDE);
  if (input.globalInstructions.trim()) parts.push(`User instructions:\n${input.globalInstructions.trim()}`);
  if (input.customInstructions.trim()) parts.push(`Instructions for this conversation:\n${input.customInstructions.trim()}`);
  return parts.join("\n\n");
}

export function buildContext(input: ContextInput): ContextResult {
  const system = buildSystemPrompt(input);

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
  const budget = Math.floor((limit - reserve) * 0.9) - estimateTokens(system) - tail.reduce((n, m) => n + estimateTokens(m.content) + 4, 0);

  // Ambil dari yang terbaru ke belakang sampai anggaran habis. Pesan user terakhir selalu ikut.
  const picked: Message[] = [];
  let used = 0;
  for (let i = history.length - 1; i >= 0; i--) {
    const m = history[i];
    const cost = estimateTokens(m.content) + 4;
    const isLast = i === history.length - 1;
    if (!isLast && used + cost > budget) break;
    picked.unshift(m);
    used += cost;
  }

  // Jangan mulai dengan pesan assistant tanpa pesan user sebelumnya.
  while (picked.length > 1 && picked[0].role === "assistant") picked.shift();

  return {
    messages: [{ role: "system", content: system }, ...picked.map((m) => ({ role: m.role, content: m.content })), ...tail],
    trimmed: picked.length < history.length,
  };
}
