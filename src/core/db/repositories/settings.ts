import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db";
import type { ImagineKind, ImagineOptions, Persona } from "../types";
import type { AccentPart } from "../../theme/accent";

// Pengaturan aplikasi sebagai key-value (blueprint 7.F).

export type ThemeSetting = "system" | "light" | "dark";
export type TextScale = 0.9 | 1 | 1.15;

export interface Settings {
  address: string;
  userName: string;
  theme: ThemeSetting;
  textScale: TextScale;
  defaultModelRef: string | null;
  defaultPersona: Persona;
  globalInstructions: string;
  autoTitle: boolean;
  keepAwake: boolean;
  checkUpdates: boolean;
  /** Unduh update di latar belakang lewat Wi-Fi, lalu pasang atau beri tahu (docs/BLUEPRINT.md 15.V). */
  autoUpdate: boolean;
  lastExportAt: number | null;
  /** Cek update terakhir (maksimal sekali sehari). */
  lastUpdateCheckAt: number | null;
  /** Hasil cek terakhir yang lebih baru dari versi terpasang saat dicek. */
  availableUpdate: UpdateInfo | null;
  /** Versi yang banner-nya ditutup dengan "Nanti". */
  dismissedUpdate: string | null;
  /** Penyedia pencarian web (docs/BLUEPRINT.md 15.E). Kuncinya di secure storage. */
  searchProvider: SearchProvider;
  /** Model boleh mencari sendiri walau ikon internet tidak dinyalakan. */
  autoSearch: boolean;
  /** Alat "buka halaman". */
  fetchPages: boolean;
  /** Batas langkah alat per jawaban. */
  maxToolSteps: number;
  /** Akses HP v1.3 (docs/BLUEPRINT.md 15.G). Izin sistem tetap dibutuhkan. */
  phoneFiles: boolean;
  phoneGallery: boolean;
  phoneCalendar: boolean;
  phoneContacts: boolean;
  /** Folder (relatif ke penyimpanan utama) yang tidak dicari atau diubah Mei. */
  excludedFolders: string[];
  /** Alat GitHub aktif saat akun terhubung (docs/BLUEPRINT.md 15.S). */
  githubTools: boolean;
  /** Mei menyimpan ingatan sendiri dari chat (docs/BLUEPRINT.md 15.M). Jika mati, hanya saat diminta. */
  memoryAuto: boolean;
  /** Folder yang diindeks untuk pencarian isi (relatif ke penyimpanan utama). */
  indexFolders: string[];
  /** Indeks teks dan label foto di latar belakang saat mengisi daya (v1.6). */
  photoIndex: boolean;
  /** Gambar dari Wikimedia di posisi relevan dalam jawaban (docs/BLUEPRINT.md 15.C). */
  inlineImages: boolean;
  /** Tawaran pengecualian optimasi baterai sudah pernah ditampilkan. */
  batteryPromptShown: boolean;
  /** Warna aksen (v1.9): null = Netral, id palet ("biru"), atau hex warna sendiri. */
  accent: string | null;
  /** Bagian yang tetap netral walau warna aksen dipilih. */
  accentOff: AccentPart[];
  /** 5 model yang terakhir dipilih, terbaru di depan (chip "Terakhir" di pemilih model, v1.9). */
  recentModels: string[];
  /** Provider terakhir yang dipilih di layar Model (`null` = semua). */
  modelsProvider: string | null;
  /** Imagine (docs/BLUEPRINT.md 15.W): hasil disimpan ke Pictures/Mei/Imagine. Jika mati, hanya di folder Mei. */
  imagineGallery: boolean;
  /** Notifikasi saat hasil Imagine selesai dan Mei di latar belakang. */
  imagineNotify: boolean;
  /** Model chat untuk Bantu prompt. `null` = model default. */
  imagineHelperModel: string | null;
  /** Pilihan terakhir di composer Imagine. */
  imagineChoice: ImagineChoice;
}

export interface ImagineChoice {
  kind: ImagineKind;
  /** Model terpilih per jenis (id di features/imagine/models.ts). */
  image: string;
  video: string;
  /** Pengaturan terakhir per model. */
  options: Record<string, ImagineOptions>;
}

export type SearchProvider = "tavily" | "exa";

export interface UpdateInfo {
  /** "1.1.0" untuk rilis, nomor build untuk Mei Dev. */
  version: string;
  /** Judul untuk ditampilkan, misalnya "Mei 1.1.0" atau "Mei Dev build 15". */
  label: string;
  notes: string;
  apkUrl: string | null;
  pageUrl: string;
  /** SHA-256 APK dari GitHub (field `digest` aset rilis), untuk memeriksa unduhan (docs/BLUEPRINT.md 15.V). */
  sha256?: string | null;
  /** versionCode APK: nomor build untuk Mei Dev, MAJOR*1000000 + MINOR*1000 + PATCH untuk rilis. */
  versionCode?: number | null;
}

/** Pengaturan milik perangkat ini, tidak ikut file cadangan. */
export const DEVICE_SETTING_KEYS = ["lastExportAt", "lastUpdateCheckAt", "availableUpdate", "dismissedUpdate", "batteryPromptShown", "recentModels", "modelsProvider"];

export const DEFAULT_SETTINGS: Settings = {
  address: "Bos",
  userName: "",
  theme: "system",
  textScale: 1,
  defaultModelRef: null,
  defaultPersona: "mei",
  globalInstructions: "",
  // Judul lewat model memakai satu request kuota (rate limit model gratis: 5/menit).
  autoTitle: false,
  keepAwake: true,
  checkUpdates: true,
  autoUpdate: true,
  lastExportAt: null,
  lastUpdateCheckAt: null,
  availableUpdate: null,
  dismissedUpdate: null,
  batteryPromptShown: false,
  inlineImages: true,
  searchProvider: "tavily",
  autoSearch: true,
  fetchPages: true,
  maxToolSteps: 8,
  phoneFiles: false,
  phoneGallery: false,
  phoneCalendar: false,
  phoneContacts: false,
  excludedFolders: ["Android/data", "Android/obb"],
  memoryAuto: true,
  githubTools: true,
  indexFolders: ["Documents", "Download"],
  photoIndex: true,
  recentModels: [],
  modelsProvider: null,
  accent: null,
  accentOff: [],
  imagineGallery: true,
  imagineNotify: true,
  imagineHelperModel: null,
  imagineChoice: { kind: "image", image: "grok-image", video: "grok-video-15", options: {} },
};

export async function getSettings(): Promise<Settings> {
  const rows = await db.settings.toArray();
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const r of rows) if (r.key in DEFAULT_SETTINGS) out[r.key] = r.value;
  return out as unknown as Settings;
}

export async function setSetting<K extends keyof Settings>(key: K, value: Settings[K]) {
  await db.settings.put({ key, value, updatedAt: Date.now() });
}

/** Pengaturan yang otomatis diperbarui saat database berubah. `null` selama memuat. */
export function useSettings(): Settings | null {
  return useLiveQuery(getSettings, [], null);
}
