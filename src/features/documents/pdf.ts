import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { plainText, type Block, type Run } from "./parse";

// Penulis PDF (docs/BLUEPRINT.md 15.J): teks asli yang bisa dipilih dan dicari (bukan gambar),
// A4, heading, paragraf dengan tebal/miring, list, tabel, kode, dan nomor halaman.
// Font standar PDF (Helvetica) hanya mendukung huruf Latin; karakter lain diganti padanannya.

const PAGE_W = 210;
const PAGE_H = 297;
const M = 20;
const W = PAGE_W - 2 * M;
const ACCENT: [number, number, number] = [43, 87, 154];
const TEXT: [number, number, number] = [26, 26, 26];
const PT = 0.3528; // mm per pt

const REPLACE: [RegExp, string][] = [
  [/[\u2018\u2019]/g, "'"],
  [/[\u201C\u201D]/g, '"'],
  [/\u2192/g, "->"],
  [/\u2190/g, "<-"],
  [/[\u2713\u2714\u2611]/g, "[x]"],
  [/\u2610/g, "[ ]"],
  [/\u00A0/g, " "],
];
/** Hanya karakter WinAnsi yang aman untuk font standar. */
function clean(s: string): string {
  let t = s;
  for (const [re, to] of REPLACE) t = t.replace(re, to);
  return t.replace(/[^\t\n\u0020-\u007E\u00A0-\u00FF\u2013\u2014\u2022\u2026\u20AC]/g, "");
}

interface Ctx {
  doc: jsPDF;
  y: number;
}

function ensure(c: Ctx, h: number) {
  if (c.y + h > PAGE_H - M) {
    c.doc.addPage();
    c.y = M;
  }
}

function fontFor(r: Run): [string, string] {
  if (r.code) return ["courier", "normal"];
  return ["helvetica", r.bold && r.italic ? "bolditalic" : r.bold ? "bold" : r.italic ? "italic" : "normal"];
}

/** Paragraf dengan gaya campuran: kata-kata disusun per baris dengan lebar terukur. */
function richText(c: Ctx, runs: Run[], opts: { size: number; x?: number; width?: number; color?: [number, number, number]; lineGap?: number; boldAll?: boolean }) {
  const { doc } = c;
  const x0 = opts.x ?? M;
  const width = opts.width ?? W;
  const lh = opts.size * PT * (opts.lineGap ?? 1.45);
  doc.setFontSize(opts.size);
  doc.setTextColor(...(opts.color ?? TEXT));
  type Word = { text: string; run: Run; w: number; space: boolean; br: boolean };
  const words: Word[] = [];
  for (const r0 of runs) {
    const r = opts.boldAll ? { ...r0, bold: true } : r0;
    const [f, st] = fontFor(r);
    doc.setFont(f, st);
    const parts = clean(r.text).split(/(\s+)/);
    for (const p of parts) {
      if (!p) continue;
      if (/^\s+$/.test(p)) {
        if (p.includes("\n")) words.push({ text: "", run: r, w: 0, space: false, br: true });
        else if (words.length) words[words.length - 1].space = true;
        continue;
      }
      words.push({ text: p, run: r, w: doc.getTextWidth(p), space: false, br: false });
    }
  }
  const spaceW = (r: Run) => {
    const [f, st] = fontFor(r);
    doc.setFont(f, st);
    return doc.getTextWidth(" ");
  };
  let line: Word[] = [];
  let lineW = 0;
  const flush = () => {
    ensure(c, lh);
    let x = x0;
    for (const w of line) {
      const [f, st] = fontFor(w.run);
      doc.setFont(f, st);
      doc.text(w.text, x, c.y + opts.size * PT);
      x += w.w + (w.space ? spaceW(w.run) : 0);
    }
    c.y += lh;
    line = [];
    lineW = 0;
  };
  for (const w of words) {
    if (w.br) {
      flush();
      continue;
    }
    const prev = line[line.length - 1];
    const add = (prev?.space ? spaceW(prev.run) : 0) + w.w;
    if (line.length && lineW + add > width) flush();
    lineW += line.length ? add : w.w;
    line.push(w);
  }
  if (line.length) flush();
}

export function writePdf(blocks: Block[], title: string): Blob {
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
  doc.setProperties({ title: clean(title), creator: "Mei" });
  const c: Ctx = { doc, y: M };
  let titleUsed = false;
  const usesTitle = blocks.some((b) => b.type === "heading" && b.depth === 1);

  for (const b of blocks) {
    switch (b.type) {
      case "heading": {
        const isTitle = b.depth === 1 && !titleUsed;
        if (isTitle) titleUsed = true;
        const level = isTitle ? 0 : usesTitle ? b.depth - 1 : b.depth;
        const size = [22, 15, 12.5, 11.5][Math.min(level, 3)];
        c.y += level === 0 ? 0 : 4;
        ensure(c, size * PT * 3);
        richText(c, b.runs, { size, color: level <= 2 ? ACCENT : TEXT, boldAll: true, lineGap: 1.25 });
        if (level === 1) {
          doc.setDrawColor(199, 210, 229);
          doc.setLineWidth(0.3);
          doc.line(M, c.y + 0.5, PAGE_W - M, c.y + 0.5);
          c.y += 2;
        }
        c.y += level === 0 ? 5 : 1.5;
        break;
      }
      case "paragraph":
        richText(c, b.runs, { size: 11 });
        c.y += 2.5;
        break;
      case "quote":
        doc.setDrawColor(191, 191, 191);
        doc.setLineWidth(0.8);
        {
          const start = c.y;
          richText(c, b.runs.map((r) => ({ ...r, italic: true })), { size: 11, x: M + 5, width: W - 5, color: [89, 89, 89] });
          doc.line(M + 1, start, M + 1, c.y);
        }
        c.y += 2.5;
        break;
      case "list":
        for (const it of b.items) {
          const x = M + 2 + it.level * 6;
          const label = b.ordered ? `${it.n}.` : "\u2022";
          ensure(c, 11 * PT * 1.45);
          doc.setFont("helvetica", "normal");
          doc.setFontSize(11);
          doc.setTextColor(...TEXT);
          doc.text(label, x, c.y + 11 * PT);
          richText(c, it.runs, { size: 11, x: x + 6, width: W - (x + 6 - M) });
          c.y += 0.8;
        }
        c.y += 2;
        break;
      case "code": {
        doc.setFont("courier", "normal");
        doc.setFontSize(9.5);
        const lines = clean(b.text).split("\n").flatMap((l) => doc.splitTextToSize(l || " ", W - 6) as string[]);
        const lh = 9.5 * PT * 1.4;
        for (const l of lines) {
          ensure(c, lh);
          doc.setFillColor(243, 244, 246);
          doc.rect(M, c.y, W, lh, "F");
          doc.setTextColor(...TEXT);
          doc.text(l, M + 3, c.y + 9.5 * PT);
          c.y += lh;
        }
        c.y += 3;
        break;
      }
      case "table": {
        const [head, ...body] = b.rows.map((row) => row.map((cell) => clean(plainText(cell))));
        autoTable(doc, {
          head: head ? [head] : undefined,
          body,
          startY: c.y,
          margin: { left: M, right: M },
          styles: { font: "helvetica", fontSize: 9.5, cellPadding: 1.8, textColor: TEXT, lineColor: [229, 231, 235], lineWidth: 0.1 },
          headStyles: { fillColor: ACCENT, textColor: [255, 255, 255], fontStyle: "bold" },
          alternateRowStyles: { fillColor: [248, 249, 251] },
        });
        c.y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;
        break;
      }
      case "rule":
        ensure(c, 6);
        doc.setDrawColor(217, 217, 217);
        doc.setLineWidth(0.3);
        doc.line(M, c.y + 2, PAGE_W - M, c.y + 2);
        c.y += 6;
        break;
      case "pagebreak":
        doc.addPage();
        c.y = M;
        break;
    }
  }

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(140, 140, 140);
    doc.text(`${i} / ${pages}`, PAGE_W / 2, PAGE_H - 10, { align: "center" });
  }
  return doc.output("blob");
}
