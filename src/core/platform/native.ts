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

// ---- File (export cadangan) ----

function downloadInBrowser(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Membagikan file lewat share sheet Android (simpan ke Drive, kirim ke chat, dan lain-lain).
 * File ditulis dulu ke cache aplikasi. Di browser, file diunduh.
 * Mengembalikan false jika pengguna menutup share sheet tanpa memilih.
 */
export async function shareFile(name: string, text: string): Promise<boolean> {
  if (!isNative) {
    downloadInBrowser(name, text);
    return true;
  }
  const { Filesystem, Directory, Encoding } = await import("@capacitor/filesystem");
  const { uri } = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
  try {
    await Share.share({ files: [uri], title: name, dialogTitle: "Simpan cadangan" });
    return true;
  } catch (e) {
    if (/cancel/i.test(String((e as Error)?.message))) return false;
    throw e;
  }
}

/**
 * Menyimpan file ke folder Documents/Mei di penyimpanan HP. Android 10 ke bawah butuh izin
 * penyimpanan; Android 11 ke atas tidak, tetapi aplikasi hanya bisa membaca file buatannya sendiri.
 * Mengembalikan lokasi yang bisa ditampilkan ke pengguna.
 */
export async function saveToDocuments(name: string, text: string): Promise<string> {
  if (!isNative) {
    downloadInBrowser(name, text);
    return "Unduhan";
  }
  const { Filesystem, Directory, Encoding } = await import("@capacitor/filesystem");
  const perm = await Filesystem.checkPermissions();
  if (perm.publicStorage !== "granted") {
    const asked = await Filesystem.requestPermissions();
    if (asked.publicStorage !== "granted") throw new Error("Izin penyimpanan ditolak.");
  }
  await Filesystem.writeFile({ path: `Mei/${name}`, data: text, directory: Directory.Documents, encoding: Encoding.UTF8, recursive: true });
  return `Documents/Mei/${name}`;
}
