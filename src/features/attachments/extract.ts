// Ekstraksi teks dokumen (docs/BLUEPRINT.md 15.B). Modul ini dan library-nya dimuat terpisah saat
// pertama kali ada lampiran dokumen, agar tidak menambah ukuran pembukaan aplikasi.

import { GlobalWorkerOptions, getDocument } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

GlobalWorkerOptions.workerSrc = workerUrl;

export interface Extracted {
  text: string;
  pages?: number;
}

export async function extractPdf(data: ArrayBuffer): Promise<Extracted> {
  const task = getDocument({ data: new Uint8Array(data) });
  const doc = await task.promise;
  try {
    const parts: string[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      let line = "";
      const lines: string[] = [];
      for (const item of content.items) {
        if (!("str" in item)) continue;
        line += item.str;
        if (item.hasEOL) {
          lines.push(line);
          line = "";
        }
      }
      if (line) lines.push(line);
      parts.push(lines.join("\n").replace(/[ \t]+\n/g, "\n").trim());
      page.cleanup();
    }
    return { text: parts.filter(Boolean).join("\n\n"), pages: doc.numPages };
  } finally {
    void task.destroy();
  }
}

export async function extractDocx(data: ArrayBuffer): Promise<Extracted> {
  const mammoth = await import("mammoth");
  const r = await mammoth.extractRawText({ arrayBuffer: data });
  return { text: r.value.replace(/\n{3,}/g, "\n\n").trim() };
}
