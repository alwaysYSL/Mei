import type { WireTool } from "../../core/api/request-builder";
import type { Approval, DiffHunk, UndoOp } from "../../core/db/types";
import { base64ToBlob, blobToBase64, Phone, readPhoneFile } from "../../core/platform/phone";
import { httpDownload } from "./http";
import { fetchPage, isPublicHttpUrl } from "./page";
import { fmtBytes } from "../phone/format";
import { baseName, blockedReason, dirName, toAbs, toRel } from "../phone/paths";
import { copyToTrash } from "../phone/trash";
import { withApproval, type ExecResult, type PhoneState } from "./phone-tools";
import type { ToolContext, ToolOutcome } from "./registry";

// Menulis dan mengubah isi file (docs/BLUEPRINT.md 15.M). Di dalam Documents/Mei berjalan tanpa
// persetujuan; di tempat lain lewat kartu persetujuan. Tidak pernah menimpa tanpa cadangan: isi lama
// disalin ke Sampah Mei dulu, sehingga setiap penulisan bisa diurungkan.

export const WRITE_TOOLS = new Set(["write_file", "edit_file", "save_page"]);

const TEXT_EXT = /\.(txt|md|markdown|csv|tsv|json|html?|xml|ya?ml|ini|log|js|ts|css|py|sh|sql)$/i;
const DOC_EXT = /\.(docx|pdf|xlsx)$/i;
const MAX_EDIT_BYTES = 2 * 1024 * 1024;
const MEI_DIR = "Documents/Mei";

export function writeToolDefinitions(state: PhoneState): WireTool[] {
  if (state.files !== "on") return [];
  return [
    {
      type: "function",
      function: {
        name: "write_file",
        description: `Write a file on the phone. Text files (txt, md, csv, json, html, …) get the content as is; .docx and .pdf are built from Markdown content like a dokumen block; .xlsx from Markdown tables (one sheet per table, named by the ## heading above it) or CSV, with plain numbers like 1624000. Files in ${MEI_DIR} are written right away; anywhere else needs the user's approval.`,
        parameters: {
          type: "object",
          properties: {
            path: { type: "string", description: `File path, e.g. "${MEI_DIR}/Catatan Rapat.md".` },
            content: { type: "string" },
            mode: {
              type: "string",
              enum: ["create", "replace", "append"],
              description: "create (default): new file, a number is added if the name exists. replace: replace the whole file. append: add to the end (text files only).",
            },
          },
          required: ["path", "content"],
        },
      },
    },
    {
      type: "function",
      function: {
        name: "edit_file",
        description: "Change part of a text file: replace exact text with new text. The old text must match exactly once unless all=true.",
        parameters: {
          type: "object",
          properties: {
            path: { type: "string" },
            find: { type: "string", description: "Exact text to find, with enough context to be unique." },
            replace: { type: "string" },
            all: { type: "boolean", description: "Replace every match. Default false." },
          },
          required: ["path", "find", "replace"],
        },
      },
    },
    SAVE_PAGE_TOOL,
  ];
}

const SAVE_PAGE_TOOL: WireTool = {
  type: "function",
  function: {
    name: "save_page",
    description: `Save a web page (as a Markdown file with its main text) or a PDF link (downloaded as is) to the phone so it can be read later. Default folder ${MEI_DIR}/Web (no approval needed); other folders need approval.`,
    parameters: {
      type: "object",
      properties: {
        url: { type: "string", description: "Full http(s) URL." },
        name: { type: "string", description: "File name without folder. Optional; default from the page title." },
        folder: { type: "string", description: `Optional; default ${MEI_DIR}/Web.` },
      },
      required: ["url"],
    },
  },
};

export const WRITE_GUIDE = `- Writing files: save notes, reports, and lists with write_file.
  Prefer ${MEI_DIR} (no approval needed); write elsewhere only when the
  user names the place. For .docx/.pdf give Markdown content; for .xlsx give Markdown tables. To change
  part of an existing text file use edit_file instead of rewriting it.
  For an expense log append rows to ${MEI_DIR}/Pengeluaran.csv with the
  header tanggal,toko,kategori,jumlah,catatan (jumlah as a plain number).
  Use save_page when the user wants to keep an article or a PDF.`;

class WriteError extends Error {}

function inMeiFolder(abs: string): boolean {
  const rel = toRel(abs);
  return rel === MEI_DIR || rel.startsWith(`${MEI_DIR}/`);
}

async function exists(abs: string) {
  const r = await Phone.stat({ path: abs });
  return r.exists && r.file ? r.file : null;
}

async function uniquePath(abs: string): Promise<string> {
  if (!(await exists(abs))) return abs;
  const dir = dirName(abs);
  const name = baseName(abs);
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  for (let i = 2; i < 100; i++) {
    const p = `${dir}/${stem} (${i})${ext}`;
    if (!(await exists(p))) return p;
  }
  throw new WriteError("Too many files with that name.");
}

async function blobFor(name: string, content: string): Promise<Blob> {
  if (/\.xlsx$/i.test(name)) {
    const { writeXlsx } = await import("../documents/xlsx");
    return writeXlsx(content);
  }
  if (DOC_EXT.test(name)) {
    const { buildDocument } = await import("../documents/build");
    return (await buildDocument({ name, content })).blob;
  }
  return new Blob([content], { type: "text/plain;charset=utf-8" });
}

const lines = (s: string) => s.replace(/\r\n/g, "\n").split("\n");

/** Potongan perubahan untuk kartu: tiap lokasi yang diganti dengan satu baris di sekitarnya. */
function diffFor(old: string, find: string, replace: string, all: boolean): DiffHunk[] {
  const hunks: DiffHunk[] = [];
  let from = 0;
  while (hunks.length < 5) {
    const i = old.indexOf(find, from);
    if (i < 0) break;
    // Baris utuh yang memuat teks yang diganti.
    const ls = old.lastIndexOf("\n", i - 1) + 1;
    let le = old.indexOf("\n", i + find.length);
    if (le < 0) le = old.length;
    const seg = old.slice(ls, le);
    const next = `${seg.slice(0, i - ls)}${replace}${seg.slice(i - ls + find.length)}`;
    const prevLine = ls > 0 ? old.slice(old.lastIndexOf("\n", ls - 2) + 1, ls - 1) : null;
    const nextEnd = le < old.length ? old.indexOf("\n", le + 1) : -1;
    const nextLine = le < old.length ? old.slice(le + 1, nextEnd < 0 ? old.length : nextEnd) : null;
    hunks.push({
      before: prevLine !== null ? [prevLine] : [],
      del: lines(seg),
      add: lines(next),
      after: nextLine !== null ? [nextLine] : [],
    });
    from = i + find.length;
    if (!all) break;
  }
  return hunks;
}

/** Diff ringkas untuk ganti seluruh isi atau menambah di akhir. */
function previewHunk(oldText: string | null, newText: string, append: boolean): DiffHunk[] {
  const cut = (l: string[]) => (l.length > 6 ? [...l.slice(0, 6), `… +${l.length - 6} baris`] : l);
  if (append) return [{ before: oldText ? lines(oldText).filter(Boolean).slice(-1) : [], del: [], add: cut(lines(newText)), after: [] }];
  return [{ before: [], del: oldText ? cut(lines(oldText)) : [], add: cut(lines(newText)), after: [] }];
}

async function writeBlob(abs: string, blob: Blob) {
  await Phone.writeFile({ path: abs, data: await blobToBase64(blob) });
}

export async function runWriteTool(name: string, a: Record<string, unknown>, ctx: ToolContext): Promise<ToolOutcome> {
  try {
    if (name === "save_page") return await savePage(a, ctx);
    const raw = String(a.path ?? "").trim();
    if (!raw) throw new WriteError("Path is empty.");
    const abs0 = toAbs(raw);
    const why = blockedReason(abs0, ctx.settings.excludedFolders);
    if (why) throw new WriteError(`Not allowed: ${toRel(abs0)} (${why}).`);
    const mei = inMeiFolder(abs0);
    const fileName = baseName(abs0);

    if (name === "write_file") {
      const content = String(a.content ?? "");
      const mode = a.mode === "replace" || a.mode === "append" ? a.mode : "create";
      if (!TEXT_EXT.test(fileName) && !DOC_EXT.test(fileName)) throw new WriteError("Only text files (txt, md, csv, json, html, …), .docx, .pdf, and .xlsx can be written.");
      if (mode === "append" && DOC_EXT.test(fileName)) throw new WriteError("Append works only for text files.");
      const old = await exists(abs0);
      if (old?.dir) throw new WriteError(`${toRel(abs0)} is a folder.`);
      const target = mode === "create" ? await uniquePath(abs0) : abs0;
      const oldText = old && mode !== "create" && TEXT_EXT.test(fileName) && old.size <= MAX_EDIT_BYTES ? await (await readPhoneFile(abs0, fileName)).text() : null;
      const finalText = mode === "append" && oldText !== null ? `${oldText}${oldText && !oldText.endsWith("\n") ? "\n" : ""}${content}` : content;
      const replacing = !!old && mode !== "create";
      const blob = await blobFor(baseName(target), finalText);
      const title = replacing ? (mode === "append" ? "Tambah ke file" : "Ganti isi file") : "Buat file";
      return await withApproval(
        ctx,
        {
          kind: "files",
          op: "write",
          title,
          subtitle: `${toRel(target)} · ${fmtBytes(blob.size)}`,
          items: [{ id: "0", label: baseName(target), from: `${toRel(dirName(target))}/`, checked: true }],
          diff: TEXT_EXT.test(fileName) ? previewHunk(replacing ? oldText : null, mode === "append" ? content : finalText, mode === "append" && replacing) : undefined,
        },
        async (): Promise<ExecResult> => {
          const undo: UndoOp[] = [];
          if (replacing && old) undo.push({ op: "restore", trashId: (await copyToTrash(abs0, old.size)).id });
          await writeBlob(target, blob);
          undo.push({ op: "remove", path: target });
          return {
            result: mei ? "Tersimpan di folder Mei" : replacing ? "File diperbarui" : "File dibuat",
            detail: toRel(target),
            failed: [],
            undo,
            details: [`${title}: ${toRel(target)}`],
            text: `Done: ${replacing ? (mode === "append" ? "appended to" : "replaced") : "created"} ${toRel(target)} (${fmtBytes(blob.size)}).${target !== abs0 ? ` The name was taken, so it was saved as ${baseName(target)}.` : ""}`,
            file: { path: target, name: baseName(target), size: blob.size, inMeiFolder: mei },
          };
        },
        { auto: mei },
      );
    }

    if (name === "edit_file") {
      const find = String(a.find ?? "");
      const replace = String(a.replace ?? "");
      const all = a.all === true;
      if (!find) throw new WriteError("find is empty.");
      if (!TEXT_EXT.test(fileName)) throw new WriteError("edit_file works only for text files. For .docx, write a new version with write_file.");
      const old = await exists(abs0);
      if (!old || old.dir) throw new WriteError(`${toRel(abs0)} not found.`);
      if (old.size > MAX_EDIT_BYTES) throw new WriteError("The file is too big to edit (over 2 MB).");
      const text = await (await readPhoneFile(abs0, fileName)).text();
      const count = text.split(find).length - 1;
      if (count === 0) throw new WriteError("The text to find was not found. Read the file first and copy the exact text.");
      if (count > 1 && !all) throw new WriteError(`The text appears ${count} times. Give more surrounding text to make it unique, or set all=true.`);
      const next = all ? text.split(find).join(replace) : text.replace(find, () => replace);
      const n = all ? count : 1;
      const approval: Omit<Approval, "status"> = {
        kind: "files",
        op: "edit",
        title: "Ubah isi file",
        subtitle: `${toRel(abs0)} · ${n} perubahan`,
        items: [{ id: "0", label: fileName, from: `${toRel(dirName(abs0))}/`, checked: true }],
        diff: diffFor(text, find, replace, all),
      };
      return await withApproval(
        ctx,
        approval,
        async (): Promise<ExecResult> => {
          const backup = await copyToTrash(abs0, old.size);
          const blob = new Blob([next], { type: "text/plain;charset=utf-8" });
          await writeBlob(abs0, blob);
          return {
            result: "Isi file diubah",
            detail: `${toRel(abs0)} · ${n} perubahan`,
            failed: [],
            undo: [{ op: "restore", trashId: backup.id }, { op: "remove", path: abs0 }],
            details: [`${toRel(abs0)}: ${n} perubahan`],
            text: `Done: made ${n} change(s) in ${toRel(abs0)}.`,
            file: { path: abs0, name: fileName, size: blob.size, inMeiFolder: mei },
          };
        },
        { auto: mei },
      );
    }
    return { content: `Error: unknown tool ${name}.`, step: { status: "error", summary: "Alat tidak dikenal", error: name } };
  } catch (e) {
    if ((e as Error)?.name === "AbortError") throw e;
    const msg = String((e as Error)?.message ?? e);
    return { content: `Error: ${msg}`, step: { status: "error", summary: "Gagal", error: msg } };
  }
}

const safeName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);

/** Simpan halaman web atau PDF (docs/BLUEPRINT.md 15.N; mockup v1.5 nomor 9). */
async function savePage(a: Record<string, unknown>, ctx: ToolContext): Promise<ToolOutcome> {
  const url = String(a.url ?? "").trim();
  if (!isPublicHttpUrl(url)) throw new WriteError("This address cannot be saved.");
  const folder = toAbs(typeof a.folder === "string" && a.folder.trim() ? a.folder : `${MEI_DIR}/Web`);
  const why = blockedReason(folder, ctx.settings.excludedFolders);
  if (why) throw new WriteError(`Not allowed: ${toRel(folder)} (${why}).`);
  const mei = inMeiFolder(folder);
  const host = new URL(url).hostname.replace(/^www\./, "");
  let blob: Blob;
  let fileName: string;
  let title = host;
  let detail: string;
  let pdf = /\.pdf(?:$|[?#])/i.test(url);
  let page: Awaited<ReturnType<typeof fetchPage>> | null = null;
  if (!pdf) {
    try {
      page = await fetchPage(url, ctx.signal, 400_000);
    } catch (e) {
      if (!/Bukan halaman teks/.test(String((e as Error)?.message))) throw e;
      pdf = true;
    }
  }
  if (pdf || !page) {
    const d = await httpDownload(url, ctx.signal);
    if (!/pdf/i.test(d.contentType) && !/\.pdf(?:$|[?#])/i.test(url)) throw new WriteError(`Not a web page or PDF (${d.contentType || "unknown type"}).`);
    blob = base64ToBlob(d.data, "application/pdf");
    const fromUrl = decodeURIComponent(new URL(url).pathname.split("/").pop() || "dokumen.pdf");
    fileName = safeName(String(a.name ?? "") || fromUrl);
    if (!/\.pdf$/i.test(fileName)) fileName += ".pdf";
    title = fileName;
    detail = `${host} · ${fmtBytes(blob.size)}`;
  } else {
    title = page.title || host;
    const today = new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
    const md = `# ${title}\n\nSumber: ${url}\nDisimpan: ${today}\n\n---\n\n${page.text}\n`;
    blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    fileName = safeName(String(a.name ?? "") || title || host);
    if (!/\.(md|txt)$/i.test(fileName)) fileName += ".md";
    detail = `${host} · ${page.words.toLocaleString("id-ID")} kata`;
  }
  const target = await uniquePath(`${folder}/${fileName}`);
  return withApproval(
    ctx,
    {
      kind: "files",
      op: "write",
      title: "Simpan dari web",
      subtitle: `${toRel(target)} · ${fmtBytes(blob.size)}`,
      items: [{ id: "0", label: baseName(target), from: host, checked: true }],
    },
    async (): Promise<ExecResult> => {
      await writeBlob(target, blob);
      return {
        result: mei ? "Tersimpan di folder Mei" : "Tersimpan",
        detail,
        failed: [],
        undo: [{ op: "remove", path: target }],
        details: [`${url} → ${toRel(target)}`],
        text: `Done: saved ${url} as ${toRel(target)} (${fmtBytes(blob.size)}). It can be read later with read_file.`,
        file: { path: target, name: baseName(target), size: blob.size, inMeiFolder: mei, sourceUrl: url, sourceTitle: detail },
      };
    },
    { auto: mei },
  );
}
