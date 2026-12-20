import { useEffect, useState } from "react";
import { ciStatus, type CiSummary } from "./ci";
import { ghJson } from "./http";

// Status PR dan CI yang selalu terbaru untuk kartu PR (v1.8, docs/BLUEPRINT.md 15.S.7).
// - Satu pemantau per PR, dipakai bersama semua kartu PR yang sama (jawaban lama dan baru).
// - Status PR (terbuka, di-merge, ditutup, commit terakhir) dibaca dulu; CI selalu untuk commit
//   terakhir PR, jadi kartu lama tidak menampilkan hasil commit yang sudah diganti.
// - Dicek tiap 30 detik saat aplikasi di depan, maksimal 30 menit; langsung dicek ulang saat Mei
//   kembali ke depan (misalnya setelah merge di github.com). Berhenti saat PR di-merge atau ditutup.
// - Memakai ETag: jawaban "tidak berubah" (304) tidak memotong kuota GitHub.

export interface PrState {
  state: "open" | "merged" | "closed";
  title: string;
  headSha: string;
  /** null = GitHub masih menghitung. */
  mergeable: boolean | null;
  draft: boolean;
}

export interface PrLive {
  pr: PrState | null;
  ci: CiSummary | null;
  error: boolean;
}

const POLL_MS = 30_000;
const POLL_FOR_MS = 30 * 60_000;

interface Watch {
  value: PrLive;
  subs: Set<(v: PrLive) => void>;
  timer: ReturnType<typeof setTimeout> | null;
  startedAt: number;
  running: boolean;
}

const watches = new Map<string, Watch>();

function emit(w: Watch, v: Partial<PrLive>) {
  w.value = { ...w.value, ...v };
  for (const s of w.subs) s(w.value);
}

async function check(key: string, repo: string, num: number) {
  const w = watches.get(key);
  if (!w || w.running) return;
  if (w.timer) clearTimeout(w.timer);
  w.timer = null;
  w.running = true;
  let done = false;
  try {
    const raw = await ghJson<Record<string, unknown>>(`/repos/${repo}/pulls/${num}`, { etag: true });
    const pr: PrState = {
      state: raw.merged ? "merged" : raw.state === "closed" ? "closed" : "open",
      title: String(raw.title ?? ""),
      headSha: String((raw.head as { sha?: string })?.sha ?? ""),
      mergeable: typeof raw.mergeable === "boolean" ? raw.mergeable : null,
      draft: !!raw.draft,
    };
    emit(w, { pr, error: false });
    if (pr.headSha) emit(w, { ci: await ciStatus(repo, pr.headSha) });
    // PR selesai: tidak perlu dicek lagi. `mergeable` null dicek lagi lebih cepat.
    done = pr.state !== "open";
    if (!done && pr.mergeable === null) {
      w.running = false;
      w.timer = setTimeout(() => void check(key, repo, num), 3000);
      return;
    }
  } catch {
    emit(w, { error: true });
  }
  w.running = false;
  if (!done && w.subs.size && Date.now() - w.startedAt < POLL_FOR_MS) {
    w.timer = setTimeout(() => {
      if (document.visibilityState === "visible") void check(key, repo, num);
      else if (w) w.timer = null;
    }, POLL_MS);
  }
}

function watch(repo: string, num: number, fn: (v: PrLive) => void): () => void {
  const key = `${repo.toLowerCase()}#${num}`;
  let w = watches.get(key);
  if (!w) {
    w = { value: { pr: null, ci: null, error: false }, subs: new Set(), timer: null, startedAt: Date.now(), running: false };
    watches.set(key, w);
  }
  w.subs.add(fn);
  fn(w.value);
  const finished = w.value.pr && w.value.pr.state !== "open";
  if (!finished && !w.timer && !w.running) {
    // Kartu dibuka lagi setelah pemantauan berhenti: mulai lagi.
    w.startedAt = Date.now();
    void check(key, repo, num);
  }
  const onVis = () => {
    const cur = watches.get(key);
    if (document.visibilityState !== "visible" || !cur || (cur.value.pr && cur.value.pr.state !== "open")) return;
    cur.startedAt = Date.now();
    void check(key, repo, num);
  };
  document.addEventListener("visibilitychange", onVis);
  return () => {
    document.removeEventListener("visibilitychange", onVis);
    const cur = watches.get(key);
    if (!cur) return;
    cur.subs.delete(fn);
    if (!cur.subs.size && cur.timer) {
      clearTimeout(cur.timer);
      cur.timer = null;
    }
  };
}

/** Dipanggil setelah Mei me-merge atau commit ke PR: kartu langsung membaca ulang. */
export function refreshPr(repo: string, num: number) {
  const key = `${repo.toLowerCase()}#${num}`;
  const w = watches.get(key);
  if (!w) return;
  w.startedAt = Date.now();
  void check(key, repo, num);
}

/** `repo` kosong = tidak memantau apa pun (misalnya beranda tanpa PR terbuka). */
export function usePrLive(repo: string, num: number): PrLive {
  const [v, setV] = useState<PrLive>({ pr: null, ci: null, error: false });
  useEffect(() => (repo ? watch(repo, num, setV) : undefined), [repo, num]);
  return v;
}
