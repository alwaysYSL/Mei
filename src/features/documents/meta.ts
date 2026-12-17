// Blok dokumen dari model (docs/BLUEPRINT.md 15.J):
//   ```dokumen nama="Laporan.docx" dasar="Proposal.docx" perubahan="Bagian 4 ditulis ulang; Tabel baru"
//   # Judul
//   …Markdown…
//   ```

export type DocKind = "docx" | "pdf" | "md" | "txt";

export interface DocMeta {
  name: string;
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
  if (!/\.(docx|pdf|md|markdown|txt)$/i.test(name)) name += ".docx";
  const changes = (attr(m, "perubahan") ?? attr(m, "changes") ?? "")
    .split(/\s*;\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
  return { name, base: attr(m, "dasar") ?? attr(m, "base"), changes };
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
