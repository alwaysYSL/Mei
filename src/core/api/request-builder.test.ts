import { describe, expect, it } from "vitest";
import { PRESETS } from "../../features/providers/presets";
import { buildChatBody } from "./request-builder";

const messages = [{ role: "user" as const, content: "Halo" }];

describe("buildChatBody", () => {
  it("tidak mengirim parameter kosong, termasuk max_tokens", () => {
    const body = buildChatBody({ modelId: "m", messages, params: {}, providerOptions: PRESETS.kenari.options });
    expect(body).toEqual({ model: "m", messages, stream: true });
  });

  it("memakai nama parameter dari provider options", () => {
    const body = buildChatBody({
      modelId: "m",
      messages,
      params: { maxTokens: 100, reasoningEffort: "low", temperature: 0.5 },
      providerOptions: { maxTokensField: "max_completion_tokens", streamUsage: true, reasoningParam: "reasoning_effort" },
    });
    expect(body).toMatchObject({ max_completion_tokens: 100, reasoning_effort: "low", temperature: 0.5, stream_options: { include_usage: true } });
    expect(body).not.toHaveProperty("max_tokens");
  });

  it("preset Kenari tidak mengirim stream_options", () => {
    const body = buildChatBody({ modelId: "m", messages, params: {}, providerOptions: PRESETS.kenari.options });
    expect(body).not.toHaveProperty("stream_options");
  });

  it("melewati parameter yang pernah ditolak model", () => {
    const body = buildChatBody({ modelId: "m", messages, params: { reasoningEffort: "low", temperature: 1 }, providerOptions: PRESETS.kenari.options, rejectedParams: ["reasoning_effort"] });
    expect(body).not.toHaveProperty("reasoning_effort");
    expect(body).toHaveProperty("temperature", 1);
  });
});
