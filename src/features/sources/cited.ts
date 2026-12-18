/** Nomor sumber yang dikutip di teks jawaban ("[3]"). */
export function citedNumbers(text: string): Set<number> {
  return new Set([...text.matchAll(/\[(\d{1,2})\]/g)].map((m) => Number(m[1])));
}
