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

function downloadInBrowser(name: string, data: string | Blob) {
  const url = URL.createObjectURL(typeof data === "string" ? new Blob([data], { type: "application/json" }) : data);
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
function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/** Isi file untuk @capacitor/filesystem: teks UTF-8, atau base64 untuk file biner. */
async function fileData(data: string | Blob) {
  const { Encoding } = await import("@capacitor/filesystem");
  return typeof data === "string" ? { data, encoding: Encoding.UTF8 } : { data: await blobToBase64(data) };
}

export async function shareFile(name: string, text: string | Blob): Promise<boolean> {
  if (!isNative) {
    downloadInBrowser(name, text);
    return true;
  }
  const { Filesystem, Directory } = await import("@capacitor/filesystem");
  const { uri } = await Filesystem.writeFile({ path: name, directory: Directory.Cache, ...(await fileData(text)) });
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
export async function saveToDocuments(name: string, text: string | Blob): Promise<string> {
  if (!isNative) {
    downloadInBrowser(name, text);
    return "Unduhan";
  }
  const { Filesystem, Directory } = await import("@capacitor/filesystem");
  const perm = await Filesystem.checkPermissions();
  if (perm.publicStorage !== "granted") {
    const asked = await Filesystem.requestPermissions();
    if (asked.publicStorage !== "granted") throw new Error("Izin penyimpanan ditolak.");
  }
  // File yang sudah ada tidak ditimpa: "Laporan.docx" menjadi "Laporan (2).docx".
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  let final = name;
  for (let i = 2; i < 100; i++) {
    try {
      await Filesystem.stat({ path: `Mei/${final}`, directory: Directory.Documents });
      final = `${stem} (${i})${ext}`;
    } catch {
      break;
    }
  }
  await Filesystem.writeFile({ path: `Mei/${final}`, directory: Directory.Documents, recursive: true, ...(await fileData(text)) });
  return `Documents/Mei/${final}`;
}
