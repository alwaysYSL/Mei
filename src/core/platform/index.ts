import { Capacitor } from "@capacitor/core";

// Semua akses ke plugin Capacitor lewat folder ini, dengan fallback untuk browser
// agar UI tetap bisa dikembangkan di laptop (docs/BLUEPRINT.md 6).

export const isNative = Capacitor.isNativePlatform();
export const platform = Capacitor.getPlatform();
