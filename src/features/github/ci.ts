import { gh, GhError, ghJson } from "./http";

// CI (v1.8, docs/BLUEPRINT.md 15.S.7): check run dan status commit, anotasi, dan potongan log job.
// Log job adalah redirect ke URL sementara (1 menit); klien mengikutinya tanpa Authorization.

export interface CheckInfo {
  id: number;
  name: string;
  /** Pemicu workflow (push, pull_request, …), jika dari GitHub Actions. */
  event?: string;
  suiteId?: number;
  status: "queued" | "in_progress" | "completed" | string;
  conclusion: string | null;
  url: string | null;
  startedAt: number | null;
  completedAt: number | null;
  /** True jika dari GitHub Actions (log bisa dibaca). */
  actions: boolean;
}

export type CiState = "pending" | "success" | "failure" | "none";

export interface CiSummary {
  state: CiState;
  checks: CheckInfo[];
}

const OK = new Set(["success", "neutral", "skipped"]);
const LOG_MAX = 5 * 1024 * 1024;

export async function ciStatus(repo: string, sha: string, signal?: AbortSignal): Promise<CiSummary> {
  const runs = await ghJson<{ check_runs: Record<string, unknown>[] }>(`/repos/${repo}/commits/${sha}/check-runs?per_page=100`, { etag: true, signal });
  const all: CheckInfo[] = (runs.check_runs ?? []).map((r) => ({
    id: Number(r.id),
    name: String(r.name),
    suiteId: Number((r.check_suite as { id?: number } | undefined)?.id ?? 0),
    status: String(r.status),
    conclusion: (r.conclusion as string) ?? null,
    url: (r.html_url as string) ?? (r.details_url as string) ?? null,
    startedAt: r.started_at ? Date.parse(String(r.started_at)) : null,
    completedAt: r.completed_at ? Date.parse(String(r.completed_at)) : null,
    actions: (r.app as { slug?: string } | undefined)?.slug === "github-actions",
  }));
  // Jalankan ulang membuat check run baru di suite yang sama: hanya yang terbaru yang dihitung.
  const latest = new Map<string, CheckInfo>();
  for (const c of all) {
    const k = `${c.suiteId}:${c.name}`;
    const prev = latest.get(k);
    if (!prev || c.id > prev.id) latest.set(k, c);
  }
  const checks = [...latest.values()].sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id);
  // Workflow yang jalan untuk push dan pull_request sekaligus menghasilkan dua check bernama sama:
  // tandai pemicunya agar tidak tampak dobel.
  const names = new Map<string, number>();
  for (const c of checks) names.set(c.name, (names.get(c.name) ?? 0) + 1);
  if ([...names.values()].some((n) => n > 1)) {
    const wr = await ghJson<{ workflow_runs?: { check_suite_id: number; event: string }[] }>(`/repos/${repo}/actions/runs?head_sha=${sha}&per_page=50`, { etag: true, signal }).catch(() => ({ workflow_runs: [] }));
    const events = new Map((wr.workflow_runs ?? []).map((w) => [w.check_suite_id, w.event]));
    for (const c of checks) if ((names.get(c.name) ?? 0) > 1) c.event = events.get(c.suiteId ?? 0);
  }
  // Status lama (commit statuses) dari layanan CI lain.
  const st = await ghJson<{ statuses?: Record<string, unknown>[] }>(`/repos/${repo}/commits/${sha}/status`, { etag: true, signal }).catch(() => ({ statuses: [] }));
  for (const s of st.statuses ?? []) {
    const state = String(s.state);
    checks.push({
      id: Number(s.id),
      name: String(s.context),
      status: state === "pending" ? "in_progress" : "completed",
      conclusion: state === "pending" ? null : state === "error" ? "failure" : state,
      url: (s.target_url as string) ?? null,
      startedAt: s.created_at ? Date.parse(String(s.created_at)) : null,
      completedAt: state === "pending" ? null : s.updated_at ? Date.parse(String(s.updated_at)) : null,
      actions: false,
    });
  }
  let state: CiState = "none";
  if (checks.length) {
    if (checks.some((c) => c.status !== "completed")) state = "pending";
    else state = checks.every((c) => OK.has(c.conclusion ?? "")) ? "success" : "failure";
  }
  return { state, checks };
}

export interface Annotation {
  path: string;
  line: number;
  level: string;
  message: string;
  title: string | null;
}

export async function annotations(repo: string, checkRunId: number, signal?: AbortSignal): Promise<Annotation[]> {
  const list = await ghJson<Record<string, unknown>[]>(`/repos/${repo}/check-runs/${checkRunId}/annotations?per_page=50`, { signal });
  return (list ?? []).map((a) => ({
    path: String(a.path ?? ""),
    line: Number(a.start_line ?? 0),
    level: String(a.annotation_level ?? ""),
    message: String(a.message ?? "").slice(0, 600),
    title: (a.title as string) ?? null,
  }));
}

/** Potongan log job di sekitar error: ±200 baris, tanpa cap waktu. */
export async function jobLogExcerpt(repo: string, jobId: number, signal?: AbortSignal): Promise<string> {
  let buf: ArrayBuffer;
  try {
    buf = (await gh<ArrayBuffer>(`/repos/${repo}/actions/jobs/${jobId}/logs`, { binary: true, maxBytes: LOG_MAX, signal })).data;
  } catch (e) {
    if (e instanceof GhError && e.code === "not_found") return "The log is not available (it may have expired, or the job did not start).";
    throw e;
  }
  const lines = new TextDecoder().decode(buf).split(/\r?\n/).map((l) => l.replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z\s?/, ""));
  return excerpt(lines);
}

/** Penanda error yang kuat: pesan error dari compiler, test runner, atau npm (bukan kata "error" biasa). */
const STRONG_ERROR = /(^|\s)(error|ERROR)(\s*TS\d+)?:|(^|\s)Error:|npm ERR!|\bFAIL\b|✗|×|Traceback \(most recent call last\)|BUILD FAILED|FAILURE:|\bpanicked at\b|\[ERROR\]/;
const EXIT_LINE = /##\[error\]Process completed with exit code/;

/**
 * Baris tempat error dimulai (v1.10.1). Urutan: `##[error]` selain "Process completed with exit code",
 * lalu pesan error yang kuat di langkah yang gagal (sebelum baris "Process completed"), lalu baris
 * "Process completed" itu sendiri. Sebelumnya kata "error" pertama di log dipakai, yang sering hanya
 * nama opsi atau peringatan di awal log.
 */
export function errorLine(lines: string[]): number {
  const marked = lines.findIndex((l) => /##\[error\]/.test(l) && !EXIT_LINE.test(l));
  if (marked >= 0) return marked;
  const exit = lines.findIndex((l) => EXIT_LINE.test(l));
  const end = exit >= 0 ? exit : lines.length;
  // Langkah yang gagal dimulai di grup "##[group]Run …" terakhir sebelum baris exit.
  let stepStart = 0;
  for (let i = end - 1; i >= 0; i--) {
    if (/^##\[group\]/.test(lines[i])) {
      stepStart = i;
      break;
    }
  }
  for (let i = stepStart; i < end; i++) if (STRONG_ERROR.test(lines[i])) return i;
  return exit;
}

export function excerpt(lines: string[]): string {
  const errAt = errorLine(lines);
  const BEFORE = 120;
  const AFTER = 80;
  let from: number;
  let to: number;
  if (errAt >= 0) {
    from = Math.max(0, errAt - BEFORE);
    to = Math.min(lines.length, errAt + AFTER);
    // Baris error lain yang lebih jauh tetap disertakan (maks. 10).
    const later = lines.slice(to).filter((l) => /##\[error\]/.test(l)).slice(0, 10);
    const body = lines.slice(from, to).join("\n");
    return `${from > 0 ? `[... ${from} earlier lines ...]\n` : ""}${body}${later.length ? `\n[... later errors ...]\n${later.join("\n")}` : ""}`;
  }
  from = Math.max(0, lines.length - 200);
  to = lines.length;
  return `${from > 0 ? `[... ${from} earlier lines ...]\n` : ""}${lines.slice(from, to).join("\n")}`;
}
