import { App } from "@capacitor/app";
import { useEffect, useState } from "react";
import { setSetting, type Settings, type TextScale, type ThemeSetting } from "../../core/db/repositories/settings";
import { isNative } from "../../core/platform";
import { useUi } from "../../stores/ui";
import { checkForUpdate, isNewer } from "../updates/updates";

// Bantuan bersama halaman pengaturan (v1.9).

export const SCALES: { value: TextScale; label: string }[] = [
  { value: 0.9, label: "Kecil" },
  { value: 1, label: "Normal" },
  { value: 1.15, label: "Besar" },
];

export const THEME_LABEL: Record<ThemeSetting, string> = { system: "Sistem", dark: "Gelap", light: "Terang" };
export const scaleLabel = (v: TextScale) => SCALES.find((s) => s.value === v)?.label ?? "Normal";

export function updateSub(s: Settings, checking: boolean): string {
  if (checking) return "Mengecek…";
  if (s.availableUpdate && isNewer(s.availableUpdate)) return `${s.availableUpdate.label} tersedia`;
  if (!s.lastUpdateCheckAt) return "Belum pernah dicek";
  const d = new Date(s.lastUpdateCheckAt);
  return `Versi terbaru · dicek ${d.toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`;
}

export function useUpdateCheck() {
  const showToast = useUi((s) => s.showToast);
  const [checking, setChecking] = useState(false);
  const run = async () => {
    if (checking) return;
    setChecking(true);
    try {
      const u = await checkForUpdate({ force: true });
      if (u) await setSetting("dismissedUpdate", null);
      showToast(u ? `${u.label} tersedia. Lihat banner di layar utama.` : "Mei sudah versi terbaru.");
    } catch {
      showToast("Tidak bisa mengecek update. Periksa koneksi.");
    } finally {
      setChecking(false);
    }
  };
  return { checking, run };
}

export function useAppVersion(): string {
  const [version, setVersion] = useState(`${__APP_VERSION__}`);
  useEffect(() => {
    if (!isNative) return;
    App.getInfo()
      .then((i) => setVersion(`${i.version} (${i.build})`))
      .catch(() => {});
  }, []);
  return version;
}

