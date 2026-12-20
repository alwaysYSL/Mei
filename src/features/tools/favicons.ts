import { CapacitorHttp } from "@capacitor/core";
import { db } from "../../core/db/db";
import { isNative } from "../../core/platform";
import { domainOf } from "./domain";

// Ikon situs untuk sumber (v1.7, docs/BLUEPRINT.md 15.R; keputusan pengguna: diambil langsung dari
// situsnya, bukan lewat layanan ikon pihak ketiga). Diunduh lewat HTTP native saat ikon pertama kali
// tampil, lalu disimpan di HP (tabel `favicons`, tidak ikut cadangan). Ikon yang gagal diingat juga,
// agar tidak dicoba terus; tampilannya kembali ke huruf berwarna.

const OK_DAYS = 30;
const FAIL_DAYS = 7;
const MAX_BYTES = 150_000;
const PARALLEL = 3;

/** href ikon yang ditemukan saat Mei membuka halaman (fetch_page), per domain. */
const hints = new Map<string, string>();
const pending = new Map<string, Promise<string | null>>();
/** Hasil yang sudah diketahui, agar ikon tampil tanpa kedip saat daftar dirender ulang. */
const known = new Map<string, string | null>();
let running = 0;
const waiters: (() => void)[] = [];

export function rememberIcon(pageUrl: string, iconUrl: string) {
  const d = domainOf(pageUrl);
  if (d && /^https?:/i.test(iconUrl)) hints.set(d, iconUrl);
}

async function slot<T>(fn: () => Promise<T>): Promise<T> {
  if (running >= PARALLEL) await new Promise<void>((r) => waiters.push(r));
  running++;
  try {
    return await fn();
  } finally {
    running--;
    waiters.shift()?.();
  }
}

/** Mengunduh satu gambar kecil sebagai data URL, atau null jika bukan gambar. */
async function download(url: string): Promise<string | null> {
  const res = await CapacitorHttp.request({
    url,
    method: "GET",
    headers: { "User-Agent": "Mozilla/5.0 (Linux; Android 11) Mei/1.7", Accept: "image/*" },
    responseType: "blob",
    connectTimeout: 8000,
    readTimeout: 8000,
  });
  if (res.status >= 400) return null;
  const ct = String(Object.entries(res.headers ?? {}).find(([k]) => k.toLowerCase() === "content-type")?.[1] ?? "").split(";")[0].trim().toLowerCase();
  const data = String(res.data ?? "").replace(/^data:[^,]*,/, "");
  if (!data || (data.length * 3) / 4 > MAX_BYTES) return null;
  const head = atob(data.slice(0, 16));
  // Beberapa server mengirim ikon tanpa content-type yang benar: kenali dari byte awalnya.
  const sniff = head.startsWith("\x89PNG") ? "image/png" : head.startsWith("\x00\x00\x01\x00") ? "image/x-icon" : head.startsWith("GIF8") ? "image/gif" : head.startsWith("\xff\xd8") ? "image/jpeg" : head.startsWith("RIFF") ? "image/webp" : "";
  const type = ct.startsWith("image/") ? ct : sniff;
  if (!type || /^<|^\s*</.test(head)) return null;
  return `data:${type};base64,${data}`;
}

async function load(domain: string, host: string): Promise<string | null> {
  const cached = await db.favicons.get(domain).catch(() => undefined);
  const now = Date.now();
  if (cached && now - cached.fetchedAt < (cached.data ? OK_DAYS : FAIL_DAYS) * 86_400_000) return cached.data;
  if (!isNative || (typeof navigator !== "undefined" && !navigator.onLine)) return cached?.data ?? null;
  const candidates = [...new Set([hints.get(domain), `https://${host}/apple-touch-icon.png`, `https://${host}/favicon.ico`].filter((x): x is string => !!x))];
  let data: string | null = null;
  for (const url of candidates) {
    data = await slot(() => download(url)).catch(() => null);
    if (data) break;
  }
  await db.favicons.put({ domain, data, fetchedAt: now }).catch(() => {});
  return data;
}

/** Data URL ikon situs untuk URL ini, atau null (tampilkan huruf). */
export function faviconFor(url: string): Promise<string | null> {
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {
    return Promise.resolve(null);
  }
  const domain = domainOf(url);
  if (!/^[a-z0-9.-]+$/i.test(host)) return Promise.resolve(null);
  let p = pending.get(domain);
  if (!p) {
    p = load(domain, host).then((d) => {
      known.set(domain, d);
      return d;
    });
    pending.set(domain, p);
  }
  return p;
}

/** Ikon yang sudah dimuat di sesi ini (undefined = belum diketahui). */
export function knownFavicon(url: string): string | null | undefined {
  return known.get(domainOf(url));
}
