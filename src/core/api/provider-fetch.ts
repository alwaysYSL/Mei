import type { PluginListenerHandle } from "@capacitor/core";
import { isNative } from "../platform";
import { MeiSystem } from "../platform/mei-system";

// fetch untuk provider AI. Di aplikasi Android, request lewat HTTP native (NativeHttp.java) sehingga
// tidak terikat CORS: gateway yang tidak mengirim header CORS tetap bisa dipakai, termasuk streaming.
// Di browser (pengembangan) memakai fetch biasa. Hasilnya Response standar dengan body stream, jadi
// pemanggil (client.ts) tidak perlu tahu jalurnya.

type HttpEvent =
  | { id: string; type: "head"; status: number; headers: Record<string, string> }
  | { id: string; type: "chunk"; data: string }
  | { id: string; type: "end" }
  | { id: string; type: "error"; message: string; timeout?: boolean };

interface Plugin {
  httpStart(o: { id: string; url: string; method: string; headers: Record<string, string>; body?: string; bodyBase64?: boolean; connectTimeoutMs?: number; followRedirects?: boolean }): Promise<void>;
  httpCancel(o: { id: string }): Promise<void>;
  addListener(e: "http", cb: (ev: HttpEvent) => void): Promise<PluginListenerHandle>;
}

const Native = MeiSystem as unknown as Plugin;

interface Pending {
  onHead: (status: number, headers: Record<string, string>) => void;
  onChunk: (bytes: Uint8Array) => void;
  onEnd: () => void;
  onError: (e: Error) => void;
}

const pending = new Map<string, Pending>();
let listener: Promise<PluginListenerHandle> | null = null;
let seq = 0;

function ensureListener() {
  listener ??= Native.addListener("http", (ev) => {
    const p = pending.get(ev.id);
    if (!p) return;
    if (ev.type === "head") p.onHead(ev.status, ev.headers ?? {});
    else if (ev.type === "chunk") p.onChunk(decode(ev.data));
    else if (ev.type === "end") p.onEnd();
    else p.onError(new TypeError(ev.timeout ? "Koneksi ke provider habis waktu." : ev.message || "Gagal terhubung."));
  });
  return listener;
}

function decode(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

const abortError = () => new DOMException("Dihentikan", "AbortError");

function headersOf(init?: RequestInit): Record<string, string> {
  const out: Record<string, string> = {};
  new Headers(init?.headers).forEach((v, k) => (out[k] = v));
  return out;
}

async function nativeFetch(url: string, init?: RequestInit): Promise<Response> {
  const signal = init?.signal ?? undefined;
  if (signal?.aborted) throw abortError();
  await ensureListener();
  const id = `h${Date.now().toString(36)}${(seq++).toString(36)}`;
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  let finished = false;
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
    cancel() {
      if (!finished) void Native.httpCancel({ id });
      cleanup();
    },
  });
  const cleanup = () => {
    finished = true;
    pending.delete(id);
    signal?.removeEventListener("abort", onAbort);
  };
  let rejectHead: (e: Error) => void = () => {};
  const onAbort = () => {
    void Native.httpCancel({ id });
    const e = abortError();
    rejectHead(e);
    try {
      controller.error(e);
    } catch {
      // Stream sudah ditutup.
    }
    cleanup();
  };
  signal?.addEventListener("abort", onAbort, { once: true });

  return new Promise<Response>((resolve, reject) => {
    let headDone = false;
    rejectHead = (e) => {
      if (!headDone) reject(e);
    };
    pending.set(id, {
      onHead: (status, headers) => {
        headDone = true;
        // Response hanya menerima status 200–599.
        resolve(new Response(status === 204 || status === 304 ? null : body, { status: Math.min(599, Math.max(200, status)), headers }));
      },
      onChunk: (bytes) => {
        try {
          controller.enqueue(bytes);
        } catch {
          // Stream sudah dibatalkan pembaca.
        }
      },
      onEnd: () => {
        try {
          controller.close();
        } catch {
          // Sudah ditutup.
        }
        cleanup();
      },
      onError: (e) => {
        if (!headDone) reject(e);
        else {
          try {
            controller.error(e);
          } catch {
            // Sudah ditutup.
          }
        }
        cleanup();
      },
    });
    Native.httpStart({
      id,
      url,
      method: (init?.method ?? "GET").toUpperCase(),
      headers: headersOf(init),
      // Body biner (Uint8Array, misalnya multipart edit gambar Imagine) dikirim sebagai base64.
      ...(init?.body instanceof Uint8Array ? { body: toBase64(init.body), bodyBase64: true } : { body: typeof init?.body === "string" ? init.body : undefined }),
      followRedirects: init?.redirect !== "manual",
    }).catch((e) => {
      cleanup();
      reject(new TypeError(String((e as Error)?.message ?? e)));
    });
  });
}

/** Dipakai untuk semua request ke provider AI (daftar model, chat, judul otomatis, uji koneksi). */
export function providerFetch(url: string, init?: RequestInit): Promise<Response> {
  return isNative ? nativeFetch(url, init) : fetch(url, init);
}

/**
 * fetch umum lewat HTTP native di aplikasi (bebas CORS). `redirect: "manual"` mengembalikan respons
 * 3xx apa adanya (dengan header `location`) agar pemanggil bisa mengikutinya tanpa Authorization.
 */
export function appFetch(url: string, init?: RequestInit): Promise<Response> {
  return isNative ? nativeFetch(url, init) : fetch(url, init);
}

/** True jika request provider bebas CORS (aplikasi Android). */
export const providerHttpIsNative = isNative;
