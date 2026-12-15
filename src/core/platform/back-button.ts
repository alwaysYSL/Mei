import { App } from "@capacitor/app";
import { isNative } from ".";

// Tombol back Android (docs/BLUEPRINT.md 4.H):
// 1. Tutup overlay teratas (bottom sheet, dialog, sidebar), urut dari yang terakhir dibuka.
// 2. Jika tidak ada overlay, kembali ke layar sebelumnya.
// 3. Di layar utama, tekan dua kali dalam 2 detik untuk keluar.

type Closer = () => void;
const overlays: Closer[] = [];

/** Daftarkan overlay yang sedang terbuka. Kembalikan fungsi untuk melepasnya saat overlay ditutup. */
export function pushOverlay(close: Closer): () => void {
  overlays.push(close);
  return () => {
    const i = overlays.lastIndexOf(close);
    if (i !== -1) overlays.splice(i, 1);
  };
}

interface BackOptions {
  isHome: () => boolean;
  goBack: () => void;
  onExitHint: () => void;
}

let lastPress = 0;

export function installBackButton(opts: BackOptions): () => void {
  if (!isNative) return () => {};
  const handle = App.addListener("backButton", () => {
    const top = overlays.pop();
    if (top) {
      top();
      return;
    }
    if (!opts.isHome()) {
      opts.goBack();
      return;
    }
    const now = Date.now();
    if (now - lastPress < 2000) {
      void App.exitApp();
    } else {
      lastPress = now;
      opts.onExitHint();
    }
  });
  return () => {
    void handle.then((h) => h.remove());
  };
}
