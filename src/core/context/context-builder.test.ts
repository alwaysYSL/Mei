import { describe, expect, it } from "vitest";
import type { Message } from "../db/types";
import { buildContext, estimateTokens, type ContextInput } from "./context-builder";

let n = 0;
function msg(role: Message["role"], content: string, extra: Partial<Message> = {}): Message {
  n++;
  return {
    id: `m${n}`, conversationId: "c", parentId: null, role, content, reasoning: null, status: "complete", error: null,
    finishReason: null, providerId: null, modelId: null, usage: null, createdAt: n, updatedAt: n, ...extra,
  };
}

const base: Omit<ContextInput, "path"> = {
  persona: "mei",
  userName: "",
  address: "Bos",
  globalInstructions: "",
  customInstructions: "",
  modelName: "GLM 4.7 Flash",
  providerName: "Kenari",
  contextLength: null,
  now: new Date("2026-12-15T10:00:00Z"),
};

describe("buildContext", () => {
  it("persona Mei menyebut sapaan, model, dan provider", () => {
    const { messages } = buildContext({ ...base, path: [msg("user", "Halo")] });
    expect(messages[0].role).toBe("system");
    expect(messages[0].content).toContain('Address the user as "Bos"');
    expect(messages[0].content).toContain("running on GLM 4.7 Flash via Kenari");
    expect(messages[0].content).toContain("Formatting:");
  });

  it("persona netral hanya berisi panduan format dan instruksi", () => {
    const { messages } = buildContext({ ...base, persona: "neutral", customInstructions: "Jawab singkat.", path: [msg("user", "Halo")] });
    expect(messages[0].content).not.toContain("You are Mei");
    expect(messages[0].content).toContain("Jawab singkat.");
  });

  it("membuang pesan error dan tidak mengirim reasoning", () => {
    const path = [msg("user", "a"), msg("assistant", "gagal", { status: "error" }), msg("user", "b"), msg("assistant", "jawab", { reasoning: "rahasia" }), msg("user", "c")];
    const { messages } = buildContext({ ...base, path });
    expect(messages.map((m) => String(m.content).replace(/^\[App context[\s\S]*?\[End of app context\]\n\n/, "")).slice(1)).toEqual(["a", "b", "jawab", "c"]);
    expect(JSON.stringify(messages)).not.toContain("rahasia");
  });

  it("memangkas pesan lama sesuai anggaran token, pesan terakhir selalu ikut", () => {
    const long = "x".repeat(3500 * 3); // ±3000 token
    const path = [msg("user", long), msg("assistant", long), msg("user", long), msg("assistant", long), msg("user", "terakhir")];
    const { messages, trimmed } = buildContext({ ...base, contextLength: 8000, path });
    expect(trimmed).toBe(true);
    expect(String(messages[messages.length - 1].content).endsWith("\n\nterakhir")).toBe(true);
    const total = messages.reduce((s, m) => s + estimateTokens(String(m.content)), 0);
    expect(total).toBeLessThan(8000);
  });

  it("prompt sistem dan riwayat sama persis antar-pesan (cache prompt); jam ada di pesan terakhir", () => {
    const p1 = [msg("user", "a"), msg("assistant", "b"), msg("user", "c")];
    const one = buildContext({ ...base, memory: "ingat 1", path: p1 }).messages;
    const two = buildContext({ ...base, memory: "ingat 2", now: new Date("2026-12-15T10:07:00Z"), path: [...p1, msg("assistant", "d"), msg("user", "e")] }).messages;
    expect(two[0].content).toBe(one[0].content);
    expect(String(one[0].content)).not.toContain("Current time");
    expect(two.slice(1, 3)).toEqual(one.slice(1, 3));
    expect(String(two[two.length - 1].content)).toContain("Current time");
    expect(String(two[two.length - 1].content)).toContain("ingat 2");
    expect(two[3].content).toBe("c");
  });

  it("tidak dipangkas jika muat", () => {
    expect(buildContext({ ...base, path: [msg("user", "a"), msg("assistant", "b"), msg("user", "c")] }).trimmed).toBe(false);
  });
});
