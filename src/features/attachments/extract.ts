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

/** HTML dari mammoth menjadi Markdown: heading, list, tabel, tebal/miring tetap terbaca model. */
function htmlToMarkdown(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const inline = (n: Node): string => {
    if (n.nodeType === Node.TEXT_NODE) return n.textContent ?? "";
    if (n.nodeType !== Node.ELEMENT_NODE) return "";
    const el = n as Element;
    const inner = Array.from(el.childNodes).map(inline).join("");
    if (el.tagName === "STRONG" || el.tagName === "B") return inner.trim() ? `**${inner}**` : inner;
    if (el.tagName === "EM" || el.tagName === "I") return inner.trim() ? `*${inner}*` : inner;
    if (el.tagName === "BR") return "\n";
    return inner;
  };
  const out: string[] = [];
  const list = (el: Element, depth: number) => {
    let i = 1;
    for (const li of Array.from(el.children)) {
      if (li.tagName !== "LI") continue;
      const own = Array.from(li.childNodes).filter((c) => !(c instanceof Element && (c.tagName === "UL" || c.tagName === "OL")));
      out.push(`${"  ".repeat(depth)}${el.tagName === "OL" ? `${i++}.` : "-"} ${own.map(inline).join("").trim()}`);
      for (const sub of Array.from(li.children)) if (sub.tagName === "UL" || sub.tagName === "OL") list(sub, depth + 1);
    }
  };
  for (const el of Array.from(doc.body.children)) {
    if (/^H[1-6]$/.test(el.tagName)) out.push(`${"#".repeat(Number(el.tagName[1]))} ${inline(el).trim()}`, "");
    else if (el.tagName === "UL" || el.tagName === "OL") {
      list(el, 0);
      out.push("");
    } else if (el.tagName === "TABLE") {
      const rows = Array.from(el.querySelectorAll("tr")).map((tr) => Array.from(tr.children).map((c) => inline(c).replace(/\|/g, "/").replace(/\s+/g, " ").trim()));
      if (rows.length) {
        const cols = Math.max(...rows.map((r) => r.length));
        const fmt = (r: string[]) => `| ${Array.from({ length: cols }, (_, i) => r[i] ?? "").join(" | ")} |`;
        out.push(fmt(rows[0]), `|${" --- |".repeat(cols)}`, ...rows.slice(1).map(fmt), "");
      }
    } else {
      const t = inline(el).trim();
      if (t) out.push(t, "");
    }
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export async function extractDocx(data: ArrayBuffer): Promise<Extracted> {
  const mammoth = await import("mammoth");
  const r = await mammoth.convertToHtml({ arrayBuffer: data });
  let text = htmlToMarkdown(r.value);
  if (!text.replace(/\s/g, "")) text = (await mammoth.extractRawText({ arrayBuffer: data })).value.trim();
  // Ringkasan format asli agar revisi dan dokumen baru mengikuti polanya (docs/BLUEPRINT.md 15.J).
  const { describeDocx } = await import("../documents/docx");
  const style = await describeDocx(new Blob([data]));
  return { text: style ? `[Formatting: ${style}]\n\n${text}` : text };
}
