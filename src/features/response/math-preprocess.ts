// Pra-pemrosesan sebelum Markdown di-parse (docs/BLUEPRINT.md 9.C), hanya di luar kode:
// - \( … \) → $ … $ dan \[ … \] → $$ … $$, karena remark-math hanya mengenali $.
// - $ yang diikuti angka murni ($25, $1.500,00) di-escape agar tidak dibaca sebagai rumus.
// Diambil dari aplikasi uji Phase 0.

const CODE = /(```[\s\S]*?(?:```|$)|~~~[\s\S]*?(?:~~~|$)|`[^`\n]*`)/g;
const CURRENCY = /(^|[^\\$\w])\$(?=\d[\d.,]*(?:\s|$|[,.;:!?)](?:\s|$)))/gm;

export function preprocessMarkdown(markdown: string): string {
  return markdown
    .split(CODE)
    .map((part, i) => {
      // Hasil split dengan capture group: indeks ganjil adalah potongan kode.
      if (i % 2 === 1) return part;
      return part
        .replace(CURRENCY, "$1\\$")
        .replace(/\\\[([\s\S]*?)\\\]/g, (_, m: string) => `$$${m}$$`)
        .replace(/\\\(([\s\S]*?)\\\)/g, (_, m: string) => `$${m}$`);
    })
    .join("");
}
