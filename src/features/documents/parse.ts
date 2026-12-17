import type { Nodes, PhrasingContent, RootContent } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { gfm } from "micromark-extension-gfm";

// Isi dokumen buatan Mei (Markdown) menjadi blok sederhana yang bisa ditulis ke DOCX atau PDF
// (docs/BLUEPRINT.md 15.J).

export interface Run {
  text: string;
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
}

export type Block =
  | { type: "heading"; depth: number; runs: Run[] }
  | { type: "paragraph"; runs: Run[] }
  | { type: "list"; ordered: boolean; items: { level: number; runs: Run[]; n: number }[] }
  | { type: "table"; rows: Run[][][] }
  | { type: "code"; text: string }
  | { type: "quote"; runs: Run[] }
  | { type: "rule" }
  | { type: "pagebreak" };

function runsOf(nodes: PhrasingContent[] | Nodes[], style: Omit<Run, "text"> = {}): Run[] {
  const out: Run[] = [];
  for (const n of nodes as Nodes[]) {
    switch (n.type) {
      case "text":
        out.push({ text: n.value, ...style });
        break;
      case "strong":
        out.push(...runsOf(n.children, { ...style, bold: true }));
        break;
      case "emphasis":
        out.push(...runsOf(n.children, { ...style, italic: true }));
        break;
      case "delete":
        out.push(...runsOf(n.children, style));
        break;
      case "inlineCode":
        out.push({ text: n.value, ...style, code: true });
        break;
      case "break":
        out.push({ text: "\n", ...style });
        break;
      case "link":
        out.push(...runsOf(n.children, style));
        break;
      default:
        if ("children" in n && Array.isArray(n.children)) out.push(...runsOf(n.children as Nodes[], style));
        else if ("value" in n && typeof n.value === "string") out.push({ text: n.value, ...style });
    }
  }
  // Gabungkan run bersebelahan dengan gaya sama.
  return out.reduce<Run[]>((acc, r) => {
    const last = acc[acc.length - 1];
    if (last && !!last.bold === !!r.bold && !!last.italic === !!r.italic && !!last.code === !!r.code) last.text += r.text;
    else acc.push({ ...r });
    return acc;
  }, []);
}

function listItems(list: Extract<RootContent, { type: "list" }>, level: number, out: { level: number; runs: Run[]; n: number }[]) {
  let n = list.start ?? 1;
  for (const item of list.children) {
    const runs: Run[] = [];
    for (const c of item.children) {
      if (c.type === "list") continue;
      if (runs.length) runs.push({ text: " " });
      runs.push(...runsOf("children" in c ? (c.children as Nodes[]) : [c]));
    }
    if (item.checked !== null && item.checked !== undefined) runs.unshift({ text: item.checked ? "☑ " : "☐ " });
    out.push({ level, runs, n: n++ });
    for (const c of item.children) if (c.type === "list") listItems(c, level + 1, out);
  }
}

export function parseDocument(markdown: string): Block[] {
  const tree = fromMarkdown(markdown, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] });
  const blocks: Block[] = [];
  for (const node of tree.children) {
    switch (node.type) {
      case "heading":
        blocks.push({ type: "heading", depth: node.depth, runs: runsOf(node.children) });
        break;
      case "paragraph": {
        const runs = runsOf(node.children);
        // Baris "\pagebreak" atau "<!-- pagebreak -->" sebagai pemisah halaman.
        if (runs.length === 1 && /^\\?(pagebreak|newpage)$/i.test(runs[0].text.trim())) blocks.push({ type: "pagebreak" });
        else blocks.push({ type: "paragraph", runs });
        break;
      }
      case "list": {
        const items: { level: number; runs: Run[]; n: number }[] = [];
        listItems(node, 0, items);
        blocks.push({ type: "list", ordered: !!node.ordered, items });
        break;
      }
      case "table":
        blocks.push({ type: "table", rows: node.children.map((row) => row.children.map((cell) => runsOf(cell.children))) });
        break;
      case "code":
        blocks.push({ type: "code", text: node.value });
        break;
      case "blockquote":
        blocks.push({ type: "quote", runs: runsOf(node.children.flatMap((c) => ("children" in c ? (c.children as Nodes[]) : []))) });
        break;
      case "thematicBreak":
        blocks.push({ type: "rule" });
        break;
      case "html":
        if (/pagebreak/i.test(node.value)) blocks.push({ type: "pagebreak" });
        break;
      default:
        break;
    }
  }
  return blocks;
}

export const plainText = (runs: Run[]) => runs.map((r) => r.text).join("");

export function wordCount(markdown: string): number {
  return markdown.replace(/[#*_`|>-]/g, " ").split(/\s+/).filter(Boolean).length;
}
