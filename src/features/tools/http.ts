import { CapacitorHttp } from "@capacitor/core";
import { isNative } from "../../core/platform";

// HTTP untuk alat (docs/BLUEPRINT.md 15.E). Di HP lewat HTTP native agar tidak terhalang CORS
// (halaman web dan API pencarian tidak selalu mengizinkan akses dari aplikasi). Di browser lewat fetch.

export class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = "HttpError";
  }
}

export interface HttpResult {
  status: number;
  /** Teks mentah atau objek JSON (HTTP native sudah mem-parse JSON). */
  data: unknown;
  contentType: string;
}

export async function httpRequest(opts: {
  url: string;
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: unknown;
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<HttpResult> {
  const timeout = opts.timeoutMs ?? 20_000;
  if (opts.signal?.aborted) throw new DOMException("Dihentikan", "AbortError");
  if (isNative) {
    const req = CapacitorHttp.request({
      url: opts.url,
      method: opts.method ?? "GET",
      headers: { ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}), ...opts.headers },
      data: opts.body,
      connectTimeout: timeout,
      readTimeout: timeout,
      responseType: "text",
    });
    const res = await new Promise<Awaited<typeof req>>((resolve, reject) => {
      const onAbort = () => reject(new DOMException("Dihentikan", "AbortError"));
      opts.signal?.addEventListener("abort", onAbort, { once: true });
      req.then(resolve, reject).finally(() => opts.signal?.removeEventListener("abort", onAbort));
    });
    const ct = String(Object.entries(res.headers ?? {}).find(([k]) => k.toLowerCase() === "content-type")?.[1] ?? "");
    let data: unknown = res.data;
    if (typeof data === "string" && ct.includes("json")) {
      try {
        data = JSON.parse(data);
      } catch {
        // Biarkan teks.
      }
    }
    return { status: res.status, data, contentType: ct };
  }
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeout);
  const onAbort = () => controller.abort();
  opts.signal?.addEventListener("abort", onAbort, { once: true });
  try {
    const res = await fetch(opts.url, {
      method: opts.method ?? "GET",
      headers: { ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}), ...opts.headers },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: controller.signal,
    });
    const ct = res.headers.get("content-type") ?? "";
    const text = await res.text();
    let data: unknown = text;
    if (ct.includes("json")) {
      try {
        data = JSON.parse(text);
      } catch {
        // Biarkan teks.
      }
    }
    return { status: res.status, data, contentType: ct };
  } catch (e) {
    if (opts.signal?.aborted) throw new DOMException("Dihentikan", "AbortError");
    throw e;
  } finally {
    clearTimeout(t);
    opts.signal?.removeEventListener("abort", onAbort);
  }
}

/** Mengunduh file biner (misalnya PDF) sebagai base64. Batas 25 MB. */
export async function httpDownload(url: string, signal?: AbortSignal): Promise<{ data: string; contentType: string; size: number }> {
  const MAX = 25 * 1024 * 1024;
  if (signal?.aborted) throw new DOMException("Dihentikan", "AbortError");
  if (isNative) {
    const res = await CapacitorHttp.request({ url, method: "GET", headers: { "User-Agent": "Mozilla/5.0 (Linux; Android 11) Mei/1.5" }, responseType: "blob", connectTimeout: 30_000, readTimeout: 60_000 });
    if (res.status >= 400) throw new HttpError(res.status, `Unduhan ditolak (${res.status}).`);
    const ct = String(Object.entries(res.headers ?? {}).find(([k]) => k.toLowerCase() === "content-type")?.[1] ?? "");
    const data = String(res.data ?? "").replace(/^data:[^,]*,/, "");
    const size = Math.floor((data.length * 3) / 4);
    if (size > MAX) throw new Error("File lebih dari 25 MB.");
    return { data, contentType: ct, size };
  }
  const res = await fetch(url, { signal });
  if (!res.ok) throw new HttpError(res.status, `Unduhan ditolak (${res.status}).`);
  const blob = await res.blob();
  if (blob.size > MAX) throw new Error("File lebih dari 25 MB.");
  const data = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
  return { data, contentType: res.headers.get("content-type") ?? blob.type, size: blob.size };
}
