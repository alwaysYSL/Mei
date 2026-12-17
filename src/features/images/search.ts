import { db } from "../../core/db/db";
import type { ImageResult } from "../../core/db/types";

// Pencarian gambar untuk gambar di dalam jawaban (docs/BLUEPRINT.md 15.C).
// Sumber: Wikimedia Commons, gratis, tanpa kunci, dengan lisensi dan nama pembuat.
// Hasil disimpan di tabel imageCache agar kueri yang sama tidak dicari ulang.

const API = "https://commons.wikimedia.org/w/api.php";
const CACHE_MS = 30 * 86_400_000;
const EMPTY_CACHE_MS = 86_400_000;
const TIMEOUT_MS = 10_000;
const THUMB_WIDTH = 1024;
const MIN_WIDTH = 320;
const OK_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);

export interface ImageSearchProvider {
  search(query: string, opts?: { limit?: number }): Promise<ImageResult[]>;
}

const normalize = (q: string) => q.toLowerCase().replace(/\s+/g, " ").trim();

/** Teks polos dari metadata HTML Wikimedia (nama pembuat sering berupa link). */
function plain(html: string | undefined): string | undefined {
  if (!html) return undefined;
  const doc = new DOMParser().parseFromString(html, "text/html");
  const t = (doc.body.textContent ?? "").replace(/\s+/g, " ").trim();
  return t ? t.slice(0, 80) : undefined;
}

interface WmPage {
  pageid: number;
  title: string;
  index: number;
  imageinfo?: {
    url: string;
    thumburl?: string;
    descriptionurl: string;
    width: number;
    height: number;
    thumbwidth?: number;
    thumbheight?: number;
    mime: string;
    extmetadata?: Record<string, { value?: string }>;
  }[];
}

export const wikimedia: ImageSearchProvider = {
  async search(query, { limit = 4 } = {}) {
    const params = new URLSearchParams({
      action: "query",
      format: "json",
      origin: "*",
      generator: "search",
      gsrsearch: `${query} filetype:bitmap`,
      gsrnamespace: "6",
      gsrlimit: String(limit * 2),
      prop: "imageinfo",
      iiprop: "url|size|mime|extmetadata",
      iiurlwidth: String(THUMB_WIDTH),
      iiextmetadatafilter: "LicenseShortName|Artist|ObjectName",
    });
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(`${API}?${params}`, { signal: controller.signal });
      if (!res.ok) throw new Error(`Wikimedia ${res.status}`);
      const json = (await res.json()) as { query?: { pages?: Record<string, WmPage> } };
      const pages = Object.values(json.query?.pages ?? {}).sort((a, b) => a.index - b.index);
      const out: ImageResult[] = [];
      for (const p of pages) {
        const ii = p.imageinfo?.[0];
        if (!ii || !OK_MIME.has(ii.mime) || ii.width < MIN_WIDTH) continue;
        const meta = ii.extmetadata ?? {};
        out.push({
          id: String(p.pageid),
          title: plain(meta.ObjectName?.value) ?? p.title.replace(/^File:/, "").replace(/\.[a-z]+$/i, ""),
          thumbnailUrl: ii.thumburl ?? ii.url,
          fullUrl: ii.url,
          sourceUrl: ii.descriptionurl,
          license: plain(meta.LicenseShortName?.value),
          author: plain(meta.Artist?.value),
          width: ii.thumbwidth ?? ii.width,
          height: ii.thumbheight ?? ii.height,
        });
        if (out.length >= limit) break;
      }
      return out;
    } finally {
      clearTimeout(t);
    }
  },
};

const inflight = new Map<string, Promise<ImageResult[]>>();

/**
 * Hasil untuk satu penanda gambar. Jika kueri spesifik tidak menemukan apa pun, dicoba sekali lagi
 * dengan tiga kata pertamanya. Kegagalan jaringan tidak disimpan di cache.
 */
export function findImages(query: string): Promise<ImageResult[]> {
  const key = normalize(query);
  if (!key) return Promise.resolve([]);
  const running = inflight.get(key);
  if (running) return running;
  const p = (async () => {
    const cached = await db.imageCache.get(key);
    if (cached && Date.now() - cached.createdAt < (cached.results.length ? CACHE_MS : EMPTY_CACHE_MS)) return cached.results;
    let results = await wikimedia.search(key);
    const short = key.split(" ").slice(0, 3).join(" ");
    if (!results.length && short !== key) results = await wikimedia.search(short);
    await db.imageCache.put({ query: key, results, createdAt: Date.now() });
    return results;
  })().finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}
