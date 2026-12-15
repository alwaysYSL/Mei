import { useSyncExternalStore } from "react";

// Log hasil uji. Disimpan di localStorage agar tetap ada jika aplikasi
// dihentikan Android di tengah uji (misalnya saat uji background).

export interface Entry {
  at: string;
  section: string;
  name: string;
  data: unknown;
}

const STORAGE_KEY = "phase0:report";
const listeners = new Set<() => void>();
let secret = "";
let entries: Entry[] = load();

function load(): Entry[] {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]") as Entry[];
  } catch {
    return [];
  }
}

function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  listeners.forEach((l) => l());
}

/** API key yang sedang dipakai. Setiap kemunculannya di laporan diganti [REDACTED]. */
export function setSecret(value: string) {
  secret = value.trim();
}

export function redact<T>(data: T): T {
  const json = JSON.stringify(data ?? null);
  if (!secret || secret.length < 6) return JSON.parse(json) as T;
  return JSON.parse(json.split(secret).join("[REDACTED]")) as T;
}

export function record(section: string, name: string, data: unknown) {
  entries = [...entries, { at: new Date().toISOString(), section, name, data: redact(data) }];
  save();
}

export function clearReport() {
  entries = [];
  save();
}

export function getEntries() {
  return entries;
}

export function useReport(): Entry[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => entries,
  );
}
