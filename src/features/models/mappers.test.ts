import { describe, expect, it } from "vitest";
import { mapGeneric, mapKenari } from "./mappers";

// Contoh dari respons GET https://kenari.id/v1/models (15 Desember 2026).
const KENARI = {
  data: [
    {
      context_length: 1048576,
      endpoints: ["chat"],
      id: "beam-1-0-contributor:free",
      modalities: { input: ["text", "file"], output: ["text"] },
      name: "Beam 1.0 Contributor (Free)",
      object: "model",
      owned_by: "reflection",
      pricing: { cache_read: null, cache_write: null, currency: "IDR", free: true, input: null, output: null, tiers: [], unit: "micro_idr_per_1m_tokens" },
      reasoning: true,
      reasoning_toggle: false,
      sunset_at: 1797407999,
      supported_reasoning_levels: ["low", "medium", "high", "xhigh", "max"],
      tool_call: true,
    },
    { id: "glm-4-6v-flash:free", name: "GLM 4.6V Flash", modalities: { input: ["text", "image"] }, reasoning: null, pricing: { free: true } },
  ],
};

describe("mapKenari", () => {
  it("memetakan metadata lengkap", () => {
    const [m] = mapKenari(KENARI, "p1", 1);
    expect(m).toMatchObject({
      id: "p1::beam-1-0-contributor:free",
      modelId: "beam-1-0-contributor:free",
      name: "Beam 1.0 Contributor (Free)",
      ownedBy: "reflection",
      contextLength: 1048576,
      capabilities: { vision: false, reasoning: true, tools: true, fileInput: true },
      reasoningLevels: ["low", "medium", "high", "xhigh", "max"],
      pricing: { free: true, currency: "IDR" },
      sunsetAt: 1797407999 * 1000,
    });
  });

  it("reasoning null tetap null (tidak diketahui)", () => {
    const m = mapKenari(KENARI, "p1")[1];
    expect(m.capabilities.reasoning).toBeNull();
    expect(m.capabilities.vision).toBe(true);
  });
});

describe("mapGeneric", () => {
  it("hanya id: semua kemampuan tidak diketahui", () => {
    const [m] = mapGeneric({ data: [{ id: "gpt-x", object: "model", owned_by: "openai" }] }, "p2");
    expect(m).toMatchObject({ modelId: "gpt-x", name: "gpt-x", ownedBy: "openai", contextLength: null, pricing: null });
    expect(m.capabilities).toEqual({ vision: null, reasoning: null, tools: null, fileInput: null });
  });

  it("format OpenRouter: harga 0 berarti gratis", () => {
    const [m] = mapGeneric(
      { data: [{ id: "x/y:free", name: "Y", context_length: 128000, pricing: { prompt: "0", completion: "0" }, architecture: { input_modalities: ["text", "image"] }, supported_parameters: ["reasoning", "tools"] }] },
      "p3",
    );
    expect(m.pricing?.free).toBe(true);
    expect(m.capabilities).toMatchObject({ vision: true, reasoning: true, tools: true });
    expect(m.contextLength).toBe(128000);
  });

  it("mengabaikan entri tanpa id", () => {
    expect(mapGeneric({ data: [{ name: "tanpa id" }] }, "p")).toEqual([]);
  });
});
