// Warna aksen yang bisa diatur (v1.9, mockup "Warna aksen"; docs/DESIGN.md 2).
// - Pengaturan `accent`: null = Netral (warna teks, seperti sebelumnya), id palet ("biru"), atau hex
//   warna sendiri ("#a48bff").
// - Warna disesuaikan per tema di ruang OKLCH: hue dan kepekatan dipertahankan, kecerahan digeser
//   sampai kontrasnya dengan latar minimal 4,5 : 1, sehingga link dan teks berwarna tetap terbaca.
// - Teks di atas warna aksen memakai hitam atau putih, mana yang kontrasnya lebih tinggi.

export type AccentPart = "send" | "mark" | "link" | "chart" | "card" | "ctrl" | "model" | "bubble" | "home" | "caret";

export interface AccentPartInfo {
  key: AccentPart;
  label: string;
  sub?: string;
  group: "Chat" | "Kartu" | "Pengaturan" | "Tambahan";
}

export const ACCENT_PARTS: AccentPartInfo[] = [
  { key: "send", label: "Tombol kirim, mic, dan Internet", group: "Chat" },
  { key: "mark", label: "Tanda Mei dan kilau saat bekerja", group: "Chat" },
  { key: "link", label: "Link, sitasi, dan kursor", group: "Chat" },
  { key: "chart", label: "Grafik di jawaban", group: "Chat" },
  { key: "card", label: "Tombol, centang, dan progres", sub: "Setujui, Jalankan, Merge, Buka", group: "Kartu" },
  { key: "ctrl", label: "Sakelar, pilihan, dan bilah", group: "Pengaturan" },
  { key: "model", label: "Bintang, centang, dan badge model", group: "Pengaturan" },
  { key: "bubble", label: "Gelembung pesanku", sub: "Warna tipis", group: "Tambahan" },
  { key: "home", label: "Ikon ubin layar utama", group: "Tambahan" },
  { key: "caret", label: "Kursor ketik dan teks terpilih", group: "Tambahan" },
];

export interface AccentPreset {
  id: string;
  label: string;
  dark: string;
  light: string;
}

/** Merah sengaja tidak ada: dipakai untuk hapus dan error. */
export const ACCENT_PRESETS: AccentPreset[] = [
  { id: "biru", label: "Biru", dark: "#4c8dff", light: "#2563eb" },
  { id: "ungu", label: "Ungu", dark: "#a48bff", light: "#6d4ae8" },
  { id: "merah-muda", label: "Merah muda", dark: "#ff7aa8", light: "#c92a65" },
  { id: "oranye", label: "Oranye", dark: "#ff8f40", light: "#b4500b" },
  { id: "kuning", label: "Kuning", dark: "#f5c542", light: "#8a5a00" },
  { id: "hijau", label: "Hijau", dark: "#4cd483", light: "#15803d" },
  { id: "toska", label: "Toska", dark: "#33c9c9", light: "#0e7c7c" },
];

export type ThemeName = "light" | "dark";

/** Latar terhadap mana kontras dihitung (latar chat dan kartu). */
const BACKGROUNDS: Record<ThemeName, string[]> = { dark: ["#141414", "#1e1e1e"], light: ["#fafafa", "#ffffff", "#f4f4f5"] };
const USER_BG: Record<ThemeName, string> = { dark: "#262626", light: "#ededed" };
const ON_DARK = "#141414";
const ON_LIGHT = "#ffffff";
const MIN_CONTRAST = 4.5;

// ---- Konversi warna -------------------------------------------------------------------------------

type Rgb = [number, number, number];

export function parseHex(hex: string): Rgb | null {
  const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(hex.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as Rgb;
}

export function toHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, "0")).join("")}`;
}

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLinear = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

/** [L 0..1, C, H derajat]. */
export type Oklch = [number, number, number];

export function rgbToOklch(rgb: Rgb): Oklch {
  const [r, g, b] = rgb.map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const C = Math.hypot(A, B);
  const H = ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360;
  return [L, C, H];
}

function oklchToLinear([L, C, H]: Oklch): Rgb {
  const a = C * Math.cos((H * Math.PI) / 180);
  const b = C * Math.sin((H * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

const inGamut = (lin: Rgb) => lin.every((v) => v >= -0.0005 && v <= 1.0005);

/** OKLCH ke sRGB; kepekatan dikurangi sampai warnanya bisa ditampilkan. */
export function oklchToRgb([L, C, H]: Oklch): Rgb {
  let c = C;
  let lin = oklchToLinear([L, c, H]);
  for (let i = 0; i < 40 && !inGamut(lin); i++) {
    c *= 0.93;
    lin = oklchToLinear([L, c, H]);
  }
  return lin.map((v) => fromLinear(Math.min(1, Math.max(0, v)))) as Rgb;
}

/** Kepekatan terbesar yang masih bisa ditampilkan untuk L dan H ini. */
export function maxChroma(L: number, H: number): number {
  let lo = 0;
  let hi = 0.4;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    if (inGamut(oklchToLinear([L, mid, H]))) lo = mid;
    else hi = mid;
  }
  return lo;
}

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map(toLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: Rgb, b: Rgb): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

// ---- Aksen per tema -------------------------------------------------------------------------------

export interface ResolvedAccent {
  /** Warna aksen. */
  ac: string;
  /** Teks dan ikon di atas warna aksen. */
  onAc: string;
  /** Latar tipis (sitasi, teks terpilih). */
  soft: string;
  /** Gelembung pesan pengguna. */
  bubble: string;
}

/** Menggeser kecerahan sampai kontras dengan semua latar tema minimal 4,5 : 1. */
export function fitToTheme(hex: string, theme: ThemeName): string {
  const rgb = parseHex(hex);
  if (!rgb) return hex;
  const bgs = BACKGROUNDS[theme].map((b) => parseHex(b)!);
  const ok = (c: Rgb) => bgs.every((b) => contrast(c, b) >= MIN_CONTRAST);
  if (ok(rgb)) return toHex(rgb);
  const [L0, C, H] = rgbToOklch(rgb);
  const step = theme === "dark" ? 0.01 : -0.01;
  for (let L = L0 + step; L > 0.05 && L < 0.99; L += step) {
    const c = oklchToRgb([L, C, H]);
    if (ok(c)) return toHex(c);
  }
  return theme === "dark" ? "#ededed" : "#0a0a0a";
}

function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return [0, 1, 2].map((i) => a[i] * t + b[i] * (1 - t)) as Rgb;
}

/** Warna dasar (sebelum disesuaikan) dari nilai pengaturan, atau null untuk Netral/nilai rusak. */
export function accentBase(accent: string | null, theme: ThemeName): string | null {
  if (!accent) return null;
  const preset = ACCENT_PRESETS.find((p) => p.id === accent);
  if (preset) return preset[theme];
  return parseHex(accent) ? accent.toLowerCase() : null;
}

export function resolveAccent(accent: string | null, theme: ThemeName): ResolvedAccent | null {
  const base = accentBase(accent, theme);
  if (!base) return null;
  const ac = fitToTheme(base, theme);
  const rgb = parseHex(ac)!;
  const onAc = contrast(rgb, parseHex(ON_DARK)!) >= contrast(rgb, parseHex(ON_LIGHT)!) ? ON_DARK : ON_LIGHT;
  const [r, g, b] = rgb.map((v) => Math.round(v * 255));
  return {
    ac,
    onAc,
    soft: `rgb(${r} ${g} ${b} / ${theme === "dark" ? 0.22 : 0.16})`,
    bubble: toHex(mix(rgb, parseHex(USER_BG[theme])!, theme === "dark" ? 0.24 : 0.16)),
  };
}

/** Warna sendiri yang hue-nya mirip merah (hapus dan error). */
export function looksLikeDanger(hex: string): boolean {
  const rgb = parseHex(hex);
  if (!rgb) return false;
  const [, C, H] = rgbToOklch(rgb);
  return C > 0.12 && H >= 12 && H <= 38;
}

/** Nama untuk ditampilkan: nama palet, "Warna sendiri", atau "Netral". */
export function accentLabel(accent: string | null): string {
  if (!accent) return "Netral";
  return ACCENT_PRESETS.find((p) => p.id === accent)?.label ?? (parseHex(accent) ? "Warna sendiri" : "Netral");
}

// ---- Bar Warna dan Kepekatan (sheet Warna sendiri) ---------------------------------------------------

/** Kecerahan dasar untuk warna yang dibuat dari bar. Disesuaikan lagi per tema saat dipakai. */
export const PICKER_L = 0.7;

/** Hex dari posisi bar: hue 0..360, kepekatan 0..1 dari kepekatan terbesar yang bisa ditampilkan. */
export function pickerHex(hue: number, amount: number): string {
  return toHex(oklchToRgb([PICKER_L, maxChroma(PICKER_L, hue) * amount, hue]));
}

/** Posisi bar untuk warna hex (kebalikan pickerHex, kira-kira). */
export function pickerFromHex(hex: string): { hue: number; amount: number } | null {
  const rgb = parseHex(hex);
  if (!rgb) return null;
  const [L, C, H] = rgbToOklch(rgb);
  const max = maxChroma(Math.min(0.95, Math.max(0.3, L)), H) || 0.0001;
  return { hue: H, amount: Math.min(1, C / max) };
}
