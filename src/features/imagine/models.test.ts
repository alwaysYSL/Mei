import { describe, expect, it } from "vitest";
import type { ImagineJob } from "../../core/db/types";
import { buildExtend, buildInput, canExtend, estimate, FAMILY, normalizeOptions, upscaleEstimate, upscaleTargets } from "./models";

const none = { urls: [] };

describe("buildInput", () => {
  it("nsfw_checker tidak pernah dikirim", () => {
    for (const f of Object.values(FAMILY)) {
      const o = normalizeOptions(f, undefined);
      const { input } = buildInput(f, "a cat", o, none);
      expect(input).not.toHaveProperty("nsfw_checker");
    }
  });

  it("Grok gambar: text to image, image to image dengan referensi", () => {
    const f = FAMILY["grok-image"];
    expect(buildInput(f, " a cat ", { aspectRatio: "3:2", pro: true }, none)).toEqual({ model: "grok-imagine/text-to-image", input: { prompt: "a cat", aspect_ratio: "3:2", enable_pro: true } });
    expect(buildInput(f, "a cat", { aspectRatio: "3:2" }, { urls: ["https://u/1.jpg"] })).toEqual({ model: "grok-imagine/image-to-image", input: { prompt: "a cat", image_urls: ["https://u/1.jpg"] } });
  });

  it("Image 2.0: edit dengan referensi tetap memakai rasio", () => {
    const f = FAMILY["grok-image-2"];
    expect(buildInput(f, "edit", { aspectRatio: "auto" }, { urls: ["https://u/1.jpg"] }).model).toBe("grok-imagine-image-2-0/image-edit");
    expect(buildInput(f, "new", { aspectRatio: "16:9" }, none)).toEqual({ model: "grok-imagine-image-2-0/text-to-image", input: { prompt: "new", aspect_ratio: "16:9" } });
  });

  it("Grok video: text to video, duration angka", () => {
    const f = FAMILY["grok-video"];
    const o = normalizeOptions(f, { duration: 10, resolution: "720p", mode: "spicy" });
    expect(buildInput(f, "run", o, none)).toEqual({ model: "grok-imagine/text-to-video", input: { prompt: "run", aspect_ratio: "9:16", mode: "spicy", duration: 10, resolution: "720p" } });
  });

  it("Grok video: gambar upload → tanpa Spicy, duration string", () => {
    const f = FAMILY["grok-video"];
    const o = normalizeOptions(f, { mode: "spicy" });
    const b = buildInput(f, "", o, { urls: ["https://u/1.jpg"] });
    expect(b.model).toBe("grok-imagine/image-to-video");
    expect(b.input).toEqual({ mode: "normal", duration: "6", resolution: "480p", image_urls: ["https://u/1.jpg"] });
  });

  it("Grok video: gambar Grok lewat task_id tetap Spicy", () => {
    const f = FAMILY["grok-video"];
    const o = normalizeOptions(f, { mode: "spicy" });
    const b = buildInput(f, "dance", o, { urls: [], task: { taskId: "t1", index: 1 } });
    expect(b.input).toMatchObject({ task_id: "t1", index: 1, mode: "spicy" });
    expect(b.input).not.toHaveProperty("image_urls");
  });

  it("Video 1.5: frame, loop, audio", () => {
    const f = FAMILY["grok-video-15"];
    const o = normalizeOptions(f, { audio: false });
    expect(buildInput(f, "p", o, { urls: [], firstFrame: "https://f", lastFrame: "https://l" }).input).toEqual({ prompt: "p", aspect_ratio: "auto", resolution: "480p", duration: 8, enable_audio: false, first_frame_url: "https://f", last_frame_url: "https://l" });
    const loop = buildInput(f, "p", { ...o, loop: true }, { urls: [], firstFrame: "https://f", lastFrame: "https://l" }).input;
    expect(loop.loop_url).toBe("https://f");
    expect(loop).not.toHaveProperty("first_frame_url");
  });

  it("validasi prompt dan batas referensi", () => {
    expect(() => buildInput(FAMILY["grok-image"], "  ", {}, none)).toThrow(/prompt/i);
    expect(() => buildInput(FAMILY["grok-video-15"], "p", normalizeOptions(FAMILY["grok-video-15"], undefined), { urls: ["a", "b"] })).toThrow(/paling banyak 1/);
    expect(() => buildInput(FAMILY["grok-video-15"], "x".repeat(5000), {}, none)).toThrow(/terlalu panjang/);
  });
});

describe("normalizeOptions", () => {
  it("Grok video 1080p maksimal 15 dtk; opsi model lain dibuang", () => {
    const o = normalizeOptions(FAMILY["grok-video"], { duration: 30, resolution: "1080p", pro: true });
    expect(o.duration).toBe(15);
    expect(o).not.toHaveProperty("pro");
  });

  it("Image 2.0: rasio auto hanya dengan referensi", () => {
    expect(normalizeOptions(FAMILY["grok-image-2"], { aspectRatio: "auto" }, 0).aspectRatio).toBe("1:1");
    expect(normalizeOptions(FAMILY["grok-image-2"], { aspectRatio: "auto" }, 1).aspectRatio).toBe("auto");
  });
});

describe("estimate", () => {
  it("sesuai harga kie.ai", () => {
    expect(estimate(FAMILY["grok-image"], { pro: false })).toBe(4);
    expect(estimate(FAMILY["grok-image"], { pro: true })).toBe(5);
    expect(estimate(FAMILY["grok-video-15"], { duration: 8, resolution: "480p" })).toBe(19.2);
    expect(estimate(FAMILY["grok-video"], { duration: 6, resolution: "720p" })).toBe(27);
    expect(estimate(FAMILY["grok-video"], { duration: 10, resolution: "1080p" })).toBe(80);
  });
});

describe("extend and upscale", () => {
  const job = { taskId: "t9", model: "grok-imagine/text-to-video", state: "success", options: { resolution: "480p", duration: 6 } } as unknown as ImagineJob;

  it("hanya untuk video Grok text/image to video yang berhasil", () => {
    expect(canExtend(job)).toBe(true);
    expect(canExtend({ ...job, model: "grok-imagine-video-1-5-preview" })).toBe(false);
    expect(canExtend({ ...job, state: "fail" })).toBe(false);
  });

  it("input perpanjang", () => {
    expect(buildExtend(job, "more", 10, 4)).toEqual({ model: "grok-imagine/extend", input: { task_id: "t9", prompt: "more", extend_at: 4, extend_times: "10" } });
  });

  it("target dan harga upscale", () => {
    expect(upscaleTargets(job)).toEqual(["720p", "1080p"]);
    expect(upscaleEstimate(job, "1080p")).toBe(30);
  });
});
