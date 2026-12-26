import { appFetch } from "../../core/api/provider-fetch";
import { accessToken, GhAuthError, renewAfter401 } from "./auth";
import { ghEnv, GH_API_VERSION } from "./config";

// Klien REST GitHub (v1.8, docs/BLUEPRINT.md 15.S.3).
// - Baca maksimal 4 sekaligus; permintaan yang mengubah sesuatu berurutan dengan jeda 1 detik.
// - 401: token diperbarui sekali lalu diulang.
// - Rate limit: retry-after / x-ratelimit-reset dipatuhi; tanpa keterangan tunggu 60 detik, lalu
//   berlipat; berhenti setelah 3 kali.
// - Redirect tidak diikuti otomatis. Ke api.github.com diulang dengan token; ke domain lain (log
//   Actions, tarball) diikuti tanpa header Authorization.
// - ETag: GET bersyarat untuk data yang dicek ulang; 304 tidak memotong kuota.

export class GhError extends Error {
  readonly status: number;
  readonly code: "auth" | "rate_limit" | "not_found" | "forbidden" | "conflict" | "invalid" | "network" | "server";
  readonly retryAt?: number;
  readonly errors?: unknown[];
  /** Pesan asli dari lapisan HTTP (untuk error jaringan). */
  readonly cause?: string;
  constructor(status: number, code: GhError["code"], message: string, extra: { retryAt?: number; errors?: unknown[]; cause?: string } = {}) {
    super(message);
    this.name = "GhError";
    this.status = status;
    this.code = code;
    this.retryAt = extra.retryAt;
    this.errors = extra.errors;
    this.cause = extra.cause;
  }
}

export interface GhResponse<T = unknown> {
  status: number;
  headers: Headers;
  data: T;
}

interface Opts {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  accept?: string;
  /** GET bersyarat dengan ETag yang diingat untuk URL ini. */
  etag?: boolean;
  /** Kembalikan isi sebagai ArrayBuffer (blob, tarball, log). */
  binary?: boolean;
  /** Batas ukuran isi biner dalam byte. */
  maxBytes?: number;
  signal?: AbortSignal;
}

const MAX_READS = 4;
const WRITE_GAP_MS = 1000;
const MAX_RATE_WAITS = 3;

let reading = 0;
const readWaiters: (() => void)[] = [];
let writeChain: Promise<unknown> = Promise.resolve();
let lastWriteAt = 0;
const etags = new Map<string, { etag: string; data: unknown }>();
/** Jumlah URL yang ETag-nya diingat; yang paling lama dibuang dulu (v1.10.1). */
const MAX_ETAGS = 200;

function rememberEtag(url: string, etag: string, data: unknown) {
  etags.delete(url);
  etags.set(url, { etag, data });
  while (etags.size > MAX_ETAGS) etags.delete(etags.keys().next().value!);
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException("Dihentikan", "AbortError"));
    const t = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(new DOMException("Dihentikan", "AbortError"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });

async function readSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (reading >= MAX_READS) await new Promise<void>((r) => readWaiters.push(r));
  reading++;
  try {
    return await fn();
  } finally {
    reading--;
    readWaiters.shift()?.();
  }
}

function writeSlot<T>(fn: () => Promise<T>): Promise<T> {
  const run = writeChain.then(async () => {
    const wait = lastWriteAt + WRITE_GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    try {
      return await fn();
    } finally {
      lastWriteAt = Date.now();
    }
  });
  writeChain = run.catch(() => {});
  return run;
}

export const apiUrl = (path: string) => (/^https?:/.test(path) ? path : `${ghEnv.api}${path.startsWith("/") ? "" : "/"}${path}`);
const isApi = (url: string) => url.startsWith(ghEnv.api) || url.startsWith(ghEnv.graphql);

function baseHeaders(accept: string): Record<string, string> {
  return { Accept: accept, "X-GitHub-Api-Version": GH_API_VERSION, "User-Agent": `Mei/${__APP_VERSION__}` };
}

async function readBody(res: Response, opts: Opts): Promise<unknown> {
  if (opts.binary) {
    const len = Number(res.headers.get("content-length") ?? 0);
    if (opts.maxBytes && len > opts.maxBytes) throw new GhError(413, "invalid", `Isi terlalu besar (${Math.round(len / 1048576)} MB).`);
    if (!res.body) return new ArrayBuffer(0);
    // Dibaca bertahap agar batas ukuran berlaku walau content-length tidak dikirim.
    const reader = res.body.getReader();
    const parts: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (opts.maxBytes && total > opts.maxBytes) {
        void reader.cancel();
        throw new GhError(413, "invalid", `Isi terlalu besar (lebih dari ${Math.round(opts.maxBytes / 1048576)} MB).`);
      }
      parts.push(value);
    }
    const out = new Uint8Array(total);
    let o = 0;
    for (const p of parts) {
      out.set(p, o);
      o += p.byteLength;
    }
    return out.buffer;
  }
  const text = await res.text();
  if (!text) return null;
  const ct = res.headers.get("content-type") ?? "";
  if (ct.includes("json")) {
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  }
  return text;
}

function rateWait(res: Response, attempt: number): number | null {
  const remaining = res.headers.get("x-ratelimit-remaining");
  const retryAfter = res.headers.get("retry-after");
  if (retryAfter) return Number(retryAfter) * 1000;
  if (remaining === "0") {
    const reset = Number(res.headers.get("x-ratelimit-reset") ?? 0) * 1000;
    return Math.max(1000, reset - Date.now());
  }
  return 60_000 * 2 ** attempt;
}

function errorFor(status: number, data: unknown, res: Response): GhError {
  const body = (data && typeof data === "object" ? data : {}) as { message?: string; errors?: unknown[] };
  const msg = body.message || (typeof data === "string" ? data.slice(0, 200) : "") || `GitHub menjawab ${status}.`;
  const detail = Array.isArray(body.errors)
    ? body.errors.map((e) => (typeof e === "string" ? e : ((e as { message?: string; code?: string })?.message ?? (e as { code?: string })?.code ?? ""))).filter(Boolean).join("; ")
    : "";
  const full = detail ? `${msg} (${detail})` : msg;
  if (status === 401) return new GhError(status, "auth", full);
  if (status === 404) return new GhError(status, "not_found", full);
  if (status === 409) return new GhError(status, "conflict", full, { errors: body.errors });
  if (status === 422) return new GhError(status, "invalid", full, { errors: body.errors });
  if ((status === 403 || status === 429) && (res.headers.get("x-ratelimit-remaining") === "0" || /rate limit/i.test(msg))) {
    const reset = Number(res.headers.get("x-ratelimit-reset") ?? 0) * 1000;
    return new GhError(status, "rate_limit", "Batas permintaan GitHub tercapai.", { retryAt: reset || Date.now() + 60_000 });
  }
  if (status === 403) return new GhError(status, "forbidden", full);
  return new GhError(status, "server", full);
}

async function send<T>(url: string, opts: Opts): Promise<GhResponse<T>> {
  const method = opts.method ?? "GET";
  const accept = opts.accept ?? "application/vnd.github+json";
  let token = await accessToken();
  let renewed = false;
  let target = url;
  let auth = true;
  for (let hop = 0, rate = 0; ; ) {
    const headers: Record<string, string> = auth ? { ...baseHeaders(accept), Authorization: `Bearer ${token}` } : { "User-Agent": `Mei/${__APP_VERSION__}` };
    const memo = opts.etag && method === "GET" ? etags.get(target) : undefined;
    if (memo) headers["If-None-Match"] = memo.etag;
    let body: string | undefined;
    if (opts.body !== undefined) {
      body = JSON.stringify(opts.body);
      headers["Content-Type"] = "application/json";
    }
    let res: Response;
    try {
      res = await appFetch(target, { method, headers, body, redirect: "manual", signal: opts.signal });
    } catch (e) {
      if ((e as Error)?.name === "AbortError") throw e;
      throw new GhError(0, "network", "Tidak bisa terhubung ke GitHub. Periksa internet.", { cause: String((e as Error)?.message ?? e) });
    }
    if (res.status >= 300 && res.status < 400 && res.status !== 304) {
      const loc = res.headers.get("location");
      if (!loc || ++hop > 3) throw new GhError(res.status, "server", "GitHub mengalihkan permintaan terlalu sering.");
      target = new URL(loc, target).href;
      // Token tidak pernah dikirim ke domain selain API GitHub.
      auth = isApi(target);
      continue;
    }
    if (res.status === 304 && memo) return { status: 200, headers: res.headers, data: memo.data as T };
    if (res.status === 401 && auth && !renewed) {
      renewed = true;
      try {
        token = await renewAfter401(token);
      } catch (e) {
        if (e instanceof GhAuthError) throw new GhError(401, "auth", e.message);
        throw e;
      }
      continue;
    }
    if (res.status >= 400) {
      const data = await readBody(res, { ...opts, binary: false }).catch(() => null);
      const err = errorFor(res.status, data, res);
      const secondary = (res.status === 403 || res.status === 429) && (err.code === "rate_limit" || !!res.headers.get("retry-after"));
      if (secondary && rate < MAX_RATE_WAITS) {
        const wait = rateWait(res, rate) ?? 60_000;
        // Tunggu di tempat hanya jika singkat; selebihnya beri tahu model kapan bisa dicoba lagi.
        if (wait <= 70_000) {
          rate++;
          await sleep(wait, opts.signal);
          continue;
        }
      }
      throw err;
    }
    const data = (await readBody(res, opts)) as T;
    const etag = res.headers.get("etag");
    if (opts.etag && method === "GET" && etag) rememberEtag(target, etag, data);
    return { status: res.status, headers: res.headers, data };
  }
}

/** Permintaan REST GitHub. `path` relatif terhadap API, atau URL lengkap. */
export function gh<T = unknown>(path: string, opts: Opts = {}): Promise<GhResponse<T>> {
  const url = apiUrl(path);
  const method = opts.method ?? "GET";
  return method === "GET" ? readSlot(() => send<T>(url, opts)) : writeSlot(() => send<T>(url, opts));
}

export async function ghJson<T = unknown>(path: string, opts: Opts = {}): Promise<T> {
  return (await gh<T>(path, opts)).data;
}

/** Semua halaman (mengikuti header Link), maksimal `max` item. */
export async function ghPages<T>(path: string, pick: (data: unknown) => T[], max = 500, opts: Opts = {}): Promise<T[]> {
  const out: T[] = [];
  let url: string | null = apiUrl(path);
  while (url && out.length < max) {
    const r: GhResponse = await gh(url, opts);
    out.push(...pick(r.data));
    const link = r.headers.get("link") ?? "";
    url = /<([^>]+)>;\s*rel="next"/.exec(link)?.[1] ?? null;
  }
  return out.slice(0, max);
}

/** GraphQL (cadangan untuk memperbarui ref jika PATCH ditolak lapisan HTTP). */
export async function ghGraphql<T>(query: string, variables: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  const r = await gh<{ data?: T; errors?: { message: string; type?: string }[] }>(ghEnv.graphql, { method: "POST", body: { query, variables }, signal });
  if (r.data.errors?.length) {
    const m = r.data.errors.map((e) => e.message).join("; ");
    throw new GhError(422, /not a fast.?forward|expected/i.test(m) ? "conflict" : "invalid", m);
  }
  return r.data.data as T;
}

/** Hanya untuk uji: menghapus ETag yang diingat. */
export function clearEtags() {
  etags.clear();
}
