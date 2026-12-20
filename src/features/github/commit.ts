import type { GhWorkspace } from "../../core/db/types";
import { BRANCH_PREFIX } from "./config";
import { diffText } from "./diff";
import { gh, GhError, ghGraphql, ghJson } from "./http";
import { branchHead, decodeText, getTree, readBlob } from "./repo";
import { isWorkflowPath, saveWorkspace, WsError } from "./workspace";

// Commit, branch, dan PR (v1.8, docs/BLUEPRINT.md 15.S.6).
// Aturan keras di kode, tidak bergantung pada model:
// - Ref yang ditulis hanya refs/heads/mei/…; tidak pernah force; tidak ada endpoint hapus.
// - Induk commit = commit tempat Mei membaca (baseSha). Jika branch asal sudah maju di file yang sama,
//   PR akan menunjukkan konflik di GitHub, bukan menimpa perubahan orang lain.
// - Mode file diambil dari tree asal (100755 tetap 100755).

export interface Preflight {
  latestSha: string;
  /** File yang juga berubah di branch asal sejak dibaca. */
  conflicts: string[];
  /** Peringatan pola secret di baris yang ditambahkan. */
  secrets: string[];
  files: { path: string; status: "modified" | "added" | "deleted"; add: number; del: number }[];
}

const SECRET_PATTERNS: [RegExp, string][] = [
  [/\bgh[pousr]_[A-Za-z0-9]{30,}/, "token GitHub"],
  [/\bgithub_pat_[A-Za-z0-9_]{40,}/, "token GitHub"],
  [/\bsk-[A-Za-z0-9_-]{20,}/, "kunci API (sk-…)"],
  [/\bAKIA[0-9A-Z]{16}\b/, "kunci AWS"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "private key"],
  [/\bxox[baprs]-[A-Za-z0-9-]{10,}/, "token Slack"],
  [/\bAIza[0-9A-Za-z_-]{35}\b/, "kunci Google API"],
];

export function scanSecrets(path: string, added: string[]): string[] {
  const out: string[] = [];
  for (const line of added) {
    for (const [re, label] of SECRET_PATTERNS) {
      if (re.test(line)) {
        out.push(`${label} di ${path}`);
        break;
      }
    }
  }
  return [...new Set(out)];
}

async function baseTextOf(ws: GhWorkspace, path: string): Promise<string> {
  const t = await getTree(ws.repo, ws.baseSha);
  const e = t.entries.get(path);
  if (!e || e.type !== "blob") return "";
  const d = decodeText(await readBlob(ws.repo, e.sha, e.size));
  return d.kind === "text" ? d.text : "";
}

/** Cek sebelum commit: konflik dengan branch asal terbaru, pola secret, dan ringkasan file. */
export async function preflight(ws: GhWorkspace): Promise<Preflight> {
  const paths = Object.keys(ws.files);
  if (!paths.length) throw new WsError("There are no changes to commit.");
  for (const p of paths) if (isWorkflowPath(p)) throw new WsError("Changes in .github/workflows cannot be committed by Mei.");
  const latestSha = await branchHead(ws.repo, ws.base);
  const conflicts: string[] = [];
  if (latestSha !== ws.baseSha) {
    const latest = await getTree(ws.repo, latestSha);
    for (const [p, c] of Object.entries(ws.files)) {
      const now = latest.entries.get(p)?.sha ?? null;
      if (now !== c.baseSha) conflicts.push(p);
    }
  }
  const files: Preflight["files"] = [];
  const secrets: string[] = [];
  for (const [p, c] of Object.entries(ws.files).sort((a, b) => a[0].localeCompare(b[0]))) {
    if (c.base64 !== undefined) {
      files.push({ path: p, status: c.status, add: 0, del: 0 });
      continue;
    }
    const d = diffText(c.status === "added" ? "" : await baseTextOf(ws, p), c.status === "deleted" ? "" : (c.content ?? ""), 1000);
    files.push({ path: p, status: c.status, add: d.add, del: d.del });
    secrets.push(...scanSecrets(p, d.hunks.flatMap((h) => h.add)));
  }
  return { latestSha, conflicts, secrets: [...new Set(secrets)], files };
}

/** Nama branch yang aman: awalan mei/, lalu huruf kecil, angka, dan tanda hubung. */
export function branchName(raw: string): string {
  let s = raw.trim().toLowerCase();
  if (s.startsWith(BRANCH_PREFIX)) s = s.slice(BRANCH_PREFIX.length);
  s = s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    // Tanpa garis miring: nama dari pesan commit sering berisi path file.
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/(^[-/.]+|[-/.]+$)/g, "")
    .replace(/\.lock$/, "")
    .slice(0, 60);
  return `${BRANCH_PREFIX}${s || "perubahan"}`;
}

function assertMeiRef(branch: string) {
  if (!branch.startsWith(BRANCH_PREFIX) || branch.includes("..") || /[\s~^:?*[\\]/.test(branch)) throw new WsError(`Refusing to write branch "${branch}": Mei only writes branches that start with ${BRANCH_PREFIX}.`);
}

export interface CommitInput {
  message: string;
  /** Branch baru (commit pertama). Diabaikan jika workspace sudah punya branch PR. */
  branch?: string;
  prTitle?: string;
  prBody?: string;
}

export interface CommitResult {
  sha: string;
  branch: string;
  prNumber: number;
  prUrl: string;
  prTitle: string;
  created: boolean;
}

async function buildTree(ws: GhWorkspace, baseTree: string, signal?: AbortSignal): Promise<string> {
  const tree: Record<string, unknown>[] = [];
  for (const [path, c] of Object.entries(ws.files)) {
    if (c.status === "deleted") {
      tree.push({ path, mode: c.mode, type: "blob", sha: null });
    } else if (c.base64 !== undefined) {
      const b = await ghJson<{ sha: string }>(`/repos/${ws.repo}/git/blobs`, { method: "POST", body: { content: c.base64, encoding: "base64" }, signal });
      tree.push({ path, mode: c.mode, type: "blob", sha: b.sha });
    } else {
      tree.push({ path, mode: c.mode, type: "blob", content: c.content ?? "" });
    }
  }
  const r = await ghJson<{ sha: string }>(`/repos/${ws.repo}/git/trees`, { method: "POST", body: { base_tree: baseTree, tree }, signal });
  return r.sha;
}

async function refExists(repo: string, branch: string, signal?: AbortSignal): Promise<boolean> {
  try {
    await gh(`/repos/${repo}/git/ref/heads/${encodeURI(branch)}`, { signal });
    return true;
  } catch (e) {
    if (e instanceof GhError && e.code === "not_found") return false;
    throw e;
  }
}

async function createBranch(repo: string, wanted: string, sha: string, signal?: AbortSignal): Promise<string> {
  for (let i = 1; i <= 6; i++) {
    const name = i === 1 ? wanted : `${wanted}-${i}`;
    assertMeiRef(name);
    try {
      await gh(`/repos/${repo}/git/refs`, { method: "POST", body: { ref: `refs/heads/${name}`, sha }, signal });
      return name;
    } catch (e) {
      // 422 "Reference already exists": coba nama berikutnya. Pesan bisa berbeda, jadi dicek langsung.
      if (e instanceof GhError && e.status === 422 && (await refExists(repo, name, signal))) continue;
      throw e;
    }
  }
  throw new WsError("Could not find a free branch name. Choose another name.");
}

/**
 * Memajukan branch PR tanpa force (hanya fast-forward; GitHub menolak dengan 422 jika ada commit lain).
 * Jika lapisan HTTP menolak metode PATCH, dipakai mutasi GraphQL `updateRef` yang setara.
 */
async function advanceBranch(repo: string, branch: string, sha: string, signal?: AbortSignal) {
  assertMeiRef(branch);
  try {
    await gh(`/repos/${repo}/git/refs/heads/${encodeURI(branch)}`, { method: "PATCH", body: { sha, force: false }, signal });
  } catch (e) {
    if (!(e instanceof GhError && e.code === "network" && /method|protocol/i.test(e.cause ?? ""))) throw e;
    const ref = await ghJson<{ node_id: string }>(`/repos/${repo}/git/ref/heads/${encodeURI(branch)}`, { signal });
    await ghGraphql(`mutation($id: ID!, $oid: GitObjectID!) { updateRef(input: { refId: $id, oid: $oid, force: false }) { ref { name } } }`, { id: ref.node_id, oid: sha }, signal);
  }
}

/**
 * Membuat commit dari workspace. Commit pertama: branch baru mei/… + PR ke branch utama. Commit
 * berikutnya: ke branch PR yang sama. Workspace lalu berpindah ke commit baru dan dikosongkan.
 */
export async function commitWorkspace(ws: GhWorkspace, input: CommitInput, signal?: AbortSignal): Promise<CommitResult> {
  const message = input.message.trim();
  if (!message) throw new WsError("The commit message is empty.");
  const baseTree = (await getTree(ws.repo, ws.baseSha)).treeSha;
  const treeSha = await buildTree(ws, baseTree, signal);
  const commit = await ghJson<{ sha: string }>(`/repos/${ws.repo}/git/commits`, { method: "POST", body: { message, tree: treeSha, parents: [ws.baseSha] }, signal });
  let branch: string;
  let prNumber: number;
  let prUrl: string;
  let prTitle: string;
  let created = false;
  if (ws.branch && ws.prNumber) {
    branch = ws.branch;
    try {
      await advanceBranch(ws.repo, branch, commit.sha, signal);
    } catch (e) {
      if (e instanceof GhError && (e.code === "conflict" || e.code === "invalid")) {
        throw new WsError(`${branch} has new commits that are not in this workspace. Run gh_sync to read the latest version, then commit again.`);
      }
      throw e;
    }
    const pr = await ghJson<{ html_url: string; title: string }>(`/repos/${ws.repo}/pulls/${ws.prNumber}`, { signal });
    prNumber = ws.prNumber;
    prUrl = pr.html_url;
    prTitle = pr.title;
  } else {
    branch = await createBranch(ws.repo, branchName(input.branch || message), commit.sha, signal);
    prTitle = (input.prTitle || message.split("\n")[0]).trim().slice(0, 200);
    const pr = await ghJson<{ number: number; html_url: string }>(`/repos/${ws.repo}/pulls`, {
      method: "POST",
      body: { title: prTitle, head: branch, base: ws.base, body: input.prBody?.trim() || "Dibuat oleh Mei." },
      signal,
    });
    prNumber = pr.number;
    prUrl = pr.html_url;
    created = true;
  }
  ws.base = branch;
  ws.baseSha = commit.sha;
  ws.branch = branch;
  ws.prNumber = prNumber;
  ws.files = {};
  ws.discarded = null;
  ws.rev++;
  await saveWorkspace(ws);
  return { sha: commit.sha, branch, prNumber, prUrl, prTitle, created };
}

/**
 * Pindah ke versi terbaru branch asal. Perubahan di file yang tidak berubah di sana dipertahankan;
 * file yang juga berubah dikeluarkan dari workspace dan dikembalikan agar Mei menerapkannya ulang.
 */
export async function syncWorkspace(ws: GhWorkspace): Promise<{ from: string; to: string; kept: string[]; dropped: { path: string; content: string | null }[] }> {
  const latest = await branchHead(ws.repo, ws.base);
  const from = ws.baseSha;
  if (latest === from) return { from, to: latest, kept: Object.keys(ws.files), dropped: [] };
  const tree = await getTree(ws.repo, latest);
  const kept: string[] = [];
  const dropped: { path: string; content: string | null }[] = [];
  for (const [p, c] of Object.entries(ws.files)) {
    const now = tree.entries.get(p) ?? null;
    if ((now?.sha ?? null) === c.baseSha) {
      kept.push(p);
      if (now) c.mode = now.mode;
    } else {
      dropped.push({ path: p, content: c.content });
      delete ws.files[p];
    }
  }
  // File yang berubah di branch asal harus dibaca ulang sebelum diedit lagi.
  const old = await getTree(ws.repo, from);
  ws.read = ws.read.filter((p) => old.entries.get(p)?.sha === tree.entries.get(p)?.sha);
  ws.baseSha = latest;
  ws.rev++;
  await saveWorkspace(ws);
  return { from, to: latest, kept, dropped };
}
