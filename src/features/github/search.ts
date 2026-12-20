import { gh, GhError, ghJson } from "./http";
import { decodeText } from "./repo";

// Mencari kode di HP (v1.8, docs/BLUEPRINT.md 15.S.4). Tarball repo diunduh sekali per commit
// (redirect ke codeload diikuti tanpa token), diekstrak dengan DecompressionStream, lalu file teks
// dicari langsung, termasuk branch mana pun dan perubahan di workspace. Pencarian kode GitHub hanya
// cadangan untuk repo besar: ia hanya mencari di branch utama, file <384 KB, dan bisa tertinggal.

const TARBALL_MAX = 25 * 1024 * 1024;
const FILE_MAX = 512 * 1024;

interface Snapshot {
  key: string;
  files: Map<string, string>;
}

let snapshot: Snapshot | null = null;

function str(bytes: Uint8Array, start: number, len: number): string {
  let end = start;
  while (end < start + len && bytes[end] !== 0) end++;
  return new TextDecoder().decode(bytes.subarray(start, end));
}

function octal(bytes: Uint8Array, start: number, len: number): number {
  const s = str(bytes, start, len).trim();
  return s ? parseInt(s, 8) : 0;
}

/** Pembaca tar (ustar + header pax untuk path panjang). Folder teratas (owner-repo-sha) dibuang. */
export function readTar(buf: Uint8Array): Map<string, Uint8Array> {
  const out = new Map<string, Uint8Array>();
  let off = 0;
  let paxPath: string | null = null;
  let longName: string | null = null;
  while (off + 512 <= buf.length) {
    const h = buf.subarray(off, off + 512);
    if (h.every((b) => b === 0)) break;
    const name = str(h, 0, 100);
    const size = octal(h, 124, 12);
    const type = String.fromCharCode(h[156] || 48);
    const prefix = str(h, 345, 155);
    const dataStart = off + 512;
    const data = buf.subarray(dataStart, dataStart + size);
    off = dataStart + Math.ceil(size / 512) * 512;
    if (type === "x") {
      // Rekaman pax: "<len> key=value\n".
      const text = new TextDecoder().decode(data);
      for (const line of text.split("\n")) {
        const m = /^\d+ path=(.*)$/.exec(line);
        if (m) paxPath = m[1];
      }
      continue;
    }
    if (type === "g") continue;
    if (type === "L") {
      longName = new TextDecoder().decode(data).replace(/\0+$/, "");
      continue;
    }
    const full = paxPath ?? longName ?? (prefix ? `${prefix}/${name}` : name);
    paxPath = null;
    longName = null;
    if (type !== "0" && type !== "\0" && type !== "7") continue;
    const rel = full.split("/").slice(1).join("/");
    if (rel) out.set(rel, data);
  }
  return out;
}

async function gunzip(data: ArrayBuffer): Promise<Uint8Array> {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** File teks repo di satu commit, dari tarball. null jika repo terlalu besar. */
export async function snapshotFiles(full: string, commit: string, signal?: AbortSignal): Promise<Map<string, string> | null> {
  const key = `${full}@${commit}`;
  if (snapshot?.key === key) return snapshot.files;
  let raw: ArrayBuffer;
  try {
    raw = (await gh<ArrayBuffer>(`/repos/${full}/tarball/${commit}`, { binary: true, maxBytes: TARBALL_MAX, signal })).data;
  } catch (e) {
    if (e instanceof GhError && e.status === 413) return null;
    throw e;
  }
  const files = new Map<string, string>();
  for (const [path, bytes] of readTar(await gunzip(raw))) {
    if (bytes.length > FILE_MAX) continue;
    const d = decodeText(bytes);
    if (d.kind === "text") files.set(path, d.text);
  }
  snapshot = { key, files };
  return files;
}

export interface SearchHit {
  path: string;
  line: number;
  text: string;
}

function globToRegex(glob: string): RegExp {
  const esc = glob.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*\*\/?/g, "§§").replace(/\*/g, "[^/]*").replace(/\?/g, "[^/]").replace(/§§/g, ".*");
  return new RegExp(`^${esc}$|/${esc}$`, "i");
}

/** Cari baris yang cocok. `files` sudah memuat perubahan workspace. */
export function searchFiles(files: Map<string, string>, query: string, opts: { regex?: boolean; caseSensitive?: boolean; path?: string; max?: number }): { hits: SearchHit[]; files: number; more: boolean } {
  let re: RegExp;
  try {
    re = new RegExp(opts.regex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), opts.caseSensitive ? "" : "i");
  } catch {
    throw new GhError(422, "invalid", "Pola regex tidak valid.");
  }
  const only = opts.path ? globToRegex(opts.path) : null;
  const max = opts.max ?? 60;
  const hits: SearchHit[] = [];
  const matched = new Set<string>();
  let more = false;
  for (const [path, text] of [...files.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (only && !only.test(path)) continue;
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      if (!re.test(lines[i])) continue;
      matched.add(path);
      if (hits.length >= max) {
        more = true;
        continue;
      }
      hits.push({ path, line: i + 1, text: lines[i].length > 220 ? `${lines[i].slice(0, 217)}…` : lines[i] });
    }
  }
  return { hits, files: matched.size, more };
}

/** Cadangan: pencarian kode GitHub (branch utama saja). */
export async function githubCodeSearch(full: string, query: string, signal?: AbortSignal): Promise<{ path: string }[]> {
  const q = encodeURIComponent(`${query} repo:${full}`);
  const r = await ghJson<{ items?: { path: string }[] }>(`/search/code?q=${q}&per_page=30`, { signal });
  return (r.items ?? []).map((i) => ({ path: i.path }));
}
