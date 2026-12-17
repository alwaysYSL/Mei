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

const cell = (v: unknown) => String(v ?? "").replace(/\|/g, "/").replace(/\s+/g, " ").trim();

/** XLSX/XLS/ODS: setiap sheet menjadi tabel Markdown (docs/BLUEPRINT.md 15.N). */
export async function extractSheet(data: ArrayBuffer): Promise<Extracted & { sheets: number; rows: number }> {
  const XLSX = await import("xlsx");
  const wb = XLSX.read(new Uint8Array(data), { type: "array", cellDates: true });
  const out: string[] = [];
  let rows = 0;
  for (const name of wb.SheetNames) {
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, raw: false, blankrows: false, defval: "" });
    const body = aoa.filter((r) => r.some((c) => String(c ?? "").trim()));
    rows += Math.max(0, body.length - 1);
    out.push(`## Sheet: ${name}`);
    if (!body.length) {
      out.push("(kosong)", "");
      continue;
    }
    const cols = Math.min(40, Math.max(...body.map((r) => r.length)));
    const fmt = (r: unknown[]) => `| ${Array.from({ length: cols }, (_, i) => cell(r[i])).join(" | ")} |`;
    out.push(fmt(body[0]), `|${" --- |".repeat(cols)}`, ...body.slice(1, 2001).map(fmt));
    if (body.length > 2001) out.push(`(… ${body.length - 2001} baris lagi tidak ditampilkan)`);
    out.push("");
  }
  return { text: out.join("\n").trim(), sheets: wb.SheetNames.length, rows };
}

const xmlText = (xml: string, tag: string) =>
  [...xml.matchAll(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "g"))].map((m) => decodeXml(m[1].replace(/<[^>]+>/g, "")));

function decodeXml(s: string): string {
  return s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, "&");
}

/** PPTX: teks per slide (judul dan isi) beserta catatan pembicara. */
export async function extractPptx(data: ArrayBuffer): Promise<Extracted> {
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(data);
  const num = (p: string) => Number(p.match(/(\d+)\.xml$/)?.[1] ?? 0);
  const slides = Object.keys(zip.files).filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p)).sort((a, b) => num(a) - num(b));
  const parts: string[] = [];
  for (const p of slides) {
    const xml = await zip.file(p)!.async("string");
    const paras = [...xml.matchAll(/<a:p>([\s\S]*?)<\/a:p>/g)].map((m) => xmlText(m[1], "a:t").join("")).filter((t) => t.trim());
    const notesPath = `ppt/notesSlides/notesSlide${num(p)}.xml`;
    const notes = zip.file(notesPath) ? xmlText(await zip.file(notesPath)!.async("string"), "a:t").join(" ").replace(/\s+/g, " ").trim() : "";
    parts.push(`## Slide ${num(p)}\n${paras.join("\n")}${notes ? `\n\n_Catatan: ${notes}_` : ""}`);
  }
  return { text: parts.join("\n\n"), pages: slides.length };
}

/** EPUB: bab-bab sesuai urutan baca (spine), sebagai teks. */
export async function extractEpub(data: ArrayBuffer): Promise<Extracted> {
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(data);
  const container = await zip.file("META-INF/container.xml")?.async("string");
  const opfPath = container?.match(/full-path="([^"]+)"/)?.[1];
  if (!opfPath || !zip.file(opfPath)) throw new Error("EPUB tidak valid.");
  const opf = await zip.file(opfPath)!.async("string");
  const base = opfPath.includes("/") ? opfPath.slice(0, opfPath.lastIndexOf("/") + 1) : "";
  const items = new Map([...opf.matchAll(/<item\b[^>]*>/g)].map((m) => [m[0].match(/id="([^"]+)"/)?.[1] ?? "", m[0].match(/href="([^"]+)"/)?.[1] ?? ""]));
  const spine = [...opf.matchAll(/<itemref\b[^>]*idref="([^"]+)"/g)].map((m) => items.get(m[1])).filter((h): h is string => !!h);
  const parts: string[] = [];
  for (const href of spine) {
    const f = zip.file(base + decodeURIComponent(href));
    if (!f) continue;
    const doc = new DOMParser().parseFromString(await f.async("string"), "application/xhtml+xml");
    const body = doc.body ?? doc.documentElement;
    const blocks = Array.from(body.querySelectorAll("h1,h2,h3,h4,p,li,blockquote"))
      .map((el) => {
        const t = (el.textContent ?? "").replace(/\s+/g, " ").trim();
        return /^H[1-4]$/i.test(el.tagName) && t ? `## ${t}` : t;
      })
      .filter(Boolean);
    const text = blocks.length ? blocks.join("\n\n") : (body.textContent ?? "").replace(/\s+/g, " ").trim();
    if (text) parts.push(text);
  }
  return { text: parts.join("\n\n"), pages: parts.length };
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
