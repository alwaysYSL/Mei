import type { PluginListenerHandle } from "@capacitor/core";
import { isNative } from ".";
import { MeiSystem } from "./mei-system";

// Update dari dalam aplikasi (v1.10, docs/BLUEPRINT.md 15.V). Pembungkus metode update di
// MeiSystemPlugin (AppUpdater.java). Di browser tidak tersedia; banner kembali membuka link unduhan.

export interface UpdaterInfo {
  /** Izin "Instal aplikasi tidak dikenal" untuk Mei sudah diberikan. */
  canInstall: boolean;
  /** Update bisa dipasang tanpa dialog (Android 12+ dan versi terpasang dipasang oleh Mei). */
  silent: boolean;
  installedCode: number;
  /** versionCode APK yang sudah diunduh dan siap dipasang; 0 jika belum ada. */
  readyCode: number;
  downloading: boolean;
  lastError?: string;
}

/** Hasil pemasangan dari Android. */
export type UpdaterState = "confirm" | "ready" | "installed" | "aborted" | "failed";

interface UpdaterPlugin {
  updateInfo(): Promise<UpdaterInfo>;
  updateDownload(o: { url: string; sha256?: string | null; versionCode: number; label: string }): Promise<{ readyCode: number }>;
  updateCancel(): Promise<void>;
  updateInstall(): Promise<void>;
  updateOpenPermission(): Promise<void>;
  updatePolicy(o: { auto: boolean }): Promise<void>;
  setBusy(o: { busy: boolean }): Promise<void>;
  addListener(event: "updateProgress", fn: (p: { received: number; total: number }) => void): Promise<PluginListenerHandle>;
  addListener(event: "updateState", fn: (p: { state: UpdaterState; message?: string }) => void): Promise<PluginListenerHandle>;
}

const plugin = MeiSystem as unknown as UpdaterPlugin;

/** Update dari dalam aplikasi hanya ada di aplikasi Android. */
export const updaterAvailable = isNative;

export const updater = {
  info: () => plugin.updateInfo(),
  download: (o: { url: string; sha256?: string | null; versionCode: number; label: string }) => plugin.updateDownload(o),
  cancel: () => plugin.updateCancel(),
  install: () => plugin.updateInstall(),
  openPermission: () => plugin.updateOpenPermission(),
  policy: (auto: boolean) => (isNative ? plugin.updatePolicy({ auto }) : Promise.resolve()),
  setBusy: (busy: boolean) => (isNative ? plugin.setBusy({ busy }) : Promise.resolve()),
  onProgress: (fn: (p: { received: number; total: number }) => void) => plugin.addListener("updateProgress", fn),
  onState: (fn: (p: { state: UpdaterState; message?: string }) => void) => plugin.addListener("updateState", fn),
};
