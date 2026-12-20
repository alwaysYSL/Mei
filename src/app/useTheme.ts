import { useEffect, useState } from "react";
import type { Settings } from "../core/db/repositories/settings";
import { applySystemBars } from "../core/platform/system-bars";
import { ACCENT_PARTS, resolveAccent } from "../core/theme/accent";

const BG = { dark: "#141414", light: "#FAFAFA" } as const;

function systemTheme(): "light" | "dark" {
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** Menerapkan tema, ukuran teks, dan warna aksen ke <html>, status bar, dan navigation bar. */
export function useApplyTheme(settings: Settings | null) {
  const [system, setSystem] = useState(systemTheme);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => setSystem(systemTheme());
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const pref = settings?.theme ?? "system";
  const theme = pref === "system" ? system : pref;
  const scale = settings?.textScale ?? 1;
  const accent = typeof settings?.accent === "string" ? settings.accent : null;
  const off = Array.isArray(settings?.accentOff) ? settings.accentOff.filter((k) => ACCENT_PARTS.some((p) => p.key === k)).join(" ") : "";

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.style.setProperty("--text-scale", String(scale));
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", BG[theme]);
    void applySystemBars(theme);
  }, [theme, scale]);

  // Warna aksen (docs/DESIGN.md 2): variabel CSS di <html>; bagian yang dimatikan lewat data-ac-off.
  // Hanya CSS yang berubah, tanpa render ulang komponen.
  useEffect(() => {
    const root = document.documentElement;
    const r = resolveAccent(accent, theme);
    const vars = { "--ac": r?.ac, "--on-ac": r?.onAc, "--ac-soft": r?.soft, "--ac-bubble": r?.bubble };
    for (const [k, v] of Object.entries(vars)) {
      if (v) root.style.setProperty(k, v);
      else root.style.removeProperty(k);
    }
    if (r) root.dataset.accent = "";
    else delete root.dataset.accent;
    root.dataset.acOff = off;
  }, [accent, off, theme]);
}
