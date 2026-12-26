import { db } from "../../core/db/db";
import type { GhChange, GhFileDiff, GhWorkspace } from "../../core/db/types";
import { diffText } from "./diff";
import { GhError } from "./http";
import { branchHead, decodeText, EDIT_MAX, entryAt, getTree, readBlob, type GhRepo, type TreeEntry } from "./repo";

// Workspace GitHub per chat (v1.8, docs/BLUEPRINT.md 15.S.5): perubahan tertunda yang belum di-commit,
// disimpan di HP (ikut cadangan). Semua file dibaca dari satu commit asal (`baseSha`); commit baru memakai
// commit itu sebagai induk, sehingga perubahan orang lain di branch asal tidak pernah tertimpa diam-diam.

const WS_MAX_BYTES = 5 * 1024 * 1024;
const memory = new Map<string, GhWorkspace>();

export class WsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WsError";
  }
}

export async function getWorkspace(conversationId: string): Promise<GhWorkspace | null> {
  try {
    return (await db.ghWorkspaces.get(conversationId)) ?? null;
  } catch {
    return memory.get(conversationId) ?? null;
  }
}

export async function saveWorkspace(ws: GhWorkspace) {
  ws.updatedAt = Date.now();
  try {
    await db.ghWorkspaces.put(ws);
  } catch {
    memory.set(ws.conversationId, structuredClone(ws));
  }
}

export async function deleteWorkspace(conversationId: string) {
  memory.delete(conversationId);
  await db.ghWorkspaces.delete(conversationId).catch(() => {});
}

const locks = new Map<string, Promise<unknown>>();

/**
 * Satu perubahan keadaan workspace dalam satu waktu per chat (v1.10.1). Alat baca GitHub bisa berjalan
 * bersamaan; tanpa kunci, dua `gh_read` yang menyimpan workspace bisa saling menimpa daftar `read`.
 */
export function withWorkspaceLock<T>(conversationId: string, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(conversationId) ?? Promise.resolve();
  const run = prev.then(fn, fn);
  const tail = run.catch(() => {});
  locks.set(conversationId, tail);
  void tail.then(() => {
    if (locks.get(conversationId) === tail) locks.delete(conversationId);
  });
  return run;
}

/** Menandai path sudah dibaca, pada versi workspace terbaru di database. */
export async function markRead(conversationId: string, path: string) {
  await withWorkspaceLock(conversationId, async () => {
    const ws = await getWorkspace(conversationId);
    if (!ws || ws.read.includes(path)) return;
    ws.read.push(path);
    await saveWorkspace(ws);
  });
}

export const pendingCount = (ws: GhWorkspace | null) => (ws ? Object.keys(ws.files).length : 0);

/**
 * Workspace chat ini untuk repo itu. Dibuat baru dari ujung branch utama jika belum ada. Pindah repo
 * hanya boleh jika tidak ada perubahan tertunda.
 */
export async function openWorkspace(conversationId: string, repo: GhRepo): Promise<GhWorkspace> {
  const ws = await getWorkspace(conversationId);
  if (ws && ws.repo.toLowerCase() === repo.fullName.toLowerCase()) return ws;
  if (ws && pendingCount(ws)) {
    throw new WsError(`This chat has ${pendingCount(ws)} uncommitted change(s) in ${ws.repo}. Commit or discard them (gh_commit, or ask the user to tap Buang) before working in ${repo.fullName}.`);
  }
  const baseSha = await branchHead(repo.fullName, repo.defaultBranch);
  const next: GhWorkspace = {
    conversationId,
    repo: repo.fullName,
    base: repo.defaultBranch,
    baseSha,
    defaultBranch: repo.defaultBranch,
    branch: null,
    prNumber: null,
    files: {},
    read: [],
    rev: 0,
    discarded: null,
    updatedAt: Date.now(),
  };
  await saveWorkspace(next);
  return next;
}

/** Path relatif repo yang aman. Menolak path absolut, `..`, `.git/`, dan `.github/workflows/`. */
export function cleanPath(raw: unknown): string {
  const p = String(raw ?? "").trim().replace(/\\/g, "/").replace(/^\.\/+/, "").replace(/\/+$/, "");
  if (!p) throw new WsError("Path is empty.");
  if (p.startsWith("/") || p.split("/").some((s) => s === ".." || s === "" || s === ".")) throw new WsError(`Invalid path "${p}": use a path relative to the repo root, without "..".`);
  if (p === ".git" || p.startsWith(".git/")) throw new WsError("The .git folder cannot be read or changed.");
  return p;
}

export function isWorkflowPath(p: string): boolean {
  return /^\.github\/workflows\//i.test(p);
}

const WORKFLOW_REFUSAL =
  "Files in .github/workflows cannot be changed by Mei. Workflows can read the repository's secrets, so the GitHub App deliberately has no Workflows permission. Tell the user to edit this file on github.com or another computer.";

export interface FileView {
  path: string;
  /** Teks file; null jika bukan teks atau dihapus. */
  text: string | null;
  kind: "text" | "binary" | "not-utf8" | "lfs" | "deleted" | "missing" | "submodule" | "symlink" | "dir";
  size: number;
  entry: TreeEntry | null;
  /** True jika versi workspace (sudah diubah Mei). */
  changed: boolean;
}

/** Isi file di workspace (perubahan Mei) atau di commit asal. */
export async function viewFile(ws: GhWorkspace, path: string): Promise<FileView> {
  const tree = await getTree(ws.repo, ws.baseSha);
  const entry = await entryAt(ws.repo, tree, path);
  const ch = ws.files[path];
  if (ch) {
    if (ch.status === "deleted") return { path, text: null, kind: "deleted", size: 0, entry, changed: true };
    if (ch.base64 !== undefined) return { path, text: null, kind: "binary", size: Math.floor((ch.base64.length * 3) / 4), entry, changed: true };
    return { path, text: ch.content ?? "", kind: "text", size: new TextEncoder().encode(ch.content ?? "").length, entry, changed: true };
  }
  if (!entry) {
    const isDir = [...tree.entries.keys()].some((k) => k.startsWith(`${path}/`));
    return { path, text: null, kind: isDir ? "dir" : "missing", size: 0, entry: null, changed: false };
  }
  if (entry.type === "tree") return { path, text: null, kind: "dir", size: 0, entry, changed: false };
  if (entry.type === "commit" || entry.mode === "160000") return { path, text: null, kind: "submodule", size: 0, entry, changed: false };
  if (entry.mode === "120000") return { path, text: null, kind: "symlink", size: entry.size ?? 0, entry, changed: false };
  const bytes = await readBlob(ws.repo, entry.sha, entry.size);
  const d = decodeText(bytes);
  return { path, text: d.kind === "text" || d.kind === "lfs" ? d.text : null, kind: d.kind, size: bytes.length, entry, changed: false };
}

async function baseText(ws: GhWorkspace, path: string): Promise<string | null> {
  const tree = await getTree(ws.repo, ws.baseSha);
  const e = await entryAt(ws.repo, tree, path);
  if (!e || e.type !== "blob") return null;
  const d = decodeText(await readBlob(ws.repo, e.sha, e.size));
  return d.kind === "text" ? d.text : null;
}

/** Ukuran workspace dalam byte (UTF-8 untuk teks, ukuran asli untuk base64). */
export function wsBytes(ws: GhWorkspace): number {
  const enc = new TextEncoder();
  let n = 0;
  for (const c of Object.values(ws.files)) n += (c.content ? enc.encode(c.content).length : 0) + (c.base64 ? Math.floor((c.base64.length * 3) / 4) : 0);
  return n;
}

async function put(ws: GhWorkspace, path: string, content: string | null, view: FileView) {
  const original = view.changed ? await baseText(ws, path) : view.text;
  const entry = view.entry;
  if (content === null) {
    if (!entry) delete ws.files[path];
    else ws.files[path] = { status: "deleted", content: null, baseSha: entry.sha, mode: entry.mode };
  } else if (entry && entry.type === "blob" && original === content) {
    // Kembali sama dengan aslinya: tidak ada perubahan lagi.
    delete ws.files[path];
  } else {
    const change: GhChange = entry ? { status: "modified", content, baseSha: entry.sha, mode: entry.mode } : { status: "added", content, baseSha: null, mode: "100644" };
    ws.files[path] = change;
  }
  if (wsBytes(ws) > WS_MAX_BYTES) throw new WsError("The workspace is over 5 MB. Commit the current changes first.");
  ws.rev++;
  ws.discarded = null;
  if (!ws.read.includes(path)) ws.read.push(path);
  await saveWorkspace(ws);
}

function assertEditable(view: FileView) {
  if (isWorkflowPath(view.path)) throw new WsError(WORKFLOW_REFUSAL);
  const why: Partial<Record<FileView["kind"], string>> = {
    binary: "it is a binary file",
    "not-utf8": "it is not UTF-8 text",
    lfs: "it is stored in Git LFS (only a pointer is in the repo)",
    submodule: "it is a submodule",
    symlink: "it is a symbolic link",
    dir: "it is a folder",
  };
  const w = why[view.kind];
  if (w) throw new WsError(`${view.path} cannot be edited: ${w}.`);
  if (view.size > EDIT_MAX) throw new WsError(`${view.path} is over 1 MB and can only be read.`);
}

/** Akhir baris file: CRLF jika ada, selain itu LF. */
const eolOf = (t: string) => (t.includes("\r\n") ? "\r\n" : "\n");
const toLf = (t: string) => t.replace(/\r\n/g, "\n");
const toEol = (t: string, eol: string) => (eol === "\n" ? t : t.replace(/\n/g, eol));

/**
 * Cari lalu ganti. Teks lama harus cocok tepat satu kali (atau semua jika `all`). Pencocokan memakai
 * LF; akhir baris file (LF/CRLF) dipertahankan.
 */
export async function editFile(ws: GhWorkspace, path: string, oldText: string, newText: string, all: boolean): Promise<{ count: number }> {
  if (!ws.read.includes(path) && !ws.files[path]) throw new WsError(`Read ${path} with gh_read before editing it.`);
  const view = await viewFile(ws, path);
  if (view.kind === "missing" || view.kind === "deleted") throw new WsError(`${path} does not exist. Use gh_write to create it.`);
  assertEditable(view);
  if (!oldText) throw new WsError("old_text is empty. To replace the whole file, use gh_write.");
  const text = view.text ?? "";
  const eol = eolOf(text);
  const lf = toLf(text);
  const find = toLf(oldText);
  const parts = lf.split(find);
  const count = parts.length - 1;
  if (count === 0) throw new WsError(`old_text was not found in ${path}. Read the file again (gh_read) and copy the exact lines, including spaces and indentation.`);
  if (count > 1 && !all) throw new WsError(`old_text appears ${count} times in ${path}. Add more surrounding lines so it matches exactly once, or set replace_all.`);
  const next = all ? parts.join(toLf(newText)) : lf.replace(find, () => toLf(newText));
  await put(ws, path, toEol(next, eol), view);
  return { count: all ? count : 1 };
}

/** Membuat file baru atau mengganti seluruh isi file. */
export async function writeFile(ws: GhWorkspace, path: string, content: string): Promise<{ created: boolean }> {
  if (isWorkflowPath(path)) throw new WsError(WORKFLOW_REFUSAL);
  const view = await viewFile(ws, path);
  const exists = view.kind !== "missing" && view.kind !== "deleted";
  if (exists) {
    assertEditable(view);
    if (!ws.read.includes(path) && !ws.files[path]) throw new WsError(`${path} already exists. Read it with gh_read first, then use gh_edit for small changes or gh_write to replace it.`);
  }
  const eol = exists && view.text ? eolOf(view.text) : "\n";
  await put(ws, path, toEol(toLf(content), eol), view);
  return { created: !exists };
}

export async function deleteFile(ws: GhWorkspace, path: string) {
  if (isWorkflowPath(path)) throw new WsError(WORKFLOW_REFUSAL);
  const view = await viewFile(ws, path);
  if (view.kind === "missing" || view.kind === "deleted") throw new WsError(`${path} does not exist.`);
  if (view.kind === "dir") throw new WsError(`${path} is a folder. Delete the files inside it one by one.`);
  if (view.kind === "submodule") throw new WsError(`${path} is a submodule and cannot be deleted by Mei.`);
  await put(ws, path, null, view);
}

/** Buang semua perubahan; bisa diurungkan sekali. */
export async function discard(ws: GhWorkspace) {
  if (!pendingCount(ws)) return;
  ws.discarded = { files: ws.files, rev: ws.rev };
  ws.files = {};
  ws.rev++;
  await saveWorkspace(ws);
}

export async function undoDiscard(ws: GhWorkspace) {
  if (!ws.discarded) return;
  ws.files = ws.discarded.files;
  ws.discarded = null;
  ws.rev++;
  await saveWorkspace(ws);
}

/** Diff semua perubahan terhadap commit asal. */
export async function workspaceDiff(ws: GhWorkspace): Promise<GhFileDiff[]> {
  const out: GhFileDiff[] = [];
  for (const [path, c] of Object.entries(ws.files).sort((a, b) => a[0].localeCompare(b[0]))) {
    if (c.base64 !== undefined) {
      out.push({ path, status: c.status, add: 0, del: 0, hunks: [] });
      continue;
    }
    const old = c.status === "added" ? "" : ((await baseText(ws, path).catch(() => null)) ?? "");
    const d = diffText(old, c.status === "deleted" ? "" : (c.content ?? ""));
    out.push({ path, status: c.status, add: d.add, del: d.del, hunks: d.hunks });
  }
  return out;
}

export function ghErrorText(e: unknown): string {
  if (e instanceof WsError || e instanceof GhError) return e.message;
  return String((e as Error)?.message ?? e);
}
