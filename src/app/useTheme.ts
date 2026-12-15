import { useEffect, useState } from "react";
import type { Settings } from "../core/db/repositories/settings";
import { applySystemBars } from "../core/platform/system-bars";

const BG = { dark: "#141414", light: "#FAFAFA" } as const;

function systemTheme(): "light" | "dark" {
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** Menerapkan tema dan ukuran teks ke <html>, status bar, dan navigation bar. */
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

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.style.setProperty("--text-scale", String(scale));
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", BG[theme]);
    void applySystemBars(theme);
  }, [theme, scale]);
}
