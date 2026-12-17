// Blok ```pilihan dari model (docs/BLUEPRINT.md 15.M): satu pilihan per baris.

/** Teks jawaban tanpa blok pilihan (untuk Salin dan Bagikan). */
export function stripChoices(text: string): string {
  return text.replace(/\n*```(?:pilihan|choices)[^\n]*\n[\s\S]*?(?:```|$)/g, "").trimEnd();
}

export function parseChoices(code: string): string[] {
  return code
    .split("\n")
    .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim())
    .filter(Boolean)
    .slice(0, 4)
    .map((l) => (l.length > 60 ? `${l.slice(0, 57)}…` : l));
}
