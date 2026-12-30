import { db, newId } from "../../core/db/db";
import { getSettings } from "../../core/db/repositories/settings";
import type { ImagineAction, ImagineJob, ImagineKind, ImagineOptions, ImagineOutput } from "../../core/db/types";
import { useLive } from "../../stores/live";
import { notifyImagineDone } from "../chat/background";
import type { Provider } from "../../core/db/types";
import { readApiKey } from "../../core/platform/secrets";
import { createTask, getCredits, getTask, KieError, kieMessage, readKieKey, retryable, tempDownloadUrl, uploadImage } from "./kie";
import { deleteOutput, fileName, mimeOf, saveOutput, saveOutputData } from "./media";
import type { Built, Family } from "./models";
import {
  authFor,
  createVideo,
  describeImageRequest,
  generateImages,
  getVideo,
  isCreator,
  providerFamily,
  providerRetryable,
  ProviderError,
  redact,
  videoBody,
  videoFailText,
  type PreparedRef,
} from "./provider";

// Menjalankan tugas Imagine (docs/BLUEPRINT.md 15.W). Mei tidak punya server, jadi hasil diambil
// dengan polling recordInfo (gratis, batas 10/detik per tugas) dengan jeda bertahap. taskId langsung
// disimpan: tugas tetap berjalan dan ditagih di kie.ai walau Mei ditutup, jadi saat Mei dibuka lagi
// pengecekan dilanjutkan. Hasil langsung diunduh ke HP karena kie.ai menghapusnya setelah 14 hari.

const POLL_S = [4, 3, 3, 5, 5, 8, 8, 10, 15];
/** Video bisa lebih dari 10 menit; setelah 2 jam tanpa hasil, Mei berhenti menunggu. */
const GIVE_UP_MS = 2 * 60 * 60 * 1000;
const CREATE_RETRIES = 3;

const TERMINAL = new Set(["success", "fail"]);
const tracking = new Set<string>();
const working = new Set<string>();

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function bump(id: string, on: boolean) {
  if (on) working.add(id);
  else working.delete(id);
  useLive.getState().setImagine(working.size);
}

export async function refreshCredits(): Promise<number | null> {
  try {
    const n = await getCredits();
    useLive.getState().setCredits(n);
    return n;
  } catch {
    return null;
  }
}

/** Gambar referensi di composer: file dari HP (diunggah saat membuat) atau gambar yang sudah online. */
export interface RefInput {
  blob?: Blob;
  url?: string;
  /** Sumber tampilan di HP (file hasil sebelumnya), untuk dibaca ulang sebagai file. */
  src?: string;
  task?: { taskId: string; index: number };
}

export interface SubmitRequest {
  family: string;
  kind: ImagineKind;
  action: ImagineAction;
  prompt: string;
  options: ImagineOptions;
  parentId?: string | null;
  estimate: number | null;
  refs: RefInput[];
  firstFrame?: RefInput | null;
  lastFrame?: RefInput | null;
  /** Membuat input dari URL referensi yang sudah diunggah (kie.ai). */
  build: (urls: { refs: string[]; task: RefInput["task"] | null; first: string | null; last: string | null }) => Built;
  /** Model dari provider chat yang terpasang (docs/BLUEPRINT.md 15.W.10); `build` tidak dipakai. */
  provider?: Family;
}

async function patch(id: string, p: Partial<ImagineJob>) {
  await db.imagine.update(id, { ...p, updatedAt: Date.now() });
}

async function fail(id: string, code: string | null, msg: string) {
  await patch(id, { state: "fail", failCode: code, failMsg: msg, completedAt: Date.now() });
}

async function upload(r: RefInput | null | undefined, name: string): Promise<string | null> {
  if (!r) return null;
  if (r.url) return r.url;
  if (!r.blob) return null;
  return uploadImage(r.blob, name);
}

async function withRetry<T>(fn: () => Promise<T>, canRetry: (e: unknown) => boolean = retryable): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= CREATE_RETRIES - 1 || !canRetry(e)) throw e;
      await sleep(2000 * 2 ** i * (0.7 + Math.random() * 0.6));
    }
  }
}

/** Membuat tugas baru. Kembali segera dengan id job; unggah dan pembuatan berjalan di latar. */
export async function submit(req: SubmitRequest): Promise<string> {
  const id = newId();
  const now = Date.now();
  await db.imagine.add({
    id,
    taskId: null,
    model: "",
    family: req.family,
    kind: req.kind,
    action: req.action,
    prompt: req.prompt.trim(),
    options: req.options,
    input: {},
    parentId: req.parentId ?? null,
    state: req.provider ? "generating" : "uploading",
    providerId: req.provider?.provider?.providerId ?? null,
    modelName: req.provider ? `${req.provider.name} · ${req.provider.provider?.providerName}` : undefined,
    failCode: null,
    failMsg: null,
    estimate: req.estimate,
    credits: null,
    outputs: [],
    createdAt: now,
    updatedAt: now,
    completedAt: null,
  });
  void (req.provider ? startProvider(id, req, req.provider) : start(id, req));
  return id;
}

// ---- Provider chat yang terpasang (Kenari dan sejenisnya) ----

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error ?? new Error("Gambar tidak terbaca."));
    r.readAsDataURL(blob);
  });
}

async function refBlob(r: RefInput): Promise<Blob> {
  if (r.blob) return r.blob;
  for (const u of [r.src, r.url]) {
    if (!u) continue;
    try {
      const res = await fetch(u);
      if (res.ok) return await res.blob();
    } catch {
      // Coba sumber berikutnya.
    }
  }
  throw new Error("Gambar referensi tidak bisa dibaca lagi. Pilih ulang gambarnya.");
}

async function prepare(r: RefInput): Promise<PreparedRef> {
  if (r.url && /^https:\/\//.test(r.url) && !r.blob) {
    // Hasil kie.ai bisa dipakai langsung (link publik); blob hanya dibaca jika dibutuhkan (edit gambar).
    return { url: r.url, blob: await refBlob(r).catch(() => new Blob()) };
  }
  const blob = await refBlob(r);
  return { blob, url: await blobToDataUrl(blob) };
}

/**
 * Frame awal/akhir video provider harus berupa URL yang langsung mengembalikan gambar (Kenari:
 * redirect tidak diikuti; data URL tidak disebut di dokumentasi). Jika kunci kie.ai ada, gambar dari
 * HP diunggah ke penyimpanan sementara kie.ai (gratis, 24 jam); jika tidak, data URL dicoba.
 */
async function frameUrl(p: PreparedRef | null, name: string): Promise<string | null> {
  if (!p) return null;
  if (/^https:\/\//.test(p.url)) return p.url;
  if (await readKieKey()) {
    try {
      return await uploadImage(p.blob, name);
    } catch {
      // Pakai data URL.
    }
  }
  return p.url;
}

async function providerAndKey(providerId: string): Promise<{ provider: Provider; key: string }> {
  const provider = await db.providers.get(providerId);
  if (!provider) throw new ProviderError(404, "Provider ini sudah dihapus.");
  const key = await readApiKey(provider.id);
  if (key.status !== "ok") throw new ProviderError(401, `API key ${provider.name} belum diisi.`);
  return { provider, key: key.value };
}

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

async function startProvider(id: string, req: SubmitRequest, f: Family) {
  bump(id, true);
  const ref = f.provider!;
  try {
    const { provider, key } = await providerAndKey(ref.providerId);
    const refs = await Promise.all(req.refs.map(prepare));
    if (req.kind === "image") {
      const d = describeImageRequest(f, req.prompt, req.options, refs.length);
      await patch(id, { model: ref.modelId, input: { endpoint: d.endpoint, ...d.body } });
      // Sinkron dan bisa beberapa menit. Tidak diulang otomatis: request yang terputus mungkin sudah ditagih.
      const res = await generateImages(provider, key, f, req.prompt, req.options, refs);
      if (!res.items.length) throw new ProviderError(502, `${provider.name} tidak mengembalikan gambar.`);
      const job = await db.imagine.get(id);
      if (!job) return;
      const { imagineGallery } = await getSettings();
      await patch(id, { state: "saving" });
      const outputs: ImagineOutput[] = [];
      for (const [i, it] of res.items.entries()) {
        const name = fileName(job.createdAt, i, it.mimeType, id);
        try {
          if (it.b64) {
            const saved = await saveOutputData(it.b64, name, it.mimeType, "image", imagineGallery);
            // Di HP isi gambar hanya ada di file; di browser (pengembangan) data URL disimpan untuk tampilan.
            outputs.push({ url: saved.uri ? "" : `data:${it.mimeType};base64,${it.b64}`, mimeType: it.mimeType, ...saved });
          } else if (it.url) {
            outputs.push({ url: it.url, mimeType: it.mimeType, ...(await saveOutput(it.url, name, it.mimeType, "image", imagineGallery, authFor(provider, it.url, key))) });
          }
        } catch (e) {
          outputs.push({ url: it.b64 ? `data:${it.mimeType};base64,${it.b64}` : (it.url ?? ""), mimeType: it.mimeType, uri: null, path: null, size: null, error: errText(e) });
        }
      }
      await patch(id, { outputs, state: "success", completedAt: Date.now() });
      bump(id, false);
      await finished(id);
      return;
    }
    const first = await frameUrl(req.firstFrame ? await prepare(req.firstFrame) : null, `first-${id.slice(0, 8)}.jpg`);
    const last = await frameUrl(req.lastFrame ? await prepare(req.lastFrame) : null, `last-${id.slice(0, 8)}.jpg`);
    // Tanpa input_images, gambar pertama menjadi frame awal dan butuh URL.
    const takesRefs = !!ref.media.maxReferenceImages && ref.media.maxReferenceImages > 0;
    const refUrls = takesRefs ? refs.map((r) => r.url) : refs.length ? [(await frameUrl(refs[0], `ref-${id.slice(0, 8)}.jpg`)) ?? refs[0].url] : [];
    const body = videoBody(f, req.prompt, req.options, refUrls, first, last);
    await patch(id, { model: ref.modelId, input: { endpoint: "/videos/generations", ...redact(body) } });
    const taskId = await withRetry(() => createVideo(provider, key, body), providerRetryable);
    await patch(id, { taskId });
    bump(id, false);
    void track(id);
  } catch (e) {
    bump(id, false);
    await fail(id, e instanceof ProviderError ? String(e.status) : null, errText(e));
    await finished(id);
  }
}

/** Polling video provider. True jika tugas berakhir di pemanggilan ini. */
async function pollProvider(id: string): Promise<boolean> {
  for (let i = 0; ; i++) {
    const job = await db.imagine.get(id);
    if (!job || TERMINAL.has(job.state)) return false;
    if (!job.taskId || !job.providerId) return (await fail(id, null, "Tugas tidak punya id video."), true);
    let ctx;
    try {
      ctx = await providerAndKey(job.providerId);
    } catch (e) {
      return (await fail(id, null, errText(e)), true);
    }
    if (job.state === "saving") return (await saveProviderVideo(id, ctx.provider, ctx.key), true);
    await sleep(POLL_S[Math.min(i, POLL_S.length - 1)] * 1000);
    if (Date.now() - job.createdAt > GIVE_UP_MS) return (await fail(id, "408", "Belum ada hasil setelah 2 jam. Cek riwayat di dashboard provider."), true);
    let v;
    try {
      v = await getVideo(ctx.provider, ctx.key, job.taskId);
    } catch (e) {
      // 429/503 dan jaringan: coba lagi. Selain itu tugas berakhir (Kenari: job hilang atau milik akun lain).
      if (providerRetryable(e)) continue;
      return (await fail(id, e instanceof ProviderError ? String(e.status) : null, errText(e)), true);
    }
    if (!(await db.imagine.get(id))) return false;
    if (v.status === "failed" || v.status === "expired") return (await fail(id, v.failureCode, videoFailText(v)), true);
    if (v.status === "done") {
      if (!v.url) return (await fail(id, null, "Video selesai tanpa link unduhan."), true);
      await patch(id, { state: "saving", outputs: [{ url: v.url, mimeType: "video/mp4", uri: null, path: null, size: null }] });
      return (await saveProviderVideo(id, ctx.provider, ctx.key), true);
    }
    if (job.state !== "generating") await patch(id, { state: "generating" });
  }
}

async function saveProviderVideo(id: string, provider: Provider, key: string) {
  const job = await db.imagine.get(id);
  if (!job) return;
  const { imagineGallery } = await getSettings();
  const outputs = [...job.outputs];
  for (const [i, o] of outputs.entries()) {
    if (o.uri || o.error) continue;
    try {
      outputs[i] = { ...o, ...(await saveOutput(o.url, fileName(job.createdAt, i, o.mimeType, job.taskId), o.mimeType, "video", imagineGallery, authFor(provider, o.url, key))) };
    } catch (e) {
      outputs[i] = { ...o, error: errText(e) };
    }
  }
  await patch(id, { outputs, state: "success", completedAt: Date.now() });
}

async function start(id: string, req: SubmitRequest) {
  bump(id, true);
  try {
    const refs: string[] = [];
    let task: RefInput["task"] | null = null;
    for (const [i, r] of req.refs.entries()) {
      // `task` hanya diisi pemanggil jika model memakai gambar Grok lewat task_id (tanpa upload).
      if (r.task) {
        task = r.task;
        continue;
      }
      const url = await withRetry(() => upload(r, `ref-${id.slice(0, 8)}-${i + 1}.jpg`));
      if (url) refs.push(url);
    }
    const first = await withRetry(() => upload(req.firstFrame, `first-${id.slice(0, 8)}.jpg`));
    const last = await withRetry(() => upload(req.lastFrame, `last-${id.slice(0, 8)}.jpg`));
    const built = req.build({ refs, task, first, last });
    await patch(id, { model: built.model, input: built.input });
    const taskId = await withRetry(() => createTask(built.model, built.input));
    await patch(id, { taskId, state: "waiting" });
    void refreshCredits();
    bump(id, false);
    void track(id);
  } catch (e) {
    bump(id, false);
    await fail(id, e instanceof KieError ? String(e.code) : null, e instanceof Error ? e.message : String(e));
    await finished(id);
  }
}

/** Mengecek tugas sampai selesai, lalu mengunduh hasilnya. Aman dipanggil berulang. */
export async function track(id: string) {
  if (tracking.has(id)) return;
  tracking.add(id);
  bump(id, true);
  let concluded = false;
  try {
    const job = await db.imagine.get(id);
    concluded = job?.providerId ? await pollProvider(id) : await poll(id);
  } finally {
    tracking.delete(id);
    bump(id, false);
    if (concluded) await finished(id);
  }
}

/** True jika tugas berakhir (berhasil atau gagal) di pemanggilan ini. */
async function poll(id: string): Promise<boolean> {
  for (let i = 0; ; i++) {
    const job = await db.imagine.get(id);
    if (!job || TERMINAL.has(job.state)) return false;
    if (!job.taskId) return (await fail(id, null, "Tugas tidak punya taskId."), true);
    if (job.state === "saving") return (await saveAll(id), true);
    await sleep(POLL_S[Math.min(i, POLL_S.length - 1)] * 1000);
    if (Date.now() - job.createdAt > GIVE_UP_MS) {
      return (await fail(id, "408", "Belum ada hasil setelah 2 jam. Cek riwayat di kie.ai/logs; tugas yang gagal tidak ditagih."), true);
    }
    let rec;
    try {
      rec = await getTask(job.taskId);
    } catch (e) {
      if (e instanceof KieError && !retryable(e)) {
        if (e.code === 422) return (await fail(id, "422", "Tugas tidak ditemukan di kie.ai."), true);
        if (e.code === 401) return (await fail(id, "401", kieMessage(401)), true);
      }
      continue;
    }
    if (!(await db.imagine.get(id))) return false;
    if (rec.state === "fail") {
      await patch(id, { credits: rec.credits ?? 0 });
      return (await fail(id, rec.failCode, failText(rec.failCode, rec.failMsg)), true);
    }
    if (rec.state === "success") {
      if (!rec.resultUrls.length) return (await fail(id, null, "Tugas selesai tanpa file hasil."), true);
      const outputs: ImagineOutput[] = rec.resultUrls.map((url) => ({ url, mimeType: mimeOf(url, job.kind), uri: null, path: null, size: null }));
      await patch(id, { state: "saving", outputs, credits: rec.credits });
      return (await saveAll(id), true);
    }
    if (rec.state !== job.state) await patch(id, { state: rec.state });
  }
}

/** Alasan gagal dari kie.ai. failCode 400 biasanya penolakan konten oleh penyedia model. */
export function failText(code: string | null, msg: string | null): string {
  const m = (msg ?? "").trim();
  if (code === "400") return m ? `Ditolak penyedia: ${m}` : "Ditolak penyedia model. Tidak ada kredit terpakai.";
  if (code === "408") return "Waktu pembuatan habis. Tidak ada kredit terpakai; coba lagi.";
  if (code === "500") return m || "Server kie.ai sedang bermasalah. Tidak ada kredit terpakai; coba lagi.";
  return m || "Pembuatan gagal. Tidak ada kredit terpakai.";
}

async function saveAll(id: string) {
  const job = await db.imagine.get(id);
  if (!job) return;
  const { imagineGallery } = await getSettings();
  const outputs = [...job.outputs];
  for (const [i, o] of outputs.entries()) {
    if (o.uri || o.error) continue;
    const name = fileName(job.createdAt, i, o.mimeType, job.taskId);
    try {
      outputs[i] = { ...o, ...(await saveOutput(o.url, name, o.mimeType, job.kind, imagineGallery)) };
    } catch {
      try {
        const temp = await tempDownloadUrl(o.url);
        outputs[i] = { ...o, ...(await saveOutput(temp, name, o.mimeType, job.kind, imagineGallery)) };
      } catch (e) {
        outputs[i] = { ...o, error: e instanceof Error ? e.message : String(e) };
      }
    }
    await patch(id, { outputs });
  }
  await patch(id, { state: "success", completedAt: Date.now() });
  void refreshCredits();
}

async function finished(id: string) {
  const job = await db.imagine.get(id);
  if (!job || !TERMINAL.has(job.state)) return;
  const { imagineNotify } = await getSettings();
  if (imagineNotify) await notifyImagineDone(job);
}

/** Dipasang sekali saat aplikasi dibuka: melanjutkan tugas yang belum selesai. */
export function installImagine(): () => void {
  let alive = true;
  void (async () => {
    const open = await db.imagine.where("state").anyOf(["uploading", "waiting", "queuing", "generating", "saving"]).toArray();
    for (const j of open) {
      if (!alive) return;
      // Gambar yang belum terunggah hanya ada di memori; tugasnya belum dibuat dan tidak ditagih.
      if (j.providerId && !j.taskId) {
        // Gambar provider dibuat dalam satu request; jika Mei tertutup di tengahnya, hasilnya hilang.
        await fail(j.id, null, j.kind === "image" ? "Mei tertutup sebelum gambar diterima. Biayanya mungkin sudah terpotong; cek pemakaian di dashboard provider." : "Terputus sebelum video dibuat.");
      } else if (j.state === "uploading" && !j.taskId) await fail(j.id, null, "Terputus sebelum tugas dibuat. Tidak ada kredit terpakai.");
      else void track(j.id);
    }
  })();
  return () => {
    alive = false;
  };
}

/** Membuat ulang tugas yang gagal dengan input yang sama. */
export async function retryJob(job: ImagineJob): Promise<string | null> {
  if (!job.model || !Object.keys(job.input).length) return null;
  if (job.providerId) {
    // Model provider: dibuat ulang dari prompt dan pengaturan; tidak bisa jika memakai gambar referensi.
    if (!canRetry(job)) return null;
    const f = await familyFor(job);
    if (!f) return null;
    return submit({ family: job.family, kind: job.kind, action: job.action, prompt: job.prompt, options: job.options, parentId: job.parentId, estimate: job.estimate, refs: [], build: () => ({ model: "", input: {} }), provider: f });
  }
  return submit({
    family: job.family,
    kind: job.kind,
    action: job.action,
    prompt: job.prompt,
    options: job.options,
    parentId: job.parentId,
    estimate: job.estimate,
    refs: [],
    build: () => ({ model: job.model, input: job.input }),
  });
}

/** Menghapus dari riwayat Mei beserta file di galeri atau folder Mei. */
export async function deleteJob(job: ImagineJob) {
  for (const o of job.outputs) await deleteOutput(o);
  await db.imagine.delete(job.id);
}

/** Model provider di riwayat masih bisa dipakai untuk membuat ulang. */
export async function familyFor(job: ImagineJob): Promise<Family | null> {
  const ref = job.family.startsWith("p:") ? job.family.slice(2) : null;
  if (!ref) return null;
  const [model, provider] = await Promise.all([db.models.get(ref), job.providerId ? db.providers.get(job.providerId) : undefined]);
  if (!model || !provider || !provider.enabled || !model.available || !isCreator(model.media)) return null;
  return providerFamily(model, provider);
}

export function canRetry(job: ImagineJob): boolean {
  if (!job.model || !Object.keys(job.input).length) return false;
  if (!job.providerId) return true;
  const raw = JSON.stringify(job.input);
  return !/"image"|image_url|input_images|end_image_url/.test(raw);
}
