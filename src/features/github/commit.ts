import type { GhWorkspace } from "../../core/db/types";
import { BRANCH_PREFIX } from "./config";
import { diffText, merge3 } from "./diff";
import { gh, GhError, ghGraphql, ghJson } from "./http";
import { branchHead, decodeText, entryAt, getTree, readBlob } from "./repo";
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
  [/\b[sr]k_live_[A-Za-z0-9]{20,}/, "kunci Stripe"],
  [/\bAKIA[0-9A-Z]{16}\b/, "kunci AWS"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "private key"],
  [/\bxox[baprs]-[A-Za-z0-9-]{10,}/, "token Slack"],
  [/\bAIza[0-9A-Za-z_-]{35}\b/, "kunci Google API"],
];

/** Nama file yang biasanya berisi secret (v1.10.1). Contoh seperti `.env.example` tidak dihitung. */
const SECRET_FILES: [RegExp, string][] = [
  [/(^|\/)\.env(\.(?!example$|sample$|template$|dist$)[\w.-]+)?$/i, "file .env"],
  [/(^|\/)id_(rsa|dsa|ecdsa|ed25519)$/i, "private key SSH"],
  [/\.(pem|key|p12|pfx)$/i, "file kunci"],
  [/\.(jks|keystore)$/i, "keystore Android/Java"],
  [/(^|\/)(credentials|service-account[\w-]*|google-services)\.json$/i, "file kredensial"],
  [/(^|\/)\.(npmrc|pypirc|netrc)$/i, "file konfigurasi berisi token"],
];

/** Peringatan dari nama file yang ditambah atau diubah. */
export function scanSecretFile(path: string): string | null {
  const hit = SECRET_FILES.find(([re]) => re.test(path));
  return hit ? `${hit[1]} (${path})` : null;
}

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
  const e = await entryAt(ws.repo, t, path);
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
      const now = (await entryAt(ws.repo, latest, p))?.sha ?? null;
      if (now !== c.baseSha) conflicts.push(p);
    }
  }
  const files: Preflight["files"] = [];
  const secrets: string[] = [];
  for (const [p, c] of Object.entries(ws.files).sort((a, b) => a[0].localeCompare(b[0]))) {
    const named = c.status === "deleted" ? null : scanSecretFile(p);
    if (named) secrets.push(named);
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

async function commitOf(repo: string, sha: string, signal?: AbortSignal) {
  return ghJson<{ sha: string; tree: { sha: string }; parents: { sha: string }[] }>(`/repos/${repo}/git/commits/${sha}`, { signal });
}

/** PR terbuka dari `branch`, jika ada (setelah POST /pulls yang gagal atau terputus). */
async function openPrFor(repo: string, branch: string, signal?: AbortSignal): Promise<{ number: number; html_url: string; title: string } | null> {
  const owner = repo.split("/")[0];
  const list = await ghJson<{ number: number; html_url: string; title: string }[]>(`/repos/${repo}/pulls?state=open&head=${encodeURIComponent(`${owner}:${branch}`)}&per_page=5`, { signal });
  return list[0] ?? null;
}

/**
 * Membuat commit dari workspace. Commit pertama: branch baru mei/… + PR ke branch utama. Commit
 * berikutnya: ke branch PR yang sama. Workspace lalu berpindah ke commit baru dan dikosongkan.
 *
 * v1.10.1: langkahnya bisa dilanjutkan. Jika branch sudah dibuat tetapi PR gagal dibuka, nama branch
 * disimpan di workspace (`branch` tanpa `prNumber`). Percobaan berikutnya memakai branch itu lagi
 * (commit sama: langsung buka PR; perubahan bertambah: commit di atasnya tanpa force) dan memakai PR
 * yang ternyata sudah terbuka, sehingga tidak ada branch `-2` yang tertinggal tanpa PR.
 */
export async function commitWorkspace(ws: GhWorkspace, input: CommitInput, signal?: AbortSignal): Promise<CommitResult> {
  const message = input.message.trim();
  if (!message) throw new WsError("The commit message is empty.");
  const baseTree = (await getTree(ws.repo, ws.baseSha)).treeSha;
  const treeSha = await buildTree(ws, baseTree, signal);
  const newCommit = (parent: string) => ghJson<{ sha: string }>(`/repos/${ws.repo}/git/commits`, { method: "POST", body: { message, tree: treeSha, parents: [parent] }, signal });
  let commitSha: string;
  let branch: string;
  let prNumber: number;
  let prUrl: string;
  let prTitle: string;
  let created = false;
  if (ws.branch && ws.prNumber) {
    branch = ws.branch;
    commitSha = (await newCommit(ws.baseSha)).sha;
    try {
      await advanceBranch(ws.repo, branch, commitSha, signal);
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
    // Sisa percobaan sebelumnya: branch milik Mei yang ujungnya commit Mei di atas commit asal.
    let leftover: { branch: string; head: string; tree: string } | null = null;
    if (ws.branch) {
      assertMeiRef(ws.branch);
      const head = await branchHead(ws.repo, ws.branch).catch((e) => {
        if (e instanceof GhError && e.code === "not_found") return null;
        throw e;
      });
      if (head) {
        const c = await commitOf(ws.repo, head, signal);
        if (c.parents.length === 1 && c.parents[0].sha === ws.baseSha) leftover = { branch: ws.branch, head, tree: c.tree.sha };
      }
    }
    if (leftover) {
      branch = leftover.branch;
      if (leftover.tree === treeSha) commitSha = leftover.head;
      else {
        commitSha = (await newCommit(leftover.head)).sha;
        await advanceBranch(ws.repo, branch, commitSha, signal);
      }
    } else {
      commitSha = (await newCommit(ws.baseSha)).sha;
      branch = await createBranch(ws.repo, branchName(input.branch || message), commitSha, signal);
    }
    // Branch sudah ada di GitHub: simpan dulu agar percobaan berikutnya tidak membuat branch baru.
    if (ws.branch !== branch) {
      ws.branch = branch;
      await saveWorkspace(ws);
    }
    prTitle = (input.prTitle || message.split("\n")[0]).trim().slice(0, 200);
    let pr: { number: number; html_url: string; title?: string } | null = null;
    try {
      pr = await ghJson<{ number: number; html_url: string }>(`/repos/${ws.repo}/pulls`, {
        method: "POST",
        body: { title: prTitle, head: branch, base: ws.base, body: input.prBody?.trim() || "Dibuat oleh Mei." },
        signal,
      });
      created = true;
    } catch (e) {
      // 422 "A pull request already exists": percobaan sebelumnya sudah membukanya.
      if (e instanceof GhError && e.code === "invalid") pr = await openPrFor(ws.repo, branch, signal);
      if (!pr) {
        throw new WsError(`Branch ${branch} was pushed, but the pull request could not be opened: ${(e as Error).message} Call gh_commit again to retry; it reuses this branch.`);
      }
    }
    prNumber = pr.number;
    prUrl = pr.html_url;
    if (!created && pr.title) prTitle = pr.title;
  }
  ws.base = branch;
  ws.baseSha = commitSha;
  ws.branch = branch;
  ws.prNumber = prNumber;
  ws.files = {};
  ws.discarded = null;
  ws.rev++;
  await saveWorkspace(ws);
  return { sha: commitSha, branch, prNumber, prUrl, prTitle, created };
}

export interface SyncResult {
  from: string;
  to: string;
  /** Tidak berubah di branch asal: perubahan tetap. */
  kept: string[];
  /** Berubah di branch asal di bagian lain: digabung otomatis (merge tiga arah per baris). */
  merged: string[];
  /** Bentrok: dikeluarkan dari workspace, dengan diff perubahan Mei agar bisa diterapkan ulang. */
  dropped: { path: string; content: string | null; diff: string }[];
}

/** Diff singkat perubahan Mei pada satu file, untuk model (maks. ±4.000 karakter). */
export function changeText(oldText: string, newText: string, max = 4000): string {
  const d = diffText(oldText, newText, 20);
  const body = d.hunks
    .map((h) => [`@@ line ${h.at}`, ...h.before.map((l) => `  ${l}`), ...h.del.map((l) => `- ${l}`), ...h.add.map((l) => `+ ${l}`), ...h.after.map((l) => `  ${l}`)].join("\n"))
    .join("\n");
  return body.length > max ? `${body.slice(0, max)}\n[... cut ...]` : body;
}

async function textOfBlob(repo: string, sha: string | null): Promise<string | null> {
  if (!sha) return null;
  const d = decodeText(await readBlob(repo, sha));
  return d.kind === "text" ? d.text : null;
}

/**
 * Pindah ke versi terbaru branch asal. Perubahan di file yang tidak berubah di sana dipertahankan.
 * File teks yang juga berubah digabung jika bagian yang diubah tidak sama (v1.10.1); yang bentrok
 * dikeluarkan dari workspace, dan diff perubahan Mei dikembalikan agar bisa diterapkan ulang.
 */
export async function syncWorkspace(ws: GhWorkspace): Promise<SyncResult> {
  const latest = await branchHead(ws.repo, ws.base);
  const from = ws.baseSha;
  if (latest === from) return { from, to: latest, kept: Object.keys(ws.files), merged: [], dropped: [] };
  const tree = await getTree(ws.repo, latest);
  const old = await getTree(ws.repo, from);
  const kept: string[] = [];
  const merged: string[] = [];
  const dropped: SyncResult["dropped"] = [];
  for (const [p, c] of Object.entries(ws.files)) {
    const now = await entryAt(ws.repo, tree, p);
    if ((now?.sha ?? null) === c.baseSha) {
      kept.push(p);
      if (now) c.mode = now.mode;
      continue;
    }
    const baseText = c.status === "added" ? "" : await textOfBlob(ws.repo, c.baseSha).catch(() => null);
    if (c.status === "modified" && c.content !== null && c.base64 === undefined && now?.type === "blob" && baseText !== null) {
      const theirs = await textOfBlob(ws.repo, now.sha).catch(() => null);
      const m = theirs !== null ? merge3(baseText, c.content, theirs) : null;
      if (m !== null) {
        merged.push(p);
        if (m === theirs) delete ws.files[p];
        else ws.files[p] = { ...c, content: m, baseSha: now.sha, mode: now.mode };
        continue;
      }
    }
    dropped.push({ path: p, content: c.content, diff: c.base64 !== undefined ? "(binary file)" : changeText(baseText ?? "", c.status === "deleted" ? "" : (c.content ?? "")) });
    delete ws.files[p];
  }
  // File yang berubah di branch asal harus dibaca ulang sebelum diedit lagi.
  const keepRead: string[] = [];
  for (const p of ws.read) if ((await entryAt(ws.repo, old, p))?.sha === (await entryAt(ws.repo, tree, p))?.sha) keepRead.push(p);
  ws.read = keepRead;
  ws.baseSha = latest;
  ws.rev++;
  await saveWorkspace(ws);
  return { from, to: latest, kept, merged, dropped };
}
