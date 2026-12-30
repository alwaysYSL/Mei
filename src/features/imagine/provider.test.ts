import { describe, expect, it } from "vitest";
import type { Model, Provider } from "../../core/db/types";
import { isMediaOnly, mapKenari } from "../models/mappers";
import { estimate, normalizeOptions } from "./models";
import { multipart, parseImages, parseVideoJob, providerFamily, providerMessage, redact, videoBody } from "./provider";

// Contoh entri dari GET https://kenari.id/v1/models (30 Desember 2026).
const RAW = {
  data: [
    { id: "gpt-image-2", name: "GPT Image 2", endpoints: ["images"], modalities: { input: ["text", "image"], output: ["image"] }, image_max_count: 4, pricing_lines: [{ billable: "output_image", endpoint: "images", micro_idr: 125000000, unit: "image", variant: null }] },
    { id: "grok-imagine-image", name: "Grok Imagine Image", endpoints: ["images"], modalities: { input: ["text"], output: ["image"] }, image_max_count: 4, pricing_lines: [{ billable: "output_image", endpoint: "images", micro_idr: 300000000, unit: "image", variant: null }] },
    {
      id: "seedance-2.0-mini",
      name: "Seedance 2.0 Mini",
      endpoints: ["videos"],
      modalities: { input: ["text", "image"], output: ["video"] },
      max_reference_images: 9,
      video_aspects: ["16:9", "9:16", "1:1"],
      video_durations: [5, 4, 6, 7, 8],
      video_resolutions: ["480p", "720p"],
      pricing_lines: [
        { billable: "output_video", endpoint: "videos", micro_idr: 400000000, unit: "second", variant: "480p" },
        { billable: "output_video", endpoint: "videos", micro_idr: 900000000, unit: "second", variant: "720p" },
      ],
    },
    { id: "pixverse-v6", name: "PixVerse V6", endpoints: ["videos"], modalities: { input: ["text", "image"], output: ["video"] }, max_reference_images: 0, video_durations: [5, 1, 2], video_resolutions: ["720p"], video_extensions: true, pricing_lines: [] },
    { id: "lipsync", name: "Lipsync", endpoints: ["videos"], modalities: { input: ["video", "audio"], output: ["video"] }, video_operation: "lipsync" },
    { id: "glm-5", name: "GLM 5", endpoints: ["chat"], modalities: { input: ["text"], output: ["text"] } },
  ],
};

const kenari = { id: "kn", name: "Kenari", preset: "kenari", baseUrl: "https://kenari.id/v1", enabled: true } as Provider;
const models = mapKenari(RAW, "kn");
const byId = (id: string) => models.find((m) => m.modelId === id) as Model;

describe("deteksi model gambar dan video", () => {
  it("membaca endpoints, batas video, dan harga", () => {
    const v = byId("seedance-2.0-mini").media!;
    expect(v.endpoints).toEqual(["videos"]);
    expect(v.videoDurations).toEqual([5, 4, 6, 7, 8]);
    expect(v.maxReferenceImages).toBe(9);
    expect(v.prices).toEqual([
      { unit: "second", variant: "480p", microIdr: 400000000 },
      { unit: "second", variant: "720p", microIdr: 900000000 },
    ]);
    expect(byId("glm-5").media).toEqual({ endpoints: ["chat"], imageInput: null, prices: [] });
  });

  it("model gambar/video tidak tampil di pemilih model chat", () => {
    expect(isMediaOnly(byId("gpt-image-2"))).toBe(true);
    expect(isMediaOnly(byId("glm-5"))).toBe(false);
  });

  it("model operasi (lipsync) dan model chat tidak menjadi pilihan Imagine", () => {
    expect(providerFamily(byId("lipsync"), kenari)).toBeNull();
    expect(providerFamily(byId("glm-5"), kenari)).toBeNull();
  });

  it("pilihan gambar: edit hanya jika menerima gambar, jumlah dari image_max_count", () => {
    const g = providerFamily(byId("gpt-image-2"), kenari)!;
    expect(g).toMatchObject({ id: "p:kn::gpt-image-2", kind: "image", currency: "idr", maxRefs: 5, maxCount: 4 });
    expect(providerFamily(byId("grok-imagine-image"), kenari)!.maxRefs).toBe(0);
    expect(estimate(g, normalizeOptions(g, { count: 3 }))).toBe(375);
  });

  it("pilihan video: durasi dan resolusi dari daftar, harga per detik per resolusi", () => {
    const v = providerFamily(byId("seedance-2.0-mini"), kenari)!;
    const o = normalizeOptions(v, { duration: 10, resolution: "720p" });
    expect(o.duration).toBe(8);
    expect(estimate(v, o)).toBe(7200);
    expect(normalizeOptions(v, undefined)).toMatchObject({ duration: 5, resolution: "480p", aspectRatio: "16:9" });
  });
});

describe("request video", () => {
  it("referensi ke input_images jika model menerimanya", () => {
    const v = providerFamily(byId("seedance-2.0-mini"), kenari)!;
    const b = videoBody(v, " kucing ", { duration: 5, resolution: "480p", aspectRatio: "9:16" }, ["data:image/jpeg;base64,AAA"], null, null);
    expect(b).toEqual({ model: "seedance-2.0-mini", prompt: "kucing", duration: 5, resolution: "480p", aspect_ratio: "9:16", input_images: ["data:image/jpeg;base64,AAA"] });
    expect(redact(b).input_images).toEqual(["(gambar dari HP)"]);
  });

  it("model tanpa referensi: gambar pertama menjadi frame awal", () => {
    const v = providerFamily(byId("pixverse-v6"), kenari)!;
    const b = videoBody(v, "p", { duration: 5 }, ["https://x/a.jpg"], null, "https://x/z.jpg");
    expect(b.image_url).toBe("https://x/a.jpg");
    expect(b.end_image_url).toBe("https://x/z.jpg");
    expect(b).not.toHaveProperty("input_images");
  });

  it("status job", () => {
    expect(parseVideoJob({ status: "done", url: "https://kenari.id/v1/videos/1/content" })).toEqual({ status: "done", url: "https://kenari.id/v1/videos/1/content", failureCode: null, failureReason: null });
    expect(parseVideoJob({ status: "failed", failure_code: "content_policy", failure_reason: "Ditolak" }).failureCode).toBe("content_policy");
    expect(parseVideoJob({}).status).toBe("rendering");
  });
});

describe("balasan gambar", () => {
  it("b64_json, data URL, dan link", () => {
    expect(parseImages({ data: [{ b64_json: "QUJD" }], output_format: "jpeg" }).items).toEqual([{ b64: "QUJD", mimeType: "image/jpeg" }]);
    expect(parseImages({ data: [{ url: "data:image/webp;base64,QUJD" }] }).items).toEqual([{ b64: "QUJD", mimeType: "image/webp" }]);
    expect(parseImages({ data: [{ url: "https://cdn/x.png" }] }).items).toEqual([{ url: "https://cdn/x.png", mimeType: "image/png" }]);
  });

  it("pesan error", () => {
    expect(providerMessage(400, '{"error":{"code":"request_blocked","message":"blocked"}}', "Kenari").message).toMatch(/Ditolak aturan konten/);
    expect(providerMessage(402, '{"error":{"code":"insufficient_balance","message":"x"}}', "Kenari").message).toBe("Saldo Kenari tidak cukup.");
  });

  it("multipart berisi field dan file", async () => {
    const { body, contentType } = await multipart({ model: "gpt-image-2", prompt: "hai" }, [{ name: "image", blob: new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }), filename: "a.png" }]);
    const text = new TextDecoder().decode(body);
    const boundary = contentType.split("boundary=")[1];
    expect(text).toContain(`--${boundary}\r\nContent-Disposition: form-data; name="model"\r\n\r\ngpt-image-2\r\n`);
    expect(text).toContain('name="image"; filename="a.png"\r\nContent-Type: image/png');
    expect(text.endsWith(`--${boundary}--\r\n`)).toBe(true);
  });
});
