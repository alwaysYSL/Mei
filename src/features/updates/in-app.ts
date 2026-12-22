import { App } from "@capacitor/app";
import { create } from "zustand";
import type { UpdateInfo } from "../../core/db/repositories/settings";
import { openExternal } from "../../core/platform/native";
import { updater, updaterAvailable, type UpdaterInfo } from "../../core/platform/updater";
import { useLive } from "../../stores/live";
import { useUi } from "../../stores/ui";

// Update dari dalam aplikasi (v1.10, docs/BLUEPRINT.md 15.V): unduh APK di Mei, lalu pasang lewat
// pemasang Android. Di Android 12+ tanpa dialog jika Mei yang memasang versi sebelumnya.

export type UpdatePhase =
  /** Belum mulai, atau unduhan sebelumnya gagal. */
  | "idle"
  /** Menunggu pengguna memberi izin "Instal aplikasi tidak dikenal". */
  | "permission"
  | "downloading"
  /** APK sudah diunduh dan lolos pemeriksaan. */
  | "ready"
  /** Sedang dipasang; dialog Android mungkin tampil, atau Mei akan tertutup sebentar. */
  | "installing"
  | "error";

interface UpdaterStore {
  phase: UpdatePhase;
  /** 0–1, atau null jika ukuran tidak diketahui. */
  progress: number | null;
  error: string | null;
  info: UpdaterInfo | null;
  set: (p: Partial<Omit<UpdaterStore, "set">>) => void;
}

export const useUpdater = create<UpdaterStore>((set) => ({
  phase: "idle",
  progress: null,
  error: null,
  info: null,
  set: (p) => set(p),
}));

const busyNow = () => Object.keys(useLive.getState().active).length > 0;

/** Membaca ulang status native (izin, APK siap) untuk update `u`. */
export async function refreshUpdater(u: UpdateInfo | null): Promise<UpdaterInfo | null> {
  if (!updaterAvailable) return null;
  try {
    const info = await updater.info();
    const s = useUpdater.getState();
    const ready = !!u?.versionCode && info.readyCode === u.versionCode;
    // Fase yang sedang berjalan tidak ditimpa; selain itu ikuti keadaan native.
    if (s.phase === "idle" || s.phase === "ready" || s.phase === "error") s.set({ info, phase: ready ? "ready" : s.phase === "ready" ? "idle" : s.phase });
    else s.set({ info });
    return info;
  } catch {
    return null;
  }
}

/** Tombol Perbarui/Pasang di banner. Tanpa plugin native atau info lengkap: buka link unduhan seperti dulu. */
export async function startUpdate(u: UpdateInfo): Promise<void> {
  const s = useUpdater.getState();
  if (!updaterAvailable || !u.apkUrl || !u.versionCode) return void openExternal(u.apkUrl ?? u.pageUrl);
  if (s.phase === "downloading" || s.phase === "installing") return;
  const toast = useUi.getState().showToast;
  try {
    const info = await updater.info();
    s.set({ info, error: null });
    if (!info.canInstall) {
      s.set({ phase: "permission" });
      await updater.openPermission();
      return;
    }
    if (info.readyCode !== u.versionCode) {
      s.set({ phase: "downloading", progress: 0 });
      await updater.download({ url: u.apkUrl, sha256: u.sha256, versionCode: u.versionCode, label: u.label });
    }
    s.set({ phase: "ready", progress: null });
    // Memasang membuat Mei tertutup sebentar: jangan saat Mei sedang menjawab.
    if (busyNow()) {
      toast("Update siap. Ketuk Pasang setelah Mei selesai menjawab.");
      return;
    }
    s.set({ phase: "installing" });
    await updater.install();
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    if (msg === "permission") return void s.set({ phase: "permission" });
    s.set({ phase: "error", error: msg, progress: null });
  }
}

export async function cancelUpdate(): Promise<void> {
  if (updaterAvailable) await updater.cancel().catch(() => {});
}

/**
 * Dipasang sekali di AppShell: progres dan hasil pemasangan dari native, status "sedang menjawab"
 * untuk native, dan lanjut otomatis setelah izin diberikan. Mengembalikan fungsi pelepas.
 */
export function installUpdaterBridge(current: () => UpdateInfo | null): () => void {
  if (!updaterAvailable) return () => {};
  const handles: Promise<{ remove: () => Promise<void> }>[] = [];
  handles.push(
    updater.onProgress(({ received, total }) => {
      const s = useUpdater.getState();
      if (s.phase === "downloading") s.set({ progress: total > 0 ? Math.min(1, received / total) : null });
    }),
  );
  handles.push(
    updater.onState(({ state, message }) => {
      const s = useUpdater.getState();
      if (state === "confirm") s.set({ phase: "installing" });
      else if (state === "aborted") s.set({ phase: "ready" });
      else if (state === "failed") s.set({ phase: "error", error: message ?? "Pemasangan gagal." });
      else if (state === "ready") void refreshUpdater(current());
    }),
  );
  // Kembali dari halaman izin Android: lanjutkan jika izinnya sudah diberikan.
  handles.push(
    App.addListener("resume", () => {
      const u = current();
      void refreshUpdater(u).then((info) => {
        if (u && info?.canInstall && useUpdater.getState().phase === "permission") void startUpdate(u);
      });
    }),
  );
  let busy = busyNow();
  void updater.setBusy(busy);
  const unsub = useLive.subscribe((st) => {
    const b = Object.keys(st.active).length > 0;
    if (b !== busy) {
      busy = b;
      void updater.setBusy(b);
    }
  });
  void refreshUpdater(current());
  return () => {
    unsub();
    for (const h of handles) void h.then((x) => x.remove());
  };
}
