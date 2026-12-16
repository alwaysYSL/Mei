import { useEffect, useSyncExternalStore } from "react";
import type { mathPlugin as MathPluginValue } from "./math";

// Pemuat plugin rumus. Modul kecil ini boleh diimpor dari mana saja tanpa ikut menarik KaTeX.

type MathPlugin = typeof MathPluginValue;

let plugin: MathPlugin | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

export function ensureMath(): Promise<void> {
  loading ??= import("./math")
    .then((m) => {
      plugin = m.mathPlugin;
      for (const l of listeners) l();
    })
    .catch(() => {
      loading = null;
    });
  return loading;
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Teks yang mungkin berisi rumus: $…$, $$…$$, \(…\), \[…\], atau lingkungan \begin{…}. */
export const mayHaveMath = (text: string) => /\$|\\\(|\\\[|\\begin\{/.test(text);

/** Plugin rumus jika sudah dimuat. Mulai memuat saat `needed` true. */
export function useMathPlugin(needed: boolean): MathPlugin | null {
  const p = useSyncExternalStore(subscribe, () => plugin);
  useEffect(() => {
    if (needed && !p) void ensureMath();
  }, [needed, p]);
  return p;
}
