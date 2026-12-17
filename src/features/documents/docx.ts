import JSZip from "jszip";
import type { Block, Run } from "./parse";

// Penulis DOCX (docs/BLUEPRINT.md 15.J). Dokumen dibuat dari template:
// - Edit dokumen yang dilampirkan: file asli menjadi template. Styles, numbering, tema, header,
//   footer, dan pengaturan halaman (sectPr) dipertahankan; yang ditulis ulang hanya isi body,
//   memakai gaya milik dokumen asli (Title, Heading 1–3, List, Table, Quote).
// - Dokumen baru: template bawaan Mei yang rapi.

const MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const W_NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Gaya yang tersedia di template, dicari dari nama internalnya (ID gaya bisa berbeda per bahasa Word). */
interface StyleMap {
  title?: string;
  h: (string | undefined)[];
  listBullet?: string;
  listNumber?: string;
  listParagraph?: string;
  quote?: string;
  tableStyle?: string;
  /** tblPr dari tabel pertama dokumen asli, agar tabel baru terlihat sama. */
  tblPr?: string;
  /** Format sel dan teks baris judul tabel pertama dokumen asli. */
  headerTcPr?: string;
  headerRPr?: string;
  builtin: boolean;
}

function styleIds(stylesXml: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of stylesXml.matchAll(/<w:style\b[^>]*w:styleId="([^"]+)"[^>]*>([\s\S]*?)<\/w:style>/g)) {
    const name = /<w:name w:val="([^"]+)"/.exec(m[2])?.[1];
    if (name) out[name.toLowerCase()] = m[1];
  }
  return out;
}

function firstTableFormat(documentXml: string): Pick<StyleMap, "tblPr" | "headerTcPr" | "headerRPr"> {
  const tbl = /<w:tbl>([\s\S]*?)<\/w:tbl>/.exec(documentXml)?.[1];
  if (!tbl) return {};
  const tblPr = /<w:tblPr>[\s\S]*?<\/w:tblPr>/.exec(tbl)?.[0];
  const firstRow = /<w:tr\b[\s\S]*?<\/w:tr>/.exec(tbl)?.[0] ?? "";
  const tcPr = /<w:tcPr>[\s\S]*?<\/w:tcPr>/.exec(firstRow)?.[0]?.replace(/<w:tcW\b[^>]*\/>/, "");
  const rPr = /<w:r>\s*(<w:rPr>[\s\S]*?<\/w:rPr>)/.exec(firstRow)?.[1];
  return { tblPr, headerTcPr: tcPr, headerRPr: rPr };
}

function runXml(r: Run, extraRPr = ""): string {
  const props = [r.bold ? "<w:b/><w:bCs/>" : "", r.italic ? "<w:i/><w:iCs/>" : "", r.code ? '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:sz w:val="20"/>' : ""].join("");
  const rPr = extraRPr || props ? `<w:rPr>${extraRPr.replace(/^<w:rPr>|<\/w:rPr>$/g, "")}${props}</w:rPr>` : "";
  return r.text
    .split("\n")
    .map((part, i) => `<w:r>${rPr}${i ? "<w:br/>" : ""}<w:t xml:space="preserve">${esc(part)}</w:t></w:r>`)
    .join("");
}

const runsXml = (runs: Run[], extraRPr = "") => runs.map((r) => runXml(r, extraRPr)).join("");

function para(runs: Run[], style?: string, pPrExtra = ""): string {
  const pPr = style || pPrExtra ? `<w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ""}${pPrExtra}</w:pPr>` : "";
  return `<w:p>${pPr}${runsXml(runs)}</w:p>`;
}

function bodyXml(blocks: Block[], s: StyleMap): string {
  const out: string[] = [];
  const usesTitle = blocks.some((b) => b.type === "heading" && b.depth === 1);
  let titleUsed = false;
  for (const b of blocks) {
    switch (b.type) {
      case "heading": {
        // "# Judul" menjadi Title (sekali), "##" Heading 1, dan seterusnya. Tanpa "#", "##" tetap Heading 1.
        let style: string | undefined;
        if (b.depth === 1 && s.title && !titleUsed) {
          style = s.title;
          titleUsed = true;
        } else {
          const level = usesTitle ? Math.max(1, b.depth - 1) : b.depth === 1 ? 1 : b.depth - 1;
          style = s.h[Math.min(level, 3) - 1] ?? s.h[0];
        }
        out.push(para(b.runs, style));
        break;
      }
      case "paragraph":
        out.push(para(b.runs));
        break;
      case "quote":
        out.push(s.quote ? para(b.runs, s.quote) : para(b.runs, undefined, '<w:ind w:left="567"/><w:pBdr><w:left w:val="single" w:sz="12" w:space="8" w:color="BFBFBF"/></w:pBdr>'));
        break;
      case "list":
        for (const it of b.items) {
          const ind = `<w:ind w:left="${360 + it.level * 360}" w:hanging="360"/>`;
          const style = b.ordered ? s.listNumber : s.listBullet;
          if (style && it.level === 0) out.push(para(it.runs, style));
          else out.push(para([{ text: b.ordered ? `${it.n}.\t` : "•\t" }, ...it.runs], s.listParagraph, ind));
        }
        break;
      case "code":
        out.push(
          ...b.text.split("\n").map((line) => para([{ text: line || " ", code: true }], undefined, '<w:spacing w:after="0" w:line="260" w:lineRule="auto"/><w:shd w:val="clear" w:color="auto" w:fill="F3F4F6"/>')),
        );
        break;
      case "table": {
        const tblPr =
          s.tblPr ??
          (s.tableStyle
            ? `<w:tblPr><w:tblStyle w:val="${s.tableStyle}"/><w:tblW w:w="5000" w:type="pct"/></w:tblPr>`
            : '<w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders><w:top w:val="single" w:sz="4" w:color="D9D9D9"/><w:bottom w:val="single" w:sz="4" w:color="D9D9D9"/><w:insideH w:val="single" w:sz="4" w:color="D9D9D9"/></w:tblBorders><w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr>');
        const cols = Math.max(...b.rows.map((r) => r.length));
        const grid = `<w:tblGrid>${'<w:gridCol w:w="2000"/>'.repeat(cols)}</w:tblGrid>`;
        const rows = b.rows.map((row, ri) => {
          const header = ri === 0;
          const tcPr = header ? (s.headerTcPr ?? (s.builtin ? '<w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="2B579A"/></w:tcPr>' : "")) : "";
          const rPr = header ? (s.headerRPr ?? (s.builtin ? '<w:rPr><w:b/><w:color w:val="FFFFFF"/></w:rPr>' : "<w:rPr><w:b/></w:rPr>")) : "";
          const cells = Array.from({ length: cols }, (_, ci) => `<w:tc>${tcPr}<w:p><w:pPr><w:spacing w:after="0"/></w:pPr>${runsXml(row[ci] ?? [], rPr)}</w:p></w:tc>`);
          return `<w:tr>${header ? "<w:trPr><w:tblHeader/></w:trPr>" : ""}${cells.join("")}</w:tr>`;
        });
        out.push(`<w:tbl>${tblPr}${grid}${rows.join("")}</w:tbl>`, "<w:p/>");
        break;
      }
      case "rule":
        out.push('<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="D9D9D9"/></w:pBdr></w:pPr></w:p>');
        break;
      case "pagebreak":
        out.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
        break;
    }
  }
  return out.join("");
}

// ---- Template bawaan ----

const BUILTIN_STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles ${W_NS}>
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="id-ID"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="140" w:line="288" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="240"/></w:pPr><w:rPr><w:b/><w:color w:val="1F3864"/><w:sz w:val="48"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="320" w:after="120"/><w:pBdr><w:bottom w:val="single" w:sz="4" w:space="2" w:color="C7D2E5"/></w:pBdr><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:color w:val="2B579A"/><w:sz w:val="30"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="80"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:color w:val="2B579A"/><w:sz w:val="26"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="200" w:after="60"/><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/><w:color w:val="404040"/><w:sz w:val="23"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="60"/><w:ind w:left="720"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="567"/><w:pBdr><w:left w:val="single" w:sz="12" w:space="8" w:color="BFBFBF"/></w:pBdr></w:pPr><w:rPr><w:i/><w:color w:val="595959"/></w:rPr></w:style>
</w:styles>`;

async function builtinZip(): Promise<JSZip> {
  const zip = new JSZip();
  const add = (name: string, data: string) => zip.file(name, data, { createFolders: false });
  add(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`,
  );
  add(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
  );
  add(
    "word/_rels/document.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
  );
  add("word/styles.xml", BUILTIN_STYLES);
  add(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W_NS}><w:body><w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1418" w:right="1418" w:bottom="1418" w:left="1418" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  );
  return zip;
}

/** Membuat DOCX dari blok. `template`: DOCX asli yang gayanya dipertahankan. */
export async function writeDocx(blocks: Block[], template?: Blob): Promise<Blob> {
  const zip = template ? await JSZip.loadAsync(await template.arrayBuffer()) : await builtinZip();
  const docFile = zip.file("word/document.xml");
  if (!docFile) throw new Error("Dokumen dasar bukan DOCX yang valid.");
  const documentXml = await docFile.async("string");
  const stylesXml = (await zip.file("word/styles.xml")?.async("string")) ?? "";
  const ids = styleIds(stylesXml);
  const map: StyleMap = {
    title: ids["title"],
    h: [ids["heading 1"], ids["heading 2"], ids["heading 3"]],
    listBullet: ids["list bullet"],
    listNumber: ids["list number"],
    listParagraph: ids["list paragraph"],
    quote: ids["quote"],
    tableStyle: ids["table grid"],
    builtin: !template,
    ...(template ? firstTableFormat(documentXml) : {}),
  };
  const body = bodyXml(blocks, map);
  // Pengaturan halaman terakhir (ukuran, margin, header/footer) dipertahankan.
  const sectPr = /<w:sectPr\b[\s\S]*?<\/w:sectPr>(?![\s\S]*<w:sectPr\b)/.exec(documentXml)?.[0] ?? "";
  const next = documentXml.replace(/<w:body>[\s\S]*<\/w:body>/, `<w:body>${body}${sectPr}</w:body>`);
  zip.file("word/document.xml", next);
  return zip.generateAsync({ type: "blob", mimeType: MIME, compression: "DEFLATE" });
}

// ---- Ringkasan format dokumen asli, untuk model ----

const halfPt = (v?: string) => (v ? `${Number(v) / 2}pt` : undefined);

function describeStyle(stylesXml: string, name: string, label: string): string | null {
  const m = new RegExp(`<w:style\\b[^>]*>(?:(?!<\\/w:style>)[\\s\\S])*?<w:name w:val="${name}"\\/>((?:(?!<\\/w:style>)[\\s\\S])*)<\\/w:style>`, "i").exec(stylesXml);
  if (!m) return null;
  const s = m[0];
  const font = /<w:rFonts [^>]*w:ascii="([^"]+)"/.exec(s)?.[1];
  const size = halfPt(/<w:sz w:val="(\d+)"/.exec(s)?.[1]);
  const color = /<w:color w:val="([0-9A-Fa-f]{6})"/.exec(s)?.[1];
  const bold = /<w:b\/>|<w:b w:val="(1|true)"\/>/.test(s);
  const parts = [font, size, bold ? "bold" : null, color ? `#${color}` : null].filter(Boolean);
  return parts.length ? `${label}: ${parts.join(" ")}` : null;
}

/**
 * Ringkasan gaya DOCX (font, ukuran, warna judul, tabel) agar isi yang ditulis model mengikuti pola
 * dokumen asli. Kosong jika tidak bisa dibaca.
 */
export async function describeDocx(blob: Blob): Promise<string> {
  try {
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const styles = (await zip.file("word/styles.xml")?.async("string")) ?? "";
    const doc = (await zip.file("word/document.xml")?.async("string")) ?? "";
    const defaults = /<w:docDefaults>[\s\S]*?<\/w:docDefaults>/.exec(styles)?.[0] ?? "";
    const baseFont = /<w:rFonts [^>]*w:ascii="([^"]+)"/.exec(defaults)?.[1];
    const baseSize = halfPt(/<w:sz w:val="(\d+)"/.exec(defaults)?.[1]);
    const lines = [
      baseFont || baseSize ? `Body text: ${[baseFont, baseSize].filter(Boolean).join(" ")}` : null,
      describeStyle(styles, "Title", "Title"),
      describeStyle(styles, "heading 1", "Heading 1"),
      describeStyle(styles, "heading 2", "Heading 2"),
      describeStyle(styles, "heading 3", "Heading 3"),
      /<w:tbl>/.test(doc) ? "Has tables (new tables reuse the first table's look)" : null,
      /<w:headerReference/.test(doc) ? "Has a page header" : null,
      /<w:footerReference/.test(doc) ? "Has a page footer" : null,
    ].filter(Boolean);
    return lines.join("; ");
  } catch {
    return "";
  }
}

export { MIME as DOCX_MIME };
