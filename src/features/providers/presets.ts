import type { ProviderOptions, ProviderPreset } from "../../core/db/types";

// Preset provider (docs/BLUEPRINT.md 4.D dan 8.C). Nilai Kenari dari hasil Phase 0.

export interface PresetInfo {
  id: ProviderPreset;
  name: string;
  baseUrl: string;
  options: ProviderOptions;
  keyHint: string;
}

export const PRESETS: Record<ProviderPreset, PresetInfo> = {
  kenari: {
    id: "kenari",
    name: "Kenari",
    baseUrl: "https://kenari.id/v1",
    options: { maxTokensField: "max_tokens", streamUsage: false, reasoningParam: "reasoning_effort" },
    keyHint: "Buat API key di dashboard Kenari.",
  },
  custom: {
    id: "custom",
    name: "Gateway lain",
    baseUrl: "",
    options: { maxTokensField: "max_tokens", streamUsage: true, reasoningParam: "reasoning_effort" },
    keyHint: "API key dari gateway OpenAI-compatible yang kamu pakai.",
  },
};
