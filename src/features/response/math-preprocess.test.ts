import { describe, expect, it } from "vitest";
import { preprocessMarkdown } from "./math-preprocess";

describe("preprocessMarkdown", () => {
  it("mengubah delimiter LaTeX", () => {
    expect(preprocessMarkdown("a \\(x^2\\) b \\[y\\]")).toBe("a $x^2$ b $$y$$");
  });

  it("tidak menyentuh inline code dan code block", () => {
    const src = "`\\(keep\\)` dan\n```\n\\[keep\\] $25\n```";
    expect(preprocessMarkdown(src)).toBe(src);
  });

  it.each([
    ["sekitar $25 dan VIP $50.", "sekitar \\$25 dan VIP \\$50."],
    ["Total $1.500,00. Lalu", "Total \\$1.500,00. Lalu"],
    ["($30) atau $3x$", "(\\$30) atau $3x$"],
    ["\\$10 sudah escape", "\\$10 sudah escape"],
  ])("melindungi $ mata uang: %s", (input, out) => {
    expect(preprocessMarkdown(input)).toBe(out);
  });

  it("rumus dengan $ tetap rumus", () => {
    expect(preprocessMarkdown("$\\theta$ = sudut, $5$ dan $2^n$")).toBe("$\\theta$ = sudut, $5$ dan $2^n$");
  });

  it("fence empat backtick dan inline code dua backtick tetap utuh", () => {
    const src = "````md\n```\n$25 \\(x\\)\n```\n````\nlalu ``a ` $5 b`` dan $10";
    expect(preprocessMarkdown(src)).toBe("````md\n```\n$25 \\(x\\)\n```\n````\nlalu ``a ` $5 b`` dan \\$10");
  });

  it("code block yang belum ditutup (streaming) tidak diproses", () => {
    expect(preprocessMarkdown("teks\n```py\nharga = \"$25\"")).toBe("teks\n```py\nharga = \"$25\"");
  });

  it("\\[ \\] di baris sendiri menjadi blok rumus", () => {
    expect(preprocessMarkdown("Rumus:\n\\[ \\int_0^1 x\\,dx \\]\nselesai")).toBe("Rumus:\n$$\n\\int_0^1 x\\,dx\n$$\nselesai");
  });
});
