import { appFetch } from "../../core/api/provider-fetch";
import { parseErrorBody } from "../../core/api/errors";
import { joinUrl } from "../../core/api/url";
import type { ImagineOptions, Model, ModelMedia, Provider } from "../../core/db/types";
import type { Family } from "./models";

// Model gambar dan video dari provider chat yang terpasang (docs/BLUEPRINT.md 15.W.10), misalnya
// Kenari. Endpoint mengikuti OpenAI Images dan API video Kenari (https://kenari.id/docs/images,
// https://kenari.id/docs/videos):
// - Gambar: POST /images/generations (JSON) dan /images/edits (multipart). Sinkron; bisa beberapa
//   menit (Kenari mengirim spasi tiap 20 detik agar koneksi tidak putus). Hasil berupa base64/data URL.
// - Video: POST /videos/generations → id; GET /videos/{id} sampai done/failed/expired; file diunduh
//   dari `url` dengan API key yang sama.
// Mei tidak menambah filter konten. Beberapa model di provider punya pemeriksaan sendiri (Kenari: Muse
// dan GPT), dan penolakannya ditampilkan apa adanya.

export const IMAGE_TIMEOUT_MS = 6 * 60_000;
const REQUEST_TIMEOUT_MS = 60_000;

/** Rasio → ukuran. Kenari memetakan ke rasio terdekat yang didukung model; OpenAI hanya 3 ukuran. */
const SIZE: Record<string, string> = { "1:1": "1024x1024", "2:3": "1024x1536", "3:2": "1536x1024", "16:9": "1792x1024", "9:16": "1024x1792" };
const OPENAI_RATIOS = ["1:1", "2:3", "3:2"];
const KENARI_RATIOS = ["1:1", "2:3", "3:2", "16:9", "9:16"];

export const familyIdOf = (modelRef: string) => `p:${modelRef}`;

/** Model pembuat dari prompt (bukan model operasi seperti lipsync atau upscale). */
export function isCreator(media: ModelMedia | null | undefined): media is ModelMedia {
  return !!media && !media.operation && (media.endpoints.includes("images") || media.endpoints.includes("videos"));
}

export function providerFamily(model: Model, provider: Provider): Family | null {
  const media = model.media;
  if (!isCreator(media)) return null;
  const ref = { providerId: provider.id, providerName: provider.name, modelRef: model.id, modelId: model.modelId, media };
  const base = { id: familyIdOf(model.id), name: model.name, currency: "idr" as const, provider: ref, maxPrompt: 8000 };
  if (media.endpoints.includes("videos")) {
    const durations = media.videoDurations?.length ? [...media.videoDurations].sort((a, b) => a - b) : undefined;
    const def = media.videoDurations?.[0] ?? 6;
    const ratios = media.videoAspects?.length ? media.videoAspects : ["16:9", "9:16", "1:1"];
    // 0 = tidak menerima gambar referensi; gambar pertama menjadi frame awal.
    const maxRefs = media.imageInput === false ? 0 : media.maxReferenceImages && media.maxReferenceImages > 0 ? media.maxReferenceImages : 1;
    const span = durations ? `${durations[0]}${durations.length > 1 ? `–${durations[durations.length - 1]}` : ""} dtk` : "1–15 dtk";
    return {
      ...base,
      kind: "video",
      sub: [provider.name, span, media.videoResolutions?.join("/")].filter(Boolean).join(" · "),
      ratios,
      defaults: { aspectRatio: ratios[0], duration: def, resolution: media.videoResolutions?.[0] },
      maxRefs,
      duration: { min: durations?.[0] ?? 1, max: durations?.[durations.length - 1] ?? 15 },
      durations,
      resolutions: media.videoResolutions,
      frames: media.imageInput !== false,
    };
  }
  const ratios = provider.preset === "kenari" ? KENARI_RATIOS : OPENAI_RATIOS;
  return {
    ...base,
    kind: "image",
    sub: [provider.name, media.imageInput ? "bisa edit" : "", media.imageMaxCount ? `sampai ${media.imageMaxCount} gambar` : ""].filter(Boolean).join(" · "),
    ratios,
    defaults: { aspectRatio: "1:1", count: 1 },
    maxRefs: media.imageInput === false ? 0 : 5,
    maxCount: media.imageMaxCount ?? 4,
  };
}

// ---- Request ----

export class ProviderError extends Error {
  readonly status: number;
  readonly code: string | undefined;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = "ProviderError";
    this.status = status;
    this.code = code;
  }
}

export function providerRetryable(e: unknown): boolean {
  if (e instanceof ProviderError) return e.status === 0 || e.status === 429 || e.status === 503 || e.status === 502 || e.status === 504;
  return true;
}

/** Pesan untuk pengguna dari status dan body error (format OpenAI: `{error:{code,message}}`). */
export function providerMessage(status: number, text: string, name: string): ProviderError {
  const b = parseErrorBody(text);
  const msg = b.message && b.message !== text.trim() ? b.message : b.message.slice(0, 300);
  const code = b.code ?? b.type;
  if (code === "request_blocked" || code === "content_policy") return new ProviderError(status, `Ditolak aturan konten model: ${msg}`, code);
  if (status === 401) return new ProviderError(status, `API key ${name} ditolak.`, code);
  if (status === 402 || code === "insufficient_balance") return new ProviderError(status, `Saldo ${name} tidak cukup.`, code);
  if (status === 429) return new ProviderError(status, `${name} sedang membatasi permintaan. Coba lagi sebentar lagi.`, code);
  if (status === 413) return new ProviderError(status, "Gambar atau prompt terlalu besar.", code);
  return new ProviderError(status, msg || `${name} menolak permintaan (HTTP ${status}).`, code);
}

async function send(provider: Provider, key: string, path: string, init: { method: string; body?: string | Uint8Array; contentType?: string; timeoutMs: number }): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), init.timeoutMs);
  let status = 0;
  let text = "";
  try {
    const res = await appFetch(joinUrl(provider.baseUrl, path), {
      method: init.method,
      body: init.body as BodyInit | undefined,
      headers: { Authorization: `Bearer ${key}`, Accept: "application/json", ...(init.contentType ? { "Content-Type": init.contentType } : {}) },
      signal: controller.signal,
    });
    status = res.status;
    text = await res.text();
  } catch {
    throw new ProviderError(0, controller.signal.aborted ? `${provider.name} tidak menjawab tepat waktu.` : `Tidak bisa terhubung ke ${provider.name}.`);
  } finally {
    clearTimeout(timer);
  }
  if (status < 200 || status >= 300) throw providerMessage(status, text, provider.name);
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ProviderError(502, `Balasan ${provider.name} tidak terbaca.`);
  }
  // Kenari: kegagalan setelah 45 detik datang sebagai HTTP 200 dengan objek `error`.
  if (json && typeof json === "object" && "error" in json && (json as { error: unknown }).error) throw providerMessage(400, text, provider.name);
  return json;
}

/** Gambar referensi yang sudah disiapkan runner. */
export interface PreparedRef {
  blob: Blob;
  /** URL https publik (jika ada) atau data URL. */
  url: string;
}

export interface ImageResult {
  /** base64 tanpa prefix, atau URL https. */
  items: { b64?: string; url?: string; mimeType: string }[];
}

export function parseImages(json: unknown): ImageResult {
  const data = (json as { data?: unknown })?.data;
  const fmt = (json as { output_format?: unknown })?.output_format;
  const items = (Array.isArray(data) ? data : []).flatMap((d: { b64_json?: unknown; url?: unknown }): ImageResult["items"] => {
    if (typeof d?.b64_json === "string" && d.b64_json) return [{ b64: d.b64_json, mimeType: typeof fmt === "string" ? `image/${fmt === "jpg" ? "jpeg" : fmt}` : "image/png" }];
    if (typeof d?.url === "string") {
      const m = /^data:([^;,]+);base64,(.*)$/s.exec(d.url);
      if (m) return [{ b64: m[2], mimeType: m[1] }];
      if (/^https:\/\//.test(d.url)) return [{ url: d.url, mimeType: "image/png" }];
    }
    return [];
  });
  return { items };
}

function imageBody(f: Family, prompt: string, o: ImagineOptions): Record<string, unknown> {
  const body: Record<string, unknown> = { model: f.provider!.modelId, prompt: prompt.trim(), n: o.count ?? 1 };
  const size = o.aspectRatio ? SIZE[o.aspectRatio] : undefined;
  if (size) body.size = size;
  return body;
}

const enc = new TextEncoder();

/** multipart/form-data sebagai byte, karena HTTP native Mei mengirim body biner lewat base64. */
export async function multipart(fields: Record<string, string>, files: { name: string; blob: Blob; filename: string }[]): Promise<{ body: Uint8Array; contentType: string }> {
  const boundary = `----MeiImagine${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
  const parts: Uint8Array[] = [];
  for (const [k, v] of Object.entries(fields)) parts.push(enc.encode(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  for (const f of files) {
    parts.push(enc.encode(`--${boundary}\r\nContent-Disposition: form-data; name="${f.name}"; filename="${f.filename}"\r\nContent-Type: ${f.blob.type || "image/jpeg"}\r\n\r\n`));
    parts.push(new Uint8Array(await f.blob.arrayBuffer()));
    parts.push(enc.encode("\r\n"));
  }
  parts.push(enc.encode(`--${boundary}--\r\n`));
  const total = parts.reduce((n, p) => n + p.length, 0);
  const body = new Uint8Array(total);
  let at = 0;
  for (const p of parts) {
    body.set(p, at);
    at += p.length;
  }
  return { body, contentType: `multipart/form-data; boundary=${boundary}` };
}

/** Input yang disimpan di riwayat (tanpa isi gambar). */
export function describeImageRequest(f: Family, prompt: string, o: ImagineOptions, refCount: number): { endpoint: string; body: Record<string, unknown> } {
  return { endpoint: refCount ? "/images/edits" : "/images/generations", body: { ...imageBody(f, prompt, o), ...(refCount ? { image: `${refCount} gambar` } : {}) } };
}

export async function generateImages(provider: Provider, key: string, f: Family, prompt: string, o: ImagineOptions, refs: PreparedRef[]): Promise<ImageResult> {
  const body = imageBody(f, prompt, o);
  if (!refs.length) return parseImages(await send(provider, key, "/images/generations", { method: "POST", body: JSON.stringify(body), contentType: "application/json", timeoutMs: IMAGE_TIMEOUT_MS }));
  const fields: Record<string, string> = { model: String(body.model), prompt: String(body.prompt), n: String(body.n) };
  if (body.size) fields.size = String(body.size);
  const form = await multipart(
    fields,
    refs.map((r, i) => ({ name: "image", blob: r.blob, filename: `image${i + 1}.${r.blob.type === "image/png" ? "png" : r.blob.type === "image/webp" ? "webp" : "jpg"}` })),
  );
  return parseImages(await send(provider, key, "/images/edits", { method: "POST", body: form.body, contentType: form.contentType, timeoutMs: IMAGE_TIMEOUT_MS }));
}

/** Body /videos/generations. Gambar referensi ke `input_images`; model tanpa referensi memakai gambar pertama sebagai frame awal. */
export function videoBody(f: Family, prompt: string, o: ImagineOptions, refs: string[], first: string | null, last: string | null): Record<string, unknown> {
  const media = f.provider!.media;
  const body: Record<string, unknown> = { model: f.provider!.modelId, prompt: prompt.trim() };
  if (o.duration) body.duration = o.duration;
  if (o.resolution) body.resolution = o.resolution;
  if (o.aspectRatio && o.aspectRatio !== "auto") body.aspect_ratio = o.aspectRatio;
  let start = first;
  if (refs.length) {
    if (media.maxReferenceImages && media.maxReferenceImages > 0) body.input_images = refs;
    else start ??= refs[0];
  }
  if (start) body.image_url = start;
  if (last && start) body.end_image_url = last;
  return body;
}

/** Salinan body tanpa data URL besar, untuk riwayat. */
export function redact(body: Record<string, unknown>): Record<string, unknown> {
  const strip = (v: unknown): unknown => (typeof v === "string" && v.startsWith("data:") ? "(gambar dari HP)" : Array.isArray(v) ? v.map(strip) : v);
  return Object.fromEntries(Object.entries(body).map(([k, v]) => [k, strip(v)]));
}

export async function createVideo(provider: Provider, key: string, body: Record<string, unknown>): Promise<string> {
  const json = (await send(provider, key, "/videos/generations", { method: "POST", body: JSON.stringify(body), contentType: "application/json", timeoutMs: REQUEST_TIMEOUT_MS })) as { id?: unknown };
  if (typeof json?.id !== "string" || !json.id) throw new ProviderError(502, `${provider.name} tidak mengembalikan id video.`);
  return json.id;
}

export interface VideoJob {
  status: "rendering" | "done" | "failed" | "expired";
  url: string | null;
  failureCode: string | null;
  failureReason: string | null;
}

export function parseVideoJob(json: unknown): VideoJob {
  const j = (json ?? {}) as Record<string, unknown>;
  const st = j.status;
  const status = st === "done" || st === "failed" || st === "expired" ? st : "rendering";
  const s = (v: unknown) => (typeof v === "string" && v ? v : null);
  return { status, url: s(j.url), failureCode: s(j.failure_code), failureReason: s(j.failure_reason) };
}

export async function getVideo(provider: Provider, key: string, id: string): Promise<VideoJob> {
  return parseVideoJob(await send(provider, key, `/videos/${encodeURIComponent(id)}`, { method: "GET", timeoutMs: REQUEST_TIMEOUT_MS }));
}

export function videoFailText(job: VideoJob): string {
  const r = job.failureReason ?? "";
  switch (job.failureCode) {
    case "content_policy":
      return `Ditolak aturan konten model${r ? `: ${r}` : "."} Biaya dikembalikan.`;
    case "unsupported_input":
      return `${r || "Pengaturan atau gambar tidak didukung model ini."} Biaya dikembalikan.`;
    case "no_capacity":
      return `${r || "Kapasitas model sedang penuh."} Biaya dikembalikan; coba lagi sebentar lagi.`;
    default:
      return `${r || (job.status === "expired" ? "Video tidak selesai tepat waktu." : "Pembuatan video gagal.")} Biaya dikembalikan.`;
  }
}

/** Header Authorization hanya untuk file di host provider itu sendiri. */
export function authFor(provider: Provider, url: string, key: string): string | undefined {
  try {
    return new URL(url).host === new URL(provider.baseUrl).host ? `Bearer ${key}` : undefined;
  } catch {
    return undefined;
  }
}
