import { describe, expect, it } from "vitest";
import type { Message } from "../db/types";
import type { WireMessage } from "../api/request-builder";
import { buildContext, estimateTokens, replayPlan, replayWindow, type ContextInput } from "./context-builder";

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

  it("jawaban yang lebih besar dari separuh batas dilewati tanpa mengosongkan jendela", () => {
    const w = replayWindow([{ id: "a", tokens: 10 }, { id: "besar", tokens: 30 }, { id: "b", tokens: 10 }], 35);
    expect([...w]).toEqual(["a", "b"]);
  });

  it("rencana kirim ulang: berhenti setelah jeda panjang, hanya model yang sama, dan menandai catatan yang boleh dihapus", () => {
    const min = 60_000;
    const path = [
      { id: "u1", role: "user" as const, createdAt: 0 },
      { id: "a1", role: "assistant" as const, createdAt: 1 * min },
      { id: "u2", role: "user" as const, createdAt: 5 * min },
      { id: "a2", role: "assistant" as const, createdAt: 6 * min },
      // Jeda 2 jam: cache provider kemungkinan sudah kedaluwarsa.
      { id: "u3", role: "user" as const, createdAt: 126 * min },
      { id: "a3", role: "assistant" as const, createdAt: 127 * min },
      { id: "u4", role: "user" as const, createdAt: 130 * min },
      { id: "a4", role: "assistant" as const, createdAt: 131 * min },
      { id: "u5", role: "user" as const, createdAt: 133 * min },
    ];
    const tokens: Record<string, number> = { a1: 10, a2: 10, a3: 10, a4: 10 };
    const plan = replayPlan(path, (id) => tokens[id], (id) => id !== "a4", 100, 60 * min);
    expect([...plan.keep]).toEqual(["a3"]);
    // a1 dan a2 sebelum jeda boleh dihapus; a4 dari model lain dibiarkan.
    expect(plan.prune.sort()).toEqual(["a1", "a2"]);
    // Jeda baru antara a4 dan pesan sekarang: tidak ada yang dikirim ulang.
    const late = replayPlan([...path.slice(0, -1), { id: "u5", role: "user", createdAt: 300 * min }], (id) => tokens[id], () => true, 100, 60 * min);
    expect(late.keep.size).toBe(0);
  });

  it("riwayat panjang dipangkas sekaligus, sehingga titik potongnya jarang berubah (cache prompt)", () => {
    const path: Message[] = [];
    const firsts: string[] = [];
    for (let i = 0; i < 40; i++) {
      path.push(msg(i % 2 ? "assistant" : "user", `m${i} ${"x".repeat(3500)}`));
      if (i % 2) continue;
      const { messages, trimmed, sentIds } = buildContext({ ...base, contextLength: 20_000, path: [...path] });
      firsts.push(String(messages[1].content).split(" ")[0]);
      const total = messages.reduce((n, m) => n + estimateTokens(String(m.content)), 0);
      expect(total).toBeLessThan(20_000);
      expect(sentIds.has(path[path.length - 1].id)).toBe(true);
      if (i > 30) expect(trimmed).toBe(true);
    }
    // Permintaan pertama diawali blok konteks, bukan riwayat; dilewati.
    const cuts = firsts.slice(1);
    // Dulu titik potong bergeser di setiap permintaan setelah anggaran penuh. Sekarang setiap titik
    // potong bertahan paling sedikit 2 permintaan berturut-turut (di sini anggarannya hanya ±11 pesan).
    const runs: number[] = [];
    let run = 1;
    for (let k = 1; k < cuts.length; k++) {
      if (cuts[k] === cuts[k - 1]) run++;
      else {
        runs.push(run);
        run = 1;
      }
    }
    expect(runs.length).toBeGreaterThan(2);
    expect(Math.min(...runs)).toBeGreaterThanOrEqual(2);
  });

  it("tidak dipangkas jika muat", () => {
    expect(buildContext({ ...base, path: [msg("user", "a"), msg("assistant", "b"), msg("user", "c")] }).trimmed).toBe(false);
  });
});
