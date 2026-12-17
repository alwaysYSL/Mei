// Blok dokumen dari model (docs/BLUEPRINT.md 15.J):
//   ```dokumen nama="Laporan.docx" dasar="Proposal.docx" perubahan="Bagian 4 ditulis ulang; Tabel baru"
//   # Judul
//   …Markdown…
//   ```

export type DocKind = "docx" | "pdf" | "md" | "txt";

/** Ekstensi kode: blok dokumen dengan nama seperti ini ditampilkan sebagai code block biasa. */
const CODE_EXT: Record<string, string> = {
  html: "html", htm: "html", css: "css", js: "javascript", mjs: "javascript", ts: "typescript", tsx: "tsx", jsx: "jsx",
  py: "python", json: "json", java: "java", kt: "kotlin", c: "c", cpp: "cpp", go: "go", rs: "rust", php: "php",
  rb: "ruby", sh: "bash", sql: "sql", xml: "xml", yaml: "yaml", yml: "yaml", svg: "xml", swift: "swift", dart: "dart",
};

export interface DocMeta {
  name: string;
  /** Bahasa code block jika model keliru menaruh kode di blok dokumen (misalnya nama="game.html"). */
  codeLanguage: string | null;
  /** Nama lampiran DOCX yang gayanya dipakai (edit dokumen). */
  base: string | null;
  changes: string[];
}

function attr(meta: string, key: string): string | null {
  const m = new RegExp(`${key}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|(\\S+))`, "i").exec(meta);
  return m ? (m[1] ?? m[2] ?? m[3] ?? "").trim() : null;
}

export function parseDocMeta(meta: string | undefined): DocMeta {
  const m = meta ?? "";
  let name = attr(m, "nama") ?? attr(m, "name") ?? "Dokumen.docx";
  name = name.replace(/[\\/:*?"<>|]+/g, "-").slice(0, 120) || "Dokumen.docx";
  // "game.html.docx" atau "game.html": kode, bukan dokumen.
  const exts = name.toLowerCase().split(".").slice(1);
  const codeExt = exts.find((e) => e in CODE_EXT);
  if (!codeExt && !/\.(docx|pdf|md|markdown|txt)$/i.test(name)) name += ".docx";
  const changes = (attr(m, "perubahan") ?? attr(m, "changes") ?? "")
    .split(/\s*;\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
  return { name, codeLanguage: codeExt ? CODE_EXT[codeExt] : null, base: attr(m, "dasar") ?? attr(m, "base"), changes };
}

export function docKind(name: string): DocKind {
  if (/\.pdf$/i.test(name)) return "pdf";
  if (/\.(md|markdown)$/i.test(name)) return "md";
  if (/\.txt$/i.test(name)) return "txt";
  return "docx";
}

export const KIND_LABEL: Record<DocKind, string> = { docx: "Word", pdf: "PDF", md: "Markdown", txt: "Teks" };

/** Revisi tidak menimpa nama file asli: "Proposal.docx" menjadi "Proposal (revisi 1).docx". */
export function revisionName(name: string, base: string | null): string {
  if (!base || name.toLowerCase() !== base.toLowerCase()) return name;
  const dot = name.lastIndexOf(".");
  return `${name.slice(0, dot)} (revisi 1)${name.slice(dot)}`;
}
