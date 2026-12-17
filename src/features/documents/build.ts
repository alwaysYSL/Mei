// Membuat file dari blok dokumen Mei (docs/BLUEPRINT.md 15.J). Dimuat terpisah (lazy) saat pertama
// kali dokumen disimpan, dibagikan, atau dibuka.

import { writeDocx, DOCX_MIME } from "./docx";
import { parseDocument } from "./parse";
import { writePdf } from "./pdf";
import { docKind } from "./meta";

export async function buildDocument(opts: { name: string; content: string; base?: Blob | null }): Promise<{ blob: Blob; mime: string }> {
  const kind = docKind(opts.name);
  if (kind === "docx") return { blob: await writeDocx(parseDocument(opts.content), opts.base ?? undefined), mime: DOCX_MIME };
  if (kind === "pdf") return { blob: writePdf(parseDocument(opts.content), opts.name.replace(/\.pdf$/i, "")), mime: "application/pdf" };
  const mime = kind === "md" ? "text/markdown" : "text/plain";
  return { blob: new Blob([opts.content], { type: `${mime};charset=utf-8` }), mime };
}
