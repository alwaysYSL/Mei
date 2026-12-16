import { Browser } from "@capacitor/browser";
import { Clipboard } from "@capacitor/clipboard";
import { Haptics, ImpactStyle } from "@capacitor/haptics";
import { Share } from "@capacitor/share";
import { isNative } from ".";

// Pembungkus plugin native kecil (docs/BLUEPRINT.md 4.A, 4.H), dengan fallback browser.

export async function copyText(text: string): Promise<boolean> {
  try {
    if (isNative) await Clipboard.write({ string: text });
    else await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Share sheet Android. Jika tidak tersedia, teks disalin. Mengembalikan "shared", "copied", atau "failed". */
export async function shareText(text: string, title?: string): Promise<"shared" | "copied" | "failed"> {
  if (isNative) {
    try {
      await Share.share({ text, title, dialogTitle: "Bagikan" });
      return "shared";
    } catch (e) {
      // Pengguna menutup share sheet: bukan error.
      if (/cancel/i.test(String((e as Error)?.message))) return "shared";
    }
  }
  return (await copyText(text)) ? "copied" : "failed";
}

/** Link eksternal dibuka di Custom Tabs, bukan di WebView aplikasi (blueprint 4.H). */
export async function openExternal(url: string) {
  if (!/^(https?:|mailto:)/i.test(url)) return;
  if (isNative && !url.startsWith("mailto:")) {
    await Browser.open({ url, presentationStyle: "popover" }).catch(() => {});
  } else {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}

// Getaran ringan ala Android. Tidak dijalankan jika pengguna meminta gerakan dikurangi.
const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export const haptic = {
  /** Ketukan ringan: kirim, toggle, pilih model. */
  tap() {
    if (isNative && !reduced()) void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
  },
  /** Tekan lama dan sheet/sidebar terkunci di posisi. */
  press() {
    if (isNative && !reduced()) void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});
  },
};
