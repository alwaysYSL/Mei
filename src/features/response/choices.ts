// Blok ```pilihan dari model (docs/BLUEPRINT.md 15.M): satu pilihan per baris.
import { cleanModelText } from "./clean";
import { plainCards } from "./cards";

/** Teks jawaban tanpa blok pilihan, dengan kartu sebagai teks biasa (untuk Salin dan Bagikan). */
export function stripChoices(text: string): string {
  return plainCards(cleanModelText(text)).replace(/\n*```(?:pilihan|choices)[^\n]*\n[\s\S]*?(?:```|$)/g, "").trimEnd();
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
