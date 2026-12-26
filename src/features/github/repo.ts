import { db } from "../../core/db/db";
import { gh, GhError, ghJson, ghPages } from "./http";

// Membaca repo (v1.8, docs/BLUEPRINT.md 15.S.4): daftar repo dari pemasangan GitHub App, ref, tree
// per commit, dan blob per SHA (isi tidak pernah berubah, jadi disimpan di HP).

export interface GhRepo {
  fullName: string;
  private: boolean;
  defaultBranch: string;
  language: string | null;
  description: string | null;
  canPush: boolean;
  /** Cara merge yang diizinkan repo, jika diketahui. */
  merge?: { squash: boolean; merge: boolean; rebase: boolean };
}

export interface TreeEntry {
  path: string;
  mode: string;
  type: "blob" | "tree" | "commit";
  sha: string;
  size?: number;
}

export interface Tree {
  commit: string;
  treeSha: string;
  entries: Map<string, TreeEntry>;
  truncated: boolean;
}

const REPOS_TTL = 5 * 60_000;
const BLOB_CACHE_BYTES = 50 * 1024 * 1024;
const MAX_BLOB = 100 * 1024 * 1024;
export const EDIT_MAX = 1024 * 1024;

let reposCache: { at: number; repos: GhRepo[] } | null = null;
const trees = new Map<string, Tree>();
const commitTrees = new Map<string, string>();

function toRepo(r: Record<string, unknown>): GhRepo {
  const p = (r.permissions ?? {}) as { push?: boolean };
  return {
    fullName: String(r.full_name),
    private: !!r.private,
    defaultBranch: String(r.default_branch ?? "main"),
    language: (r.language as string) ?? null,
    description: (r.description as string) ?? null,
    canPush: p.push !== false,
    ...(typeof r.allow_squash_merge === "boolean"
      ? { merge: { squash: !!r.allow_squash_merge, merge: !!r.allow_merge_commit, rebase: !!r.allow_rebase_merge } }
      : {}),
  };
}

/** Repo yang bisa dibuka Mei: semua repo di pemasangan GitHub App milik pengguna. */
export async function listRepos(force = false): Promise<GhRepo[]> {
  if (!force && reposCache && Date.now() - reposCache.at < REPOS_TTL) return reposCache.repos;
  const installs = await ghPages<{ id: number }>("/user/installations?per_page=100", (d) => ((d as { installations?: { id: number }[] }).installations ?? []), 50);
  const repos: GhRepo[] = [];
  for (const i of installs) {
    const list = await ghPages<Record<string, unknown>>(`/user/installations/${i.id}/repositories?per_page=100`, (d) => ((d as { repositories?: Record<string, unknown>[] }).repositories ?? []), 300);
    repos.push(...list.map(toRepo));
  }
  reposCache = { at: Date.now(), repos };
  return repos;
}

/** Uji otomatis: mengisi daftar repo tanpa endpoint pemasangan. */
export function setReposForTest(repos: GhRepo[]) {
  reposCache = { at: Date.now(), repos };
}

/** Cari repo dari nama lengkap atau nama pendek; null jika tidak diizinkan. */
export async function findRepo(name: string): Promise<GhRepo | null> {
  const n = name.trim().replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/, "").toLowerCase();
  const repos = await listRepos();
  return repos.find((r) => r.fullName.toLowerCase() === n) ?? repos.find((r) => r.fullName.split("/")[1].toLowerCase() === n) ?? null;
}

export async function repoDetail(full: string): Promise<GhRepo> {
  return toRepo(await ghJson<Record<string, unknown>>(`/repos/${full}`));
}

/** SHA commit di ujung branch. */
export async function branchHead(full: string, branch: string): Promise<string> {
  try {
    const r = await ghJson<{ object: { sha: string } }>(`/repos/${full}/git/ref/heads/${encodeURI(branch)}`);
    return r.object.sha;
  } catch (e) {
    if (e instanceof GhError && e.code === "not_found") throw new GhError(404, "not_found", `Branch "${branch}" tidak ada di ${full}.`);
    throw e;
  }
}

/** SHA commit dari branch, tag, atau SHA. */
export async function resolveRef(full: string, ref: string): Promise<string> {
  if (/^[0-9a-f]{40}$/i.test(ref)) return ref;
  try {
    return (await ghJson<{ sha: string }>(`/repos/${full}/commits/${encodeURIComponent(ref)}`)).sha;
  } catch (e) {
    if (e instanceof GhError && (e.code === "not_found" || e.code === "invalid")) throw new GhError(404, "not_found", `"${ref}" is not a branch, tag, or commit in ${full}.`);
    throw e;
  }
}

async function treeOfCommit(full: string, commit: string): Promise<string> {
  const known = commitTrees.get(commit);
  if (known) return known;
  const c = await ghJson<{ tree: { sha: string } }>(`/repos/${full}/git/commits/${commit}`);
  commitTrees.set(commit, c.tree.sha);
  return c.tree.sha;
}

const loadingTrees = new Map<string, Promise<Tree>>();

/** Semua path di satu commit. Jika daftar rekursif terpotong, folder dibaca satu per satu (maks. 20.000 entri). */
export function getTree(full: string, commit: string): Promise<Tree> {
  const key = `${full}@${commit}`;
  const hit = trees.get(key);
  if (hit) return Promise.resolve(hit);
  // Alat yang berjalan bersamaan (v1.10.1) memakai satu permintaan yang sama.
  let p = loadingTrees.get(key);
  if (!p) {
    p = loadTree(full, commit, key).finally(() => loadingTrees.delete(key));
    loadingTrees.set(key, p);
  }
  return p;
}

async function loadTree(full: string, commit: string, key: string): Promise<Tree> {
  const treeSha = await treeOfCommit(full, commit);
  const r = await ghJson<{ tree: TreeEntry[]; truncated: boolean }>(`/repos/${full}/git/trees/${treeSha}?recursive=1`);
  const entries = new Map<string, TreeEntry>();
  let truncated = r.truncated;
  if (!truncated) {
    for (const e of r.tree) entries.set(e.path, e);
  } else {
    const queue: { prefix: string; sha: string }[] = [{ prefix: "", sha: treeSha }];
    while (queue.length && entries.size < 20_000) {
      const { prefix, sha } = queue.shift()!;
      const t = await ghJson<{ tree: TreeEntry[] }>(`/repos/${full}/git/trees/${sha}`);
      for (const e of t.tree) {
        const path = prefix ? `${prefix}/${e.path}` : e.path;
        entries.set(path, { ...e, path });
        if (e.type === "tree") queue.push({ prefix: path, sha: e.sha });
      }
    }
    truncated = queue.length > 0;
  }
  const tree: Tree = { commit, treeSha, entries, truncated };
  trees.set(key, tree);
  // Simpan 4 tree terakhir saja.
  if (trees.size > 4) trees.delete(trees.keys().next().value!);
  return tree;
}

/**
 * Entri satu path di tree. Jika daftar file repo terpotong (repo sangat besar) dan path tidak ada di
 * daftar, folder di sepanjang path dibaca satu per satu (v1.10.1). Tanpa ini, file yang ada dianggap
 * tidak ada, dan `gh_write` bisa menimpanya tanpa dibaca dulu.
 */
export async function entryAt(full: string, tree: Tree, path: string): Promise<TreeEntry | null> {
  const hit = tree.entries.get(path);
  if (hit || !tree.truncated) return hit ?? null;
  let sha = tree.treeSha;
  const parts = path.split("/");
  let prefix = "";
  for (const [i, name] of parts.entries()) {
    const t = await ghJson<{ tree: TreeEntry[] }>(`/repos/${full}/git/trees/${sha}`);
    const e = t.tree.find((x) => x.path === name);
    if (!e) return null;
    prefix = prefix ? `${prefix}/${name}` : name;
    const entry = { ...e, path: prefix };
    tree.entries.set(prefix, entry);
    if (i === parts.length - 1) return entry;
    if (e.type !== "tree") return null;
    sha = e.sha;
  }
  return null;
}

/** Isi blob per SHA, dari cache HP atau GitHub. */
export async function readBlob(full: string, sha: string, size?: number): Promise<Uint8Array> {
  if (size !== undefined && size > MAX_BLOB) throw new GhError(413, "invalid", "File lebih dari 100 MB tidak bisa dibaca lewat API.");
  try {
    const hit = await db.ghBlobs.get(sha);
    if (hit) {
      void db.ghBlobs.update(sha, { usedAt: Date.now() }).catch(() => {});
      return new Uint8Array(hit.data);
    }
  } catch {
    // Cache tidak tersedia (misalnya di uji): baca langsung.
  }
  const r = await gh<ArrayBuffer>(`/repos/${full}/git/blobs/${sha}`, { accept: "application/vnd.github.raw+json", binary: true, maxBytes: MAX_BLOB });
  const bytes = new Uint8Array(r.data);
  void cacheBlob(sha, r.data);
  return bytes;
}

async function cacheBlob(sha: string, data: ArrayBuffer) {
  try {
    await db.ghBlobs.put({ sha, data, size: data.byteLength, usedAt: Date.now() });
    // Batas 50 MB: buang yang paling lama tidak dipakai.
    let total = 0;
    const all = await db.ghBlobs.orderBy("usedAt").reverse().toArray();
    const drop: string[] = [];
    for (const b of all) {
      total += b.size;
      if (total > BLOB_CACHE_BYTES) drop.push(b.sha);
    }
    if (drop.length) await db.ghBlobs.bulkDelete(drop);
  } catch {
    // Abaikan.
  }
}

export type TextKind = "text" | "binary" | "not-utf8" | "lfs";

/** Mengenali isi file: teks UTF-8, biner, bukan UTF-8, atau pointer Git LFS. */
export function decodeText(bytes: Uint8Array): { kind: TextKind; text: string } {
  const head = bytes.subarray(0, 8000);
  if (head.includes(0)) return { kind: "binary", text: "" };
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return { kind: "not-utf8", text: "" };
  }
  // BOM dipertahankan sebagai bagian isi agar tidak hilang saat disimpan ulang.
  if (text.startsWith("version https://git-lfs.github.com/spec/v1")) return { kind: "lfs", text };
  return { kind: "text", text };
}

export function clearRepoCaches() {
  reposCache = null;
  trees.clear();
  commitTrees.clear();
}
