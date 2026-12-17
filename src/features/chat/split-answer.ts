import type { ToolStep } from "../../core/db/types";

// Membagi jawaban menjadi teks dan kelompok langkah alat sesuai posisi alat dipanggil
// (ToolStep.textOffset). Langkah tanpa posisi (jawaban sebelum v1.4) tampil di atas teks.

export type AnswerSegment =
  | { kind: "text"; at: number; text: string }
  /** `answered`: sudah ada teks setelah kelompok ini (untuk label baris alat). */
  | { kind: "steps"; at: number; steps: ToolStep[]; answered: boolean };

export function splitAnswer(text: string, steps: ToolStep[]): AnswerSegment[] {
  const groups = new Map<number, ToolStep[]>();
  for (const s of steps) {
    const at = Math.min(Math.max(0, s.textOffset ?? 0), text.length);
    groups.set(at, [...(groups.get(at) ?? []), s]);
  }
  const out: AnswerSegment[] = [];
  let prev = 0;
  for (const at of [...groups.keys()].sort((a, b) => a - b)) {
    const chunk = text.slice(prev, at);
    if (chunk.trim()) out.push({ kind: "text", at: prev, text: chunk.trimEnd() });
    out.push({ kind: "steps", at, steps: groups.get(at)!, answered: !!text.slice(at).trim() });
    prev = at;
  }
  const rest = text.slice(prev);
  if (rest.trim()) out.push({ kind: "text", at: prev, text: rest.replace(/^\s+/, "") });
  return out;
}
