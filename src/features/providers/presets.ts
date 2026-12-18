import type { ProviderOptions, ProviderPreset } from "../../core/db/types";

// Preset provider (docs/BLUEPRINT.md 4.D dan 8.C). Untuk menambah gateway baru, cukup tambahkan satu
// entri di PRESET_LIST: nama, base URL, parameter yang dipakai gateway itu, cara membaca daftar
// modelnya, dan petunjuk API key. Semua request lewat HTTP native di aplikasi Android, jadi gateway
// tidak perlu mengizinkan CORS.

export type ModelMapper = "kenari" | "openai";

export interface PresetInfo {
  id: ProviderPreset;
  /** Label di pilihan jenis provider. */
  label: string;
  /** Nama default provider baru. Kosong = diisi pengguna (atau dari alamat URL). */
  name: string;
  baseUrl: string;
  options: ProviderOptions;
  /** Format daftar model: metadata Kenari, atau field standar OpenAI (+ OpenRouter jika ada). */
  mapper: ModelMapper;
  keyHint: string;
}

const OPENAI_OPTIONS: ProviderOptions = { maxTokensField: "max_tokens", streamUsage: true, reasoningParam: "reasoning_effort" };

export const PRESET_LIST: PresetInfo[] = [
  {
    id: "kenari",
    label: "Kenari",
    name: "Kenari",
    baseUrl: "https://kenari.id/v1",
    options: { maxTokensField: "max_tokens", streamUsage: false, reasoningParam: "reasoning_effort" },
    mapper: "kenari",
    keyHint: "Buat API key di dashboard Kenari.",
  },
  {
    id: "custom",
    label: "Provider lain",
    name: "",
    baseUrl: "",
    options: OPENAI_OPTIONS,
    mapper: "openai",
    keyHint: "API key dari provider yang kompatibel dengan OpenAI API.",
  },
];

export const PRESETS: Record<string, PresetInfo> = Object.fromEntries(PRESET_LIST.map((p) => [p.id, p]));

/** Preset untuk provider tersimpan; preset yang tidak dikenal diperlakukan sebagai provider lain. */
export function presetOf(id: string | undefined | null): PresetInfo {
  return (id && PRESETS[id]) || PRESETS.custom;
}

/** Nama dari alamat, misalnya "https://api.tokenkoding.id/v1" menjadi "Tokenkoding". */
export function nameFromUrl(url: string): string {
  try {
    const host = new URL(url.includes("://") ? url : `https://${url}`).hostname.replace(/^(www|api|gateway|llm|ai)\./, "");
    const base = host.split(".").slice(0, -1).join(".") || host;
    const main = base.split(".").pop() ?? base;
    return main ? main.charAt(0).toUpperCase() + main.slice(1) : "";
  } catch {
    return "";
  }
}
