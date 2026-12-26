import { describe, expect, it } from "vitest";
import { errorLine, excerpt } from "./ci";

describe("errorLine", () => {
  it("melewati kata error biasa di awal log dan memilih error di langkah yang gagal", () => {
    const lines = [
      "##[group]Run actions/setup-node@v4",
      "continue-on-error: false",
      "##[endgroup]",
      "##[group]Run npm test",
      "> vitest --run",
      " FAIL  src/a.test.ts > hitung",
      "AssertionError: expected 2 to be 3",
      "##[error]Process completed with exit code 1.",
    ];
    expect(errorLine(lines)).toBe(5);
  });

  it("memakai ##[error] yang bukan baris exit jika ada", () => {
    const lines = ["error: kata biasa", "##[group]Run tsc", "##[error]src/x.ts(3,1): error TS2322: Type", "##[error]Process completed with exit code 2."];
    expect(errorLine(lines)).toBe(2);
  });

  it("jatuh ke baris exit jika tidak ada pesan error yang jelas", () => {
    const lines = ["##[group]Run ./build.sh", "membangun...", "##[error]Process completed with exit code 1."];
    expect(errorLine(lines)).toBe(2);
  });
});

describe("excerpt", () => {
  it("menyertakan baris sebelum error", () => {
    const lines = [...Array.from({ length: 300 }, (_, i) => `baris ${i}`), "##[group]Run npm test", "npm ERR! test failed", "##[error]Process completed with exit code 1."];
    const out = excerpt(lines);
    expect(out).toContain("npm ERR! test failed");
    expect(out).toContain("earlier lines");
  });
});
