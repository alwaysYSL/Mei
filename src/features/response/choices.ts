// Blok ```pilihan dari model (docs/BLUEPRINT.md 15.M): satu pilihan per baris.
import { cleanModelText } from "./clean";

/** Teks jawaban tanpa blok pilihan (untuk Salin dan Bagikan). */
export function stripChoices(text: string): string {
  return cleanModelText(text).replace(/\n*```(?:pilihan|choices)[^\n]*\n[\s\S]*?(?:```|$)/g, "").trimEnd();
}

/** Sisa sintaks pemanggilan alat yang kadang bocor dari model ke teks (`</parameter>`, `<invoke …>`). */
const MARKUP = /<\/?[a-z_][\w:-]*(?:\s[^>]*)?>|^[[{]/i;

export function parseChoices(code: string): string[] {
  return code
    .split("\n")
    .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim())
    .filter((l) => l && !MARKUP.test(l))
    .slice(0, 4)
    .map((l) => (l.length > 60 ? `${l.slice(0, 57)}…` : l));
}
