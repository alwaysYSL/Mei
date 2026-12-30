import { appFetch } from "../../core/api/provider-fetch";
import { readSecret } from "../../core/platform/secrets";

// Klien kie.ai untuk Imagine (docs/BLUEPRINT.md 15.W; https://docs.kie.ai).
// - Semua endpoint /api/v1/* dan upload membalas HTTP 200 walau gagal; kode sebenarnya di `body.code`.
// - Tugas gambar/video asinkron: createTask → taskId → recordInfo sampai state success atau fail.
// - Di aplikasi Android request lewat HTTP native (bebas CORS).
// Kunci tidak pernah masuk log atau pesan error.

export const KIE_API = "https://api.kie.ai";
export const KIE_UPLOAD = "https://kieai.redpandaai.co";
export const KIE_KEY = "kie";
export const KIE_DASHBOARD = "https://kie.ai/api-key";

const TIMEOUT_MS = 45_000;
const UPLOAD_TIMEOUT_MS = 120_000;

export class KieError extends Error {
  readonly code: number;
  constructor(code: number, message: string) {
    super(message);
    this.name = "KieError";
    this.code = code;
  }
}

/** Kode yang layak dicoba lagi otomatis (rate limit, server sibuk, maintenance, jaringan). */
export function retryable(e: unknown): boolean {
  if (e instanceof KieError) return e.code === 429 || e.code === 430 || e.code === 455 || e.code === 500 || e.code === 0;
  return true;
}

/** Pesan untuk pengguna. */
export function kieMessage(code: number, msg = ""): string {
  switch (code) {
    case 401:
      return "Kunci API kie.ai ditolak. Periksa kuncinya di Pengaturan, Imagine.";
    case 402:
      return "Kredit kie.ai tidak cukup. Isi kredit di dashboard kie.ai.";
    case 433:
      return "Batas kredit kunci ini sudah tercapai (per jam, hari, atau total). Ubah batasnya di dashboard kie.ai.";
    case 429:
    case 430:
      return "kie.ai sedang membatasi permintaan. Coba lagi sebentar lagi.";
    case 455:
      return "kie.ai sedang maintenance. Coba lagi nanti.";
    case 404:
    case 410:
    case 505:
      return msg || "Model ini sedang tidak tersedia di kie.ai.";
    case 413:
      return "Prompt atau gambar terlalu besar.";
    case 0:
      return msg || "Tidak bisa terhubung ke kie.ai.";
    default:
      return msg || `kie.ai menolak permintaan (kode ${code}).`;
  }
}

export async function readKieKey(): Promise<string | null> {
  const r = await readSecret(KIE_KEY);
  return r.status === "ok" ? r.value : null;
}

async function requireKey(): Promise<string> {
  const k = await readKieKey();
  if (!k) throw new KieError(401, "Kunci API kie.ai belum diisi.");
  return k;
}

interface Envelope<T> {
  code?: number;
  msg?: string;
  data?: T;
}

/** Satu request ke kie.ai. Mengembalikan `data` jika `code` 200, selain itu melempar KieError. */
async function call<T>(url: string, init: RequestInit & { key: string; timeoutMs?: number }): Promise<T> {
  const controller = new AbortController();
  const outer = init.signal;
  const onAbort = () => controller.abort();
  outer?.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), init.timeoutMs ?? TIMEOUT_MS);
  let text: string;
  let status: number;
  try {
    const res = await appFetch(url, {
      method: init.method ?? "GET",
      body: init.body,
      headers: { Authorization: `Bearer ${init.key}`, ...(init.body ? { "Content-Type": "application/json" } : {}), Accept: "application/json" },
      signal: controller.signal,
    });
    status = res.status;
    text = await res.text();
  } catch (e) {
    if (outer?.aborted) throw e;
    throw new KieError(0, controller.signal.aborted ? "kie.ai tidak menjawab tepat waktu." : "Tidak bisa terhubung ke kie.ai.");
  } finally {
    clearTimeout(timer);
    outer?.removeEventListener("abort", onAbort);
  }
  return unwrap<T>(status, text);
}

/** Membaca balasan kie.ai (diekspor untuk unit test). */
export function unwrap<T>(status: number, text: string): T {
  let body: Envelope<T> | null = null;
  try {
    body = JSON.parse(text) as Envelope<T>;
  } catch {
    body = null;
  }
  const code = typeof body?.code === "number" ? body.code : status >= 200 && status < 300 ? 500 : status;
  if (code !== 200) throw new KieError(code, kieMessage(code, typeof body?.msg === "string" ? body.msg : ""));
  return body?.data as T;
}

export async function createTask(model: string, input: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
  const key = await requireKey();
  const data = await call<{ taskId?: string }>(`${KIE_API}/api/v1/jobs/createTask`, { key, method: "POST", body: JSON.stringify({ model, input }), signal });
  if (!data?.taskId) throw new KieError(500, "kie.ai tidak mengembalikan taskId.");
  return data.taskId;
}

export type KieState = "waiting" | "queuing" | "generating" | "success" | "fail";

export interface TaskRecord {
  state: KieState;
  resultUrls: string[];
  failCode: string | null;
  failMsg: string | null;
  credits: number | null;
}

const STATES: KieState[] = ["waiting", "queuing", "generating", "success", "fail"];

/** Membaca data recordInfo. `resultJson` berupa string JSON; `response` (jika ada) sudah di-parse. */
export function parseRecord(data: Record<string, unknown> | null | undefined): TaskRecord {
  const d = data ?? {};
  const state = STATES.includes(d.state as KieState) ? (d.state as KieState) : "waiting";
  let result: unknown = d.response && typeof d.response === "object" && Object.keys(d.response).length ? d.response : null;
  if (!result && typeof d.resultJson === "string" && d.resultJson.trim()) {
    try {
      result = JSON.parse(d.resultJson);
    } catch {
      result = null;
    }
  }
  const urls = (result as { resultUrls?: unknown } | null)?.resultUrls;
  const str = (v: unknown) => (v === null || v === undefined || v === "" ? null : String(v));
  const credits = typeof d.creditsConsumed === "number" ? d.creditsConsumed : null;
  return {
    state,
    resultUrls: Array.isArray(urls) ? urls.filter((u): u is string => typeof u === "string" && /^https:\/\//.test(u)) : [],
    failCode: str(d.failCode),
    failMsg: str(d.failMsg),
    credits,
  };
}

export async function getTask(taskId: string, signal?: AbortSignal): Promise<TaskRecord> {
  const key = await requireKey();
  const data = await call<Record<string, unknown>>(`${KIE_API}/api/v1/jobs/recordInfo?taskId=${encodeURIComponent(taskId)}`, { key, signal });
  return parseRecord(data);
}

/** Sisa kredit. `key` diisi saat menguji kunci baru sebelum disimpan. */
export async function getCredits(key?: string): Promise<number> {
  const k = key ?? (await requireKey());
  const data = await call<number>(`${KIE_API}/api/v1/chat/credit`, { key: k });
  if (typeof data !== "number") throw new KieError(500, "Sisa kredit tidak terbaca.");
  return data;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error ?? new Error("Gambar tidak terbaca."));
    r.readAsDataURL(blob);
  });
}

/**
 * Mengunggah gambar referensi (gratis, dihapus kie.ai setelah 24 jam). Lewat Base64 karena HTTP
 * native Mei hanya mengirim body teks. Gambar sudah dikompres di HP, jadi jauh di bawah 10 MB.
 */
export async function uploadImage(blob: Blob, name: string, signal?: AbortSignal): Promise<string> {
  const key = await requireKey();
  const base64Data = await blobToDataUrl(blob);
  const data = await call<{ downloadUrl?: string; fileUrl?: string }>(`${KIE_UPLOAD}/api/file-base64-upload`, {
    key,
    method: "POST",
    body: JSON.stringify({ base64Data, uploadPath: "mei/imagine", fileName: name }),
    signal,
    timeoutMs: UPLOAD_TIMEOUT_MS,
  });
  const url = data?.downloadUrl ?? data?.fileUrl;
  if (!url) throw new KieError(500, "Upload gambar tidak mengembalikan alamat.");
  return url;
}

/** Link unduh sementara (20 menit) untuk file hasil, dipakai jika unduhan langsung ditolak. */
export async function tempDownloadUrl(url: string): Promise<string> {
  const key = await requireKey();
  const data = await call<string>(`${KIE_API}/api/v1/common/download-url`, { key, method: "POST", body: JSON.stringify({ url }) });
  if (typeof data !== "string" || !/^https:\/\//.test(data)) throw new KieError(500, "Link unduh tidak valid.");
  return data;
}
