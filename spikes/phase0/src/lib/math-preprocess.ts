// Mengubah delimiter LaTeX \( \) dan \[ \] menjadi $ $ dan $$ $$,
// hanya di luar code block dan inline code (blueprint 9.C).

const CODE = /(```[\s\S]*?(?:```|$)|~~~[\s\S]*?(?:~~~|$)|`[^`\n]*`)/g;

// `$` yang diikuti angka murni (misalnya "$25", "$1.500,00") dianggap mata uang
// dan di-escape agar tidak dibaca sebagai awal rumus. "$5$" dan "$2^n$" tidak terpengaruh.
const CURRENCY = /(^|[^\\$\w])\$(?=\d[\d.,]*(?:\s|$|[,.;:!?)](?:\s|$)))/gm;

export interface PreprocessOptions {
  delimiters?: boolean;
  currency?: boolean;
}

export function preprocessMath(markdown: string, opts: PreprocessOptions = { delimiters: true, currency: true }): string {
  return markdown
    .split(CODE)
    .map((part, i) => {
      // Hasil split dengan capture group: indeks ganjil adalah potongan kode.
      if (i % 2 === 1) return part;
      let out = part;
      if (opts.currency) out = out.replace(CURRENCY, "$1\\$");
      if (opts.delimiters) {
        out = out
          .replace(/\\\[([\s\S]*?)\\\]/g, (_, m: string) => `$$${m}$$`)
          .replace(/\\\(([\s\S]*?)\\\)/g, (_, m: string) => `$${m}$`);
      }
      return out;
    })
    .join("");
}
