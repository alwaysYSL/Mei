import { CapacitorHttp } from "@capacitor/core";
import { ApiError, listModels, streamChat } from "../../core/api/client";
import { joinUrl, lacksVersionSegment } from "../../core/api/url";
import type { ConnectionCheck, ProviderOptions, ProviderPreset } from "../../core/db/types";
import { isNative } from "../../core/platform";
import { mapModels } from "../models/mappers";

// Uji koneksi tiga langkah (docs/BLUEPRINT.md 4.D):
// 1. GET /models untuk URL dan CORS. Jika fetch gagal tetapi CapacitorHttp berhasil, penyebabnya CORS.
// 2. API key diterima.
// 3. Streaming berjalan di WebView. Langkah 2 dan 3 memakai satu request kecil (1 kuota).

export type StepState = "idle" | "running" | "ok" | "warn" | "error" | "skipped";

export interface TestProgress {
  models: { state: StepState; detail?: string };
  auth: { state: StepState; detail?: string };
  stream: { state: StepState; detail?: string };
}

export const INITIAL_PROGRESS: TestProgress = {
  models: { state: "idle" },
  auth: { state: "idle" },
  stream: { state: "idle" },
};

export async function testConnection(
  input: { baseUrl: string; apiKey: string; preset: ProviderPreset; options: ProviderOptions },
  onProgress: (p: TestProgress) => void,
): Promise<ConnectionCheck> {
  const p: TestProgress = structuredClone(INITIAL_PROGRESS);
  const emit = () => onProgress(structuredClone(p));
  const check: ConnectionCheck = { at: Date.now(), models: "error", auth: "skipped", stream: "skipped" };

  // Langkah 1
  p.models = { state: "running" };
  emit();
  let modelId: string | null = null;
  try {
    const raw = await listModels(input.baseUrl, input.apiKey || undefined);
    const models = mapModels(input.preset, raw, "test");
    const free = models.filter((m) => m.pricing?.free);
    modelId = (free[0] ?? models[0])?.modelId ?? null;
    p.models = { state: models.length ? "ok" : "warn", detail: models.length ? `${models.length} model, ${free.length} gratis` : "Daftar model kosong" };
    check.models = "ok";
  } catch (e) {
    const err = e instanceof ApiError ? e.error : null;
    let detail = err?.message || "Gagal terhubung";
    if (err?.status === 404 && lacksVersionSegment(input.baseUrl)) detail = "Tidak ditemukan. Coba tambahkan /v1 di akhir URL.";
    else if (err?.code === "auth") detail = "API key ditolak saat mengambil daftar model.";
    else if (err?.code === "network" && isNative) {
      // Bandingkan dengan CapacitorHttp yang tidak terikat CORS.
      try {
        const res = await CapacitorHttp.get({ url: joinUrl(input.baseUrl, "/models"), headers: input.apiKey ? { Authorization: `Bearer ${input.apiKey}` } : {} });
        if (res.status < 400) {
          detail = "Gateway memblokir akses dari aplikasi (CORS). Chat streaming tidak akan berjalan.";
          check.models = "cors";
        }
      } catch {
        // Tetap "gagal terhubung".
      }
    }
    p.models = { state: "error", detail };
    check.message = detail;
    emit();
    return check;
  }
  emit();

  if (!input.apiKey) {
    p.auth = { state: "skipped", detail: "API key belum diisi" };
    p.stream = { state: "skipped" };
    emit();
    return check;
  }
  if (!modelId) {
    p.auth = { state: "skipped", detail: "Tidak ada model untuk diuji" };
    p.stream = { state: "skipped" };
    emit();
    return check;
  }

  // Langkah 2 dan 3
  p.auth = { state: "running" };
  p.stream = { state: "running" };
  emit();
  const controller = new AbortController();
  try {
    for await (const ev of streamChat({
      baseUrl: input.baseUrl,
      apiKey: input.apiKey,
      body: { model: modelId, messages: [{ role: "user", content: "Balas dengan satu kata: siap" }], stream: true },
      signal: controller.signal,
      firstByteTimeoutMs: 30_000,
    })) {
      if (ev.type === "text" || ev.type === "reasoning" || ev.type === "finish") {
        controller.abort();
        break;
      }
    }
    p.auth = { state: "ok" };
    p.stream = { state: "ok", detail: `Diuji dengan ${modelId}` };
    check.auth = "ok";
    check.stream = "ok";
  } catch (e) {
    if ((e as Error).name === "AbortError") {
      p.auth = { state: "ok" };
      p.stream = { state: "ok", detail: `Diuji dengan ${modelId}` };
      check.auth = "ok";
      check.stream = "ok";
    } else {
      const err = e instanceof ApiError ? e.error : null;
      if (err?.code === "auth") {
        p.auth = { state: "error", detail: "API key ditolak" };
        p.stream = { state: "skipped" };
        check.auth = "error";
      } else if (err?.code === "rate_limit") {
        p.auth = { state: "ok" };
        p.stream = { state: "warn", detail: "Kuota model gratis sedang habis. Coba lagi sebentar lagi." };
        check.auth = "ok";
      } else if (err?.code === "credit") {
        p.auth = { state: "ok" };
        p.stream = { state: "warn", detail: "Kredit habis untuk model uji" };
        check.auth = "ok";
      } else {
        p.auth = { state: "warn", detail: "Belum bisa dipastikan" };
        p.stream = { state: "error", detail: err?.message || String((e as Error)?.message ?? e) };
        check.stream = "error";
      }
      check.message = p.stream.detail ?? p.auth.detail;
    }
  }
  emit();
  return check;
}
