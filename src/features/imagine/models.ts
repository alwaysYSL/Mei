import type { ImagineJob, ImagineKind, ImagineOptions, ModelMedia } from "../../core/db/types";

// Model Imagine (docs/BLUEPRINT.md 15.W). Satu "family" adalah pilihan di Mei; model kie.ai yang
// dipakai bergantung pada ada tidaknya gambar referensi (text to … atau image to …).
// Parameter dan harga dari docs.kie.ai dan kie.ai/grok-imagine (30 Desember 2026). Harga dalam
// kredit kie.ai (1 kredit ≈ $0,005) dan hanya perkiraan; angka pasti dari `creditsConsumed`.
// `nsfw_checker` sengaja tidak dikirim (bawaannya false): Mei tidak menambah filter apa pun.

export type Resolution = string;

/** Gambar referensi yang sudah punya URL publik, atau gambar Grok dari tugas sebelumnya. */
export interface BuildRefs {
  urls: string[];
  /** Gambar hasil grok-imagine/text-to-image (untuk image to video; mode Spicy tetap bisa). */
  task?: { taskId: string; index: number } | null;
  /** Video 1.5. */
  firstFrame?: string | null;
  lastFrame?: string | null;
}

export interface Family {
  id: string;
  kind: ImagineKind;
  name: string;
  /** Keterangan singkat di daftar model. */
  sub: string;
  ratios: string[];
  /** Rasio tambahan saat ada gambar referensi. */
  refRatios?: string[];
  defaults: ImagineOptions;
  maxPrompt: number;
  maxRefs: number;
  /** Batas durasi (video). */
  duration?: { min: number; max: number };
  resolutions?: Resolution[];
  modes?: boolean;
  pro?: boolean;
  audio?: boolean;
  frames?: boolean;
  /** Bisa memakai gambar Grok dari tugas sebelumnya lewat task_id. */
  taskRef?: boolean;
  /** Durasi yang boleh dipilih, jika model hanya menerima nilai tertentu (provider). */
  durations?: number[];
  /** Jumlah gambar per request (`n`) maksimal (provider). */
  maxCount?: number;
  /** Mata uang perkiraan biaya: kredit kie.ai atau Rupiah (Kenari). */
  currency: "credit" | "idr";
  /** Model dari provider chat yang terpasang (docs/BLUEPRINT.md 15.W.10). Tidak ada = kie.ai. */
  provider?: ProviderRef;
}

export interface ProviderRef {
  providerId: string;
  providerName: string;
  /** models.id */
  modelRef: string;
  modelId: string;
  media: ModelMedia;
}

export const VIDEO_RATE: Record<string, number> = { "480p": 2.4, "720p": 4.5, "1080p": 8 };

export const FAMILIES: Family[] = [
  {
    id: "grok-image",
    kind: "image",
    currency: "credit",
    name: "Grok Imagine",
    sub: "2 gambar per tugas · mode kualitas",
    ratios: ["2:3", "3:2", "1:1", "16:9", "9:16"],
    defaults: { aspectRatio: "2:3", pro: false },
    maxPrompt: 5000,
    maxRefs: 5,
    pro: true,
  },
  {
    id: "grok-image-2",
    kind: "image",
    currency: "credit",
    name: "Grok Imagine Image 2.0",
    sub: "Teks di gambar lebih rapi · edit dari 1–5 gambar",
    ratios: ["1:1", "2:3", "3:2", "16:9", "9:16"],
    refRatios: ["auto"],
    defaults: { aspectRatio: "1:1" },
    maxPrompt: 8000,
    maxRefs: 5,
  },
  {
    id: "grok-video-15",
    kind: "video",
    currency: "credit",
    name: "Grok Imagine Video 1.5",
    sub: "1–15 dtk · frame awal dan akhir",
    ratios: ["auto", "9:16", "16:9", "1:1", "3:4", "4:3", "2:3", "3:2"],
    defaults: { aspectRatio: "auto", duration: 8, resolution: "480p", audio: true, loop: false },
    maxPrompt: 4096,
    maxRefs: 1,
    duration: { min: 1, max: 15 },
    resolutions: ["480p", "720p", "1080p"],
    audio: true,
    frames: true,
  },
  {
    id: "grok-video",
    kind: "video",
    currency: "credit",
    name: "Grok Imagine",
    sub: "6–30 dtk · mode Spicy · bisa diperpanjang",
    ratios: ["9:16", "16:9", "1:1", "2:3", "3:2"],
    defaults: { aspectRatio: "9:16", duration: 6, resolution: "480p", mode: "normal" },
    maxPrompt: 5000,
    maxRefs: 7,
    duration: { min: 6, max: 30 },
    resolutions: ["480p", "720p", "1080p"],
    modes: true,
    taskRef: true,
  },
];

export const FAMILY: Record<string, Family> = Object.fromEntries(FAMILIES.map((f) => [f.id, f]));

/** `list` berisi model kie.ai ditambah model provider yang terdeteksi. */
export function familyOf(id: string | null | undefined, kind: ImagineKind, list: Family[] = FAMILIES): Family {
  const f = id ? list.find((x) => x.id === id) : undefined;
  return f && f.kind === kind ? f : list.find((x) => x.kind === kind) ?? FAMILIES.find((x) => x.kind === kind)!;
}

export function findFamily(id: string, list: Family[] = FAMILIES): Family | undefined {
  return list.find((x) => x.id === id) ?? FAMILY[id];
}

/** Nilai terdekat dari daftar. */
export function nearest(list: number[], v: number): number {
  return list.reduce((best, x) => (Math.abs(x - v) < Math.abs(best - v) ? x : best), list[0]);
}

/** Durasi maksimal: Grok Imagine hanya sampai 15 detik di 1080p. */
export function maxDuration(f: Family, o: ImagineOptions): number {
  if (!f.duration) return 0;
  return f.id === "grok-video" && o.resolution === "1080p" ? 15 : f.duration.max;
}

/** Menggabungkan pilihan tersimpan dengan bawaan model dan membuang nilai yang tidak berlaku. */
export function normalizeOptions(f: Family, saved: ImagineOptions | undefined, refCount = 0): ImagineOptions {
  const o: ImagineOptions = { ...f.defaults, ...(saved ?? {}) };
  const ratios = refCount && f.refRatios ? [...f.refRatios, ...f.ratios] : f.ratios;
  if (!o.aspectRatio || !ratios.includes(o.aspectRatio)) o.aspectRatio = f.defaults.aspectRatio;
  if (f.duration) {
    const d = Math.round(o.duration ?? f.defaults.duration ?? f.duration.min);
    o.duration = Math.min(maxDuration(f, o), Math.max(f.duration.min, d));
    if (f.durations?.length) o.duration = nearest(f.durations, o.duration);
  } else delete o.duration;
  if (!f.maxCount) delete o.count;
  else o.count = Math.min(f.maxCount, Math.max(1, Math.round(o.count ?? 1)));
  if (!f.resolutions) delete o.resolution;
  else if (!o.resolution || !f.resolutions.includes(o.resolution)) o.resolution = f.defaults.resolution;
  if (!f.modes) delete o.mode;
  if (!f.pro) delete o.pro;
  if (!f.audio) delete o.audio;
  if (!f.frames || f.provider) delete o.loop;
  return o;
}

/** Batas gambar referensi untuk pilihan saat ini (video hanya 1 di 1080p). */
export function refLimit(f: Family, o: ImagineOptions): number {
  if (f.provider) return f.maxRefs;
  return f.kind === "video" && o.resolution === "1080p" ? 1 : f.maxRefs;
}

/** Spicy tidak tersedia untuk gambar upload; tersedia untuk teks saja atau gambar Grok (task_id). */
export function spicyAllowed(refs: BuildRefs): boolean {
  return refs.urls.length === 0;
}

/** Harga per detik (video) atau per gambar dari `pricing_lines` provider, dalam Rupiah. */
export function providerUnitPrice(media: ModelMedia, resolution?: string): number | null {
  const unit = media.endpoints.includes("videos") ? "second" : "image";
  const lines = media.prices.filter((p) => p.unit === unit);
  const line = lines.find((p) => (p.variant ?? "").toLowerCase() === (resolution ?? "").toLowerCase()) ?? lines.find((p) => !p.variant) ?? (lines.length === 1 ? lines[0] : undefined);
  return line ? line.microIdr / 1_000_000 : null;
}

/** `null` = harga tidak diketahui (provider tanpa daftar harga). */
export function estimate(f: Family, o: ImagineOptions, refCount = 0): number | null {
  if (f.provider) {
    const unit = providerUnitPrice(f.provider.media, o.resolution);
    if (unit === null) return null;
    return Math.round(unit * (f.kind === "video" ? (o.duration ?? 0) : (o.count ?? 1)));
  }
  if (f.kind === "video") return round1(VIDEO_RATE[o.resolution ?? "480p"] * (o.duration ?? 0));
  if (f.id === "grok-image") return refCount ? 4 : o.pro ? 5 : 4;
  return 4;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export interface Built {
  model: string;
  input: Record<string, unknown>;
}

/** Input createTask. Melempar Error berisi pesan untuk pengguna jika kombinasi tidak valid. */
export function buildInput(f: Family, prompt: string, o: ImagineOptions, refs: BuildRefs): Built {
  const p = prompt.trim();
  const hasRefs = refs.urls.length > 0 || !!refs.task;
  if (p.length > f.maxPrompt) throw new Error(`Prompt terlalu panjang (maksimal ${f.maxPrompt.toLocaleString("id-ID")} karakter).`);
  if (refs.urls.length > refLimit(f, o)) throw new Error(`Model ini menerima paling banyak ${refLimit(f, o)} gambar referensi.`);

  switch (f.id) {
    case "grok-image":
      if (!p) throw new Error("Tulis prompt dulu.");
      if (refs.urls.length) return { model: "grok-imagine/image-to-image", input: { prompt: p, image_urls: refs.urls } };
      return { model: "grok-imagine/text-to-image", input: { prompt: p, aspect_ratio: o.aspectRatio, ...(o.pro ? { enable_pro: true } : {}) } };

    case "grok-image-2":
      if (!p) throw new Error("Tulis prompt dulu.");
      if (refs.urls.length) return { model: "grok-imagine-image-2-0/image-edit", input: { prompt: p, image_urls: refs.urls, aspect_ratio: o.aspectRatio } };
      return { model: "grok-imagine-image-2-0/text-to-image", input: { prompt: p, aspect_ratio: o.aspectRatio === "auto" ? "1:1" : o.aspectRatio } };

    case "grok-video": {
      const mode = o.mode === "spicy" && !spicyAllowed(refs) ? "normal" : (o.mode ?? "normal");
      if (!hasRefs) {
        if (!p) throw new Error("Tulis prompt dulu.");
        // text-to-video: duration bertipe number.
        return { model: "grok-imagine/text-to-video", input: { prompt: p, aspect_ratio: o.aspectRatio, mode, duration: o.duration, resolution: o.resolution } };
      }
      // image-to-video: duration bertipe string; aspect_ratio hanya berlaku untuk beberapa gambar.
      const input: Record<string, unknown> = { mode, duration: String(o.duration), resolution: o.resolution };
      if (p) input.prompt = p;
      if (refs.urls.length) {
        input.image_urls = refs.urls;
        if (refs.urls.length > 1) input.aspect_ratio = o.aspectRatio;
      } else if (refs.task) {
        input.task_id = refs.task.taskId;
        input.index = refs.task.index;
      }
      return { model: "grok-imagine/image-to-video", input };
    }

    case "grok-video-15": {
      if (!p) throw new Error("Tulis prompt dulu.");
      const input: Record<string, unknown> = { prompt: p, aspect_ratio: o.aspectRatio, resolution: o.resolution, duration: o.duration, enable_audio: o.audio !== false };
      if (refs.urls.length) input.image_urls = refs.urls;
      if (o.loop && refs.firstFrame) input.loop_url = refs.firstFrame;
      else {
        if (refs.firstFrame) input.first_frame_url = refs.firstFrame;
        if (refs.lastFrame) input.last_frame_url = refs.lastFrame;
      }
      return { model: "grok-imagine-video-1-5-preview", input };
    }
  }
  throw new Error("Model tidak dikenal.");
}

// ---- Aksi dari hasil sebelumnya ----

const GROK_VIDEO = ["grok-imagine/text-to-video", "grok-imagine/image-to-video"];

/** Perpanjang dan Upscale hanya menerima video Grok Imagine (text/image to video) yang berhasil. */
export function canExtend(job: ImagineJob): boolean {
  return job.state === "success" && GROK_VIDEO.includes(job.model) && job.options.resolution !== "1080p";
}

export function canUpscale(job: ImagineJob): boolean {
  return job.state === "success" && GROK_VIDEO.includes(job.model) && job.options.resolution !== "1080p";
}

/** Gambar Grok text to image bisa dianimasikan lewat task_id (mode Spicy tetap tersedia). */
export function isGrokT2I(job: ImagineJob): boolean {
  return job.model === "grok-imagine/text-to-image" && !!job.taskId;
}

export function buildExtend(source: ImagineJob, prompt: string, seconds: 6 | 10, at: number): Built {
  if (!source.taskId) throw new Error("Video sumber tidak punya taskId.");
  const p = prompt.trim();
  if (!p) throw new Error("Tulis prompt lanjutannya dulu.");
  return { model: "grok-imagine/extend", input: { task_id: source.taskId, prompt: p, extend_at: Math.max(2, Math.round(at)), extend_times: String(seconds) } };
}

export function extendEstimate(source: ImagineJob, seconds: 6 | 10): number {
  return round1(VIDEO_RATE[source.options.resolution ?? "480p"] * seconds);
}

export const UPSCALE_COST: Record<string, number> = { "480p>720p": 10, "720p>1080p": 20, "480p>1080p": 30 };

export function upscaleTargets(source: ImagineJob): Resolution[] {
  const from = source.options.resolution ?? "480p";
  return from === "480p" ? ["720p", "1080p"] : from === "720p" ? ["1080p"] : [];
}

export function buildUpscale(source: ImagineJob, to: Resolution): Built {
  if (!source.taskId) throw new Error("Video sumber tidak punya taskId.");
  return { model: "grok-imagine/upscale", input: { task_id: source.taskId, resolution: to } };
}

export function upscaleEstimate(source: ImagineJob, to: Resolution): number {
  return UPSCALE_COST[`${source.options.resolution ?? "480p"}>${to}`] ?? 0;
}

/** Ringkasan pengaturan: "9:16 · 8s · 480p". */
export function summary(f: Family, o: ImagineOptions): string {
  const parts = [o.aspectRatio === "auto" ? "Auto" : o.aspectRatio];
  if (f.provider && !f.ratios.length) parts.length = 0;
  if (f.kind === "video") parts.push(`${o.duration}s`, o.resolution);
  if (o.count && o.count > 1) parts.push(`${o.count} gambar`);
  if (o.mode && o.mode !== "normal") parts.push(o.mode === "spicy" ? "Spicy" : "Fun");
  if (o.pro) parts.push("Kualitas");
  return parts.filter(Boolean).join(" · ");
}

/** "19,2" */
export function fmtCredits(n: number | null | undefined): string {
  if (n === null || n === undefined) return "–";
  return n.toLocaleString("id-ID", { maximumFractionDigits: 1 });
}

/** "19,2 kredit" atau "Rp 1.250". */
export function fmtCost(n: number | null | undefined, currency: "credit" | "idr"): string {
  if (n === null || n === undefined) return currency === "idr" ? "harga belum diketahui" : "–";
  return currency === "idr" ? `Rp ${Math.round(n).toLocaleString("id-ID")}` : `${fmtCredits(n)} kredit`;
}

/** Nama family dari job lama (fallback ke nama model kie.ai). */
export function familyName(job: Pick<ImagineJob, "family" | "model" | "modelName">): string {
  if (job.modelName) return job.modelName;
  if (job.model === "grok-imagine/extend") return "Grok Imagine · perpanjang";
  if (job.model === "grok-imagine/upscale") return "Grok Imagine · upscale";
  return FAMILY[job.family]?.name ?? job.model;
}
