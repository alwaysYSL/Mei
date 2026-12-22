import { describe, expect, it } from "vitest";
import type { Message } from "../db/types";
import type { WireMessage } from "../api/request-builder";
import { buildContext, estimateTokens, replayWindow, type ContextInput } from "./context-builder";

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

  it("prompt sistem sama persis antar-pesan dan antar-hari; jam, tanggal, dan jumlah gambar ada di blok konteks", () => {
    const p1 = [msg("user", "a")];
    const one = buildContext({ ...base, memory: "ingat 1", path: p1 }).messages;
    const two = buildContext({
      ...base,
      memory: "ingat 2",
      now: new Date("2026-12-16T10:07:00Z"),
      attachments: new Map([["x", [{ kind: "image", name: "a.png", n: 1, dataUrl: null }]]]),
      path: [...p1, msg("assistant", "b"), msg("user", "c")],
    }).messages;
    expect(two[0].content).toBe(one[0].content);
    expect(String(one[0].content)).not.toContain("Current time");
    expect(String(one[0].content)).not.toContain("Desember");
    const last = String(two[two.length - 1].content);
    expect(last).toContain("Current time");
    expect(last).toContain("ingat 2");
    expect(last).toContain("Images attached in this chat: 1");
  });

  it("permintaan pertama pesan baru adalah lanjutan persis dari permintaan terakhir pesan sebelumnya (cache prompt)", () => {
    const u1 = msg("user", "Lihat repo");
    const first = buildContext({ ...base, memory: "ingat 1", path: [u1] });
    // Putaran alat jawaban pertama, seperti yang dikirim di permintaan terakhirnya.
    const work: WireMessage[] = [
      { role: "assistant", content: "Saya buka dulu.", tool_calls: [{ id: "call_1", type: "function", function: { name: "gh_read", arguments: '{"path":"a.md"}' } }] },
      { role: "tool", tool_call_id: "call_1", content: "isi a.md" },
    ];
    const lastRequest = [...first.messages, ...work];
    const a1 = msg("assistant", "Jawaban pertama.");
    const second = buildContext({
      ...base,
      memory: "ingat 2",
      now: new Date("2026-12-15T10:07:00Z"),
      path: [u1, a1, msg("user", "Bahas episode 2")],
      sentContexts: new Map([[u1.id, first.appContext]]),
      replay: new Map([[a1.id, { work, answerFrom: 0 }]]),
    }).messages;
    expect(second.slice(0, lastRequest.length)).toEqual(lastRequest);
    expect(second[lastRequest.length]).toEqual({ role: "assistant", content: "Jawaban pertama." });
    expect(String(second[second.length - 1].content)).toContain("ingat 2");
  });

  it("tanpa catatan kirim, riwayat dikirim polos seperti sebelumnya", () => {
    const p1 = [msg("user", "a"), msg("assistant", "b"), msg("user", "c")];
    const two = buildContext({ ...base, path: [...p1, msg("assistant", "d"), msg("user", "e")] }).messages;
    expect(two[1].content).toBe("a");
    expect(two[3].content).toBe("c");
  });

  it("jendela percakapan alat hanya bertambah di belakang, dan dikosongkan sebagian sekaligus saat penuh", () => {
    const items = [10, 10, 10, 10, 10, 10].map((tokens, i) => ({ id: `a${i}`, tokens }));
    const sizes: string[][] = [];
    for (let k = 1; k <= items.length; k++) sizes.push([...replayWindow(items.slice(0, k), 35)]);
    expect(sizes[2]).toEqual(["a0", "a1", "a2"]);
    // a3 membuat total 40 > 35: yang terlama keluar sampai tersisa ≤ 17,5.
    expect(sizes[3]).toEqual(["a3"]);
    expect(sizes[4]).toEqual(["a3", "a4"]);
    expect(replayWindow([{ id: "besar", tokens: 99 }], 35).size).toBe(0);
  });

  it("tidak dipangkas jika muat", () => {
    expect(buildContext({ ...base, path: [msg("user", "a"), msg("assistant", "b"), msg("user", "c")] }).trimmed).toBe(false);
  });
});
