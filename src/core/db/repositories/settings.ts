import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db";
import type { Persona } from "../types";

// Pengaturan aplikasi sebagai key-value (blueprint 7.F).

export type ThemeSetting = "system" | "light" | "dark";
export type TextScale = 0.9 | 1 | 1.15;

export interface Settings {
  address: string;
  userName: string;
  theme: ThemeSetting;
  textScale: TextScale;
  defaultModelRef: string | null;
  defaultPersona: Persona;
  globalInstructions: string;
  autoTitle: boolean;
  keepAwake: boolean;
  checkUpdates: boolean;
  lastExportAt: number | null;
}

export const DEFAULT_SETTINGS: Settings = {
  address: "Bos",
  userName: "",
  theme: "system",
  textScale: 1,
  defaultModelRef: null,
  defaultPersona: "mei",
  globalInstructions: "",
  // Judul lewat model memakai satu request kuota (rate limit model gratis: 5/menit).
  autoTitle: false,
  keepAwake: true,
  checkUpdates: true,
  lastExportAt: null,
};

export async function getSettings(): Promise<Settings> {
  const rows = await db.settings.toArray();
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const r of rows) if (r.key in DEFAULT_SETTINGS) out[r.key] = r.value;
  return out as unknown as Settings;
}

export async function setSetting<K extends keyof Settings>(key: K, value: Settings[K]) {
  await db.settings.put({ key, value, updatedAt: Date.now() });
}

/** Pengaturan yang otomatis diperbarui saat database berubah. `null` selama memuat. */
export function useSettings(): Settings | null {
  return useLiveQuery(getSettings, [], null);
}
