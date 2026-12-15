import { describe, expect, it } from "vitest";
import { joinUrl, lacksVersionSegment, normalizeBaseUrl } from "./url";

describe("normalizeBaseUrl", () => {
  it.each([
    ["https://kenari.id/v1", "https://kenari.id/v1"],
    ["  https://kenari.id/v1/  ", "https://kenari.id/v1"],
    ["https://kenari.id/v1/chat/completions", "https://kenari.id/v1"],
    ["https://kenari.id/v1/models", "https://kenari.id/v1"],
    ["kenari.id/v1", "https://kenari.id/v1"],
    ["https://openrouter.ai/api/v1", "https://openrouter.ai/api/v1"],
    ["http://localhost:11434/v1", "http://localhost:11434/v1"],
  ])("%s → %s", (input, expected) => {
    expect(normalizeBaseUrl(input)).toEqual({ ok: true, url: expected });
  });

  it("menolak http selain localhost", () => {
    expect(normalizeBaseUrl("http://example.com/v1").ok).toBe(false);
  });

  it("menolak kredensial di URL dan input kosong", () => {
    expect(normalizeBaseUrl("https://user:pass@example.com/v1").ok).toBe(false);
    expect(normalizeBaseUrl("   ").ok).toBe(false);
  });
});

describe("joinUrl dan lacksVersionSegment", () => {
  it("tidak menghasilkan garis miring ganda", () => {
    expect(joinUrl("https://kenari.id/v1/", "/chat/completions")).toBe("https://kenari.id/v1/chat/completions");
  });

  it("mendeteksi URL tanpa /v1", () => {
    expect(lacksVersionSegment("https://example.com")).toBe(true);
    expect(lacksVersionSegment("https://kenari.id/v1")).toBe(false);
    expect(lacksVersionSegment("https://api.example.com/v1beta/openai")).toBe(false);
  });
});
