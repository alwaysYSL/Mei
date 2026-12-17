import { imageMarkersToMarkdown } from "../images/markers";

// Pra-pemrosesan sebelum Markdown di-parse (docs/BLUEPRINT.md 9.C), hanya di luar kode:
// - Penanda gambar [[image: …]] menjadi gambar Markdown khusus (docs/BLUEPRINT.md 15.C).
// - \( … \) → $ … $ dan \[ … \] → $$ … $$, karena remark-math hanya mengenali $.
//   \[ … \] yang berdiri sendiri di satu baris menjadi blok $$ (rumus besar, bukan inline).
// - $ yang diikuti angka murni ($25, $1.500,00) di-escape agar tidak dibaca sebagai rumus.
//
// Kode yang dilindungi: fenced block (``` atau ~~~, panjang fence berapa pun, termasuk yang belum
// ditutup selama streaming) dan inline code dengan backtick berapa pun.

const CURRENCY = /(^|[^\\$\w])\$(?=\d[\d.,]*(?:\s|$|[,.;:!?)](?:\s|$)))/gm;
const INLINE_CODE = /(`+)(?:[\s\S]*?[^`])?\1(?!`)/g;
const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})/;

function transformText(text: string): string {
  return imageMarkersToMarkdown(text)
    .replace(CURRENCY, "$1\\$")
    .replace(/^([ \t]*)\\\[([\s\S]*?)\\\][ \t]*$/gm, (_, indent: string, m: string) => `${indent}$$\n${m.trim()}\n$$`)
    .replace(/\\\[([\s\S]*?)\\\]/g, (_, m: string) => `$$${m}$$`)
    .replace(/\\\(([\s\S]*?)\\\)/g, (_, m: string) => `$${m}$`);
}

/** Bagian teks di luar fenced code block diproses; isi block dibiarkan apa adanya. */
function splitFences(markdown: string): { code: boolean; text: string }[] {
  const lines = markdown.split("\n");
  const out: { code: boolean; text: string }[] = [];
  let buf: string[] = [];
  let fence: { char: string; len: number } | null = null;
  const flush = (code: boolean) => {
    if (buf.length) out.push({ code, text: buf.join("\n") });
    buf = [];
  };
  for (const line of lines) {
    if (!fence) {
      const m = FENCE_OPEN.exec(line);
      if (m) {
        flush(false);
        fence = { char: m[1][0], len: m[1].length };
      }
      buf.push(line);
    } else {
      buf.push(line);
      const close = new RegExp(`^ {0,3}\\${fence.char}{${fence.len},}[ \\t]*$`);
      if (close.test(line)) {
        flush(true);
        fence = null;
      }
    }
  }
  flush(fence !== null);
  return out;
}

export interface PreprocessOptions {
  /** Nomor sumber → URL, untuk mengubah sitasi [n] menjadi link (docs/BLUEPRINT.md 15.E). */
  cites?: Map<number, string>;
  citeTitle?: string;
}

function linkCites(text: string, o: PreprocessOptions): string {
  const cites = o.cites;
  if (!cites) return text;
  // [3] atau [1][2], tetapi bukan [3](…) yang sudah link atau [^3] catatan kaki.
  return text.replace(/\[(\d{1,2})\](?!\()/g, (m, n: string) => {
    const url = cites.get(Number(n));
    return url ? `[${n}](<${url.replace(/>/g, "%3E")}> "${o.citeTitle ?? ""}")` : m;
  });
}

export function preprocessMarkdown(markdown: string, opts: PreprocessOptions = {}): string {
  return splitFences(markdown)
    .map((seg) => {
      if (seg.code) return seg.text;
      // Inline code dilindungi: hanya teks di antaranya yang diproses.
      let result = "";
      let last = 0;
      for (const m of seg.text.matchAll(INLINE_CODE)) {
        result += linkCites(transformText(seg.text.slice(last, m.index)), opts) + m[0];
        last = m.index + m[0].length;
      }
      return result + linkCites(transformText(seg.text.slice(last)), opts);
    })
    .join("\n");
}
