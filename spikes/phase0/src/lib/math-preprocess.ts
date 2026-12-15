// Mengubah delimiter LaTeX \( \) dan \[ \] menjadi $ $ dan $$ $$,
// hanya di luar code block dan inline code (blueprint 9.C).

const CODE = /(```[\s\S]*?(?:```|$)|~~~[\s\S]*?(?:~~~|$)|`[^`\n]*`)/g;

export function preprocessMath(markdown: string): string {
  return markdown
    .split(CODE)
    .map((part, i) => {
      // Hasil split dengan capture group: indeks ganjil adalah potongan kode.
      if (i % 2 === 1) return part;
      return part
        .replace(/\\\[([\s\S]*?)\\\]/g, (_, m: string) => `$$${m}$$`)
        .replace(/\\\(([\s\S]*?)\\\)/g, (_, m: string) => `$${m}$`);
    })
    .join("");
}
