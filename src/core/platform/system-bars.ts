import { SystemBars, SystemBarsStyle } from "@capacitor/core";
import { isNative } from ".";

/** Ikon status bar dan navigation bar mengikuti tema (docs/DESIGN.md 7). */
export async function applySystemBars(theme: "light" | "dark") {
  if (!isNative) return;
  try {
    // DARK = konten terang di atas latar gelap.
    await SystemBars.setStyle({ style: theme === "dark" ? SystemBarsStyle.Dark : SystemBarsStyle.Light });
  } catch {
    // Tidak kritis.
  }
}
