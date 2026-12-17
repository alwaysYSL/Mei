import { Phone } from "../../core/platform/phone";

// Path file di HP (docs/BLUEPRINT.md 15.G). Model dan UI memakai path relatif terhadap penyimpanan
// utama ("Download/slip.pdf"); plugin native memakai path absolut.

let root = "/storage/emulated/0";
let rootLoaded = false;

/** Lokasi penyimpanan utama dari plugin (sekali per sesi). */
export async function loadRoot(): Promise<string> {
  if (rootLoaded) return root;
  try {
    const r = await Phone.listFolder({ path: "", excluded: [] });
    if (r.root) root = r.root;
    rootLoaded = true;
  } catch {
    // Tetap memakai lokasi bawaan Android.
  }
  return root;
}

export const phoneRoot = () => root;

/** Folder sampah Mei; berawalan titik sehingga tidak ikut pencarian. */
export const TRASH_DIR = "Documents/Mei/.sampah";

export function toAbs(path: string): string {
  let s = path.trim().replace(/\\/g, "/");
  if (s === "/sdcard" || s.startsWith("/sdcard/")) s = root + s.slice(7);
  if (!s.startsWith("/")) s = `${root}/${s}`;
  const parts: string[] = [];
  for (const seg of s.split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") parts.pop();
    else parts.push(seg);
  }
  return `/${parts.join("/")}`;
}

export function toRel(abs: string): string {
  if (abs === root) return "";
  return abs.startsWith(`${root}/`) ? abs.slice(root.length + 1) : abs;
}

export const baseName = (p: string) => p.replace(/\/+$/, "").split("/").pop() ?? p;
export const dirName = (p: string) => {
  const i = p.replace(/\/+$/, "").lastIndexOf("/");
  return i > 0 ? p.slice(0, i) : "";
};

/**
 * Alasan path tidak boleh disentuh Mei, atau null jika boleh. Di luar penyimpanan utama, folder
 * tersembunyi (termasuk sampah Mei), dan folder yang dikecualikan pengguna selalu ditolak.
 */
export function blockedReason(abs: string, excluded: string[]): string | null {
  if (abs !== root && !abs.startsWith(`${root}/`)) return "di luar penyimpanan utama";
  const rel = toRel(abs);
  if (rel.split("/").some((p) => p.startsWith("."))) return "folder tersembunyi";
  for (const e of excluded) {
    const x = e.trim().replace(/^\/+|\/+$/g, "");
    if (x && (rel === x || rel.startsWith(`${x}/`))) return `folder dikecualikan (${x})`;
  }
  return null;
}

/** Nama file yang aman: tanpa pemisah folder dan karakter terlarang. */
export function safeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, "_").trim().slice(0, 180);
}
