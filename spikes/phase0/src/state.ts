import { useSyncExternalStore } from "react";
import { setSecret } from "./lib/report";

// State bersama antar tab. API key hanya di memori (dan opsional di secure storage),
// tidak pernah di localStorage.

export interface KenariModel {
  id: string;
  name?: string;
  context_length?: number;
  reasoning?: boolean;
  supported_reasoning_levels?: string[];
  modalities?: { input?: string[] };
  pricing?: { free?: boolean };
  sunset_at?: string | null;
}

export interface Shared {
  baseUrl: string;
  apiKey: string;
  model: string;
  reasoningModel: string;
  models: KenariModel[];
}

const PREFS = "phase0:prefs";
const saved = (() => {
  try {
    return JSON.parse(localStorage.getItem(PREFS) ?? "{}") as Partial<Shared>;
  } catch {
    return {};
  }
})();

let state: Shared = {
  baseUrl: saved.baseUrl ?? "https://kenari.id/v1",
  apiKey: "",
  model: saved.model ?? "glm-4-7-flash:free",
  reasoningModel: saved.reasoningModel ?? "",
  models: [],
};
const listeners = new Set<() => void>();

export function update(patch: Partial<Shared>) {
  state = { ...state, ...patch };
  setSecret(state.apiKey);
  const { baseUrl, model, reasoningModel } = state;
  localStorage.setItem(PREFS, JSON.stringify({ baseUrl, model, reasoningModel }));
  listeners.forEach((l) => l());
}

export function useShared(): Shared {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

export function getShared() {
  return state;
}
