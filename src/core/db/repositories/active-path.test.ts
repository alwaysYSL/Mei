import { describe, expect, it } from "vitest";
import type { Message } from "../types";
import { activePath } from "./conversations";

const m = (id: string, parentId: string | null, createdAt: number): Message => ({
  id, conversationId: "c", parentId, role: "user", content: id, reasoning: null, status: "complete", error: null,
  finishReason: null, providerId: null, modelId: null, usage: null, createdAt, updatedAt: createdAt,
});

describe("activePath", () => {
  // u1 → a1 → u2 → a2
  //         ↘ a1b (cabang regenerate)
  const all = [m("u1", null, 1), m("a1", "u1", 2), m("a1b", "u1", 5), m("u2", "a1", 3), m("a2", "u2", 4)];

  it("menelusuri dari leaf ke akar", () => {
    expect(activePath(all, "a2").map((x) => x.id)).toEqual(["u1", "a1", "u2", "a2"]);
  });

  it("cabang lain menghasilkan jalur berbeda", () => {
    expect(activePath(all, "a1b").map((x) => x.id)).toEqual(["u1", "a1b"]);
  });

  it("leaf null atau tidak ada → kosong", () => {
    expect(activePath(all, null)).toEqual([]);
    expect(activePath(all, "x")).toEqual([]);
  });
});
