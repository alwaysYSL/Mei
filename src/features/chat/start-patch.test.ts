import { describe, expect, it } from "vitest";
import { startPatch } from "./start-patch";

describe("startPatch", () => {
  it("jawaban baru mulai tanpa langkah dan sumber lama", () => {
    expect(startPatch("fresh", false, null)).toEqual({ contextTrimmed: false, toolSteps: [], sources: [], workStop: null, ghNote: null });
  });

  it("Lanjutkan jawaban terpotong tidak menghapus langkah alat, sumber, atau catatan GitHub", () => {
    const p = startPatch("continue", true, "model");
    expect(p).toEqual({ contextTrimmed: true, workStop: null });
    expect(p).not.toHaveProperty("toolSteps");
    expect(p).not.toHaveProperty("sources");
    expect(p).not.toHaveProperty("ghNote");
  });

  it("Lanjutkan setelah batas putaran juga mempertahankannya", () => {
    expect(startPatch("resume", false, null)).toEqual({ contextTrimmed: false, workStop: null });
  });
});
