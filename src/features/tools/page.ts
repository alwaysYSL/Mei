import { HttpError, httpRequest } from "./http";
import { rememberIcon } from "./favicons";

// Membuka halaman web dan mengambil teks utamanya (docs/BLUEPRINT.md 15.E). Tanpa kredit API.
// Halaman yang isinya dibuat JavaScript atau butuh login mungkin tidak terbaca.

export const PAGE_MAX_CHARS = 12_000;

export interface PageText {
  url: string;
  title: string;
  text: string;
  words: number;
  truncated: boolean;
}

/** Hanya http(s) ke alamat publik; alamat lokal/jaringan rumah ditolak. */
export function isPublicHttpUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return false;
  const h = u.hostname.toLowerCase();
  if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || h === "[::1]") return false;
  if (/^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) return false;
  return true;
}

const BLOCK = new Set(["P", "DIV", "SECTION", "ARTICLE", "LI", "TR", "BR", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE", "PRE", "TABLE", "UL", "OL", "DD", "DT", "FIGCAPTION"]);

function textOf(root: Element): string {
  const out: string[] = [];
  const walk = (n: Node) => {
    if (n.nodeType === Node.TEXT_NODE) {
      out.push(n.textContent ?? "");
      return;
    }
    if (n.nodeType !== Node.ELEMENT_NODE) return;
    const el = n as Element;
    const block = BLOCK.has(el.tagName);
    if (block) out.push("\n");
    if (/^H[1-6]$/.test(el.tagName)) out.push("#".repeat(Number(el.tagName[1])) + " ");
    if (el.tagName === "LI") out.push("- ");
    for (const c of Array.from(el.childNodes)) walk(c);
    if (el.tagName === "TD" || el.tagName === "TH") out.push(" | ");
    if (block) out.push("\n");
  };
  walk(root);
  return out
    .join("")
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function extractMainText(html: string, url: string, max = PAGE_MAX_CHARS): Omit<PageText, "url"> {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const title = (doc.querySelector("meta[property='og:title']")?.getAttribute("content") ?? doc.title ?? "").trim() || new URL(url).hostname;
  // Ikon situs untuk daftar sumber (v1.7): diingat sekarang, diunduh saat ikonnya ditampilkan.
  const icon = doc.querySelector("link[rel~='apple-touch-icon']") ?? doc.querySelector("link[rel~='icon'][type='image/png']") ?? doc.querySelector("link[rel~='icon']");
  const iconHref = icon?.getAttribute("href");
  if (iconHref) {
    try {
      rememberIcon(url, new URL(iconHref, url).href);
    } catch {
      // Abaikan href yang rusak.
    }
  }
  doc.querySelectorAll("script, style, noscript, svg, iframe, form, nav, footer, header, aside, button, [aria-hidden='true'], [role='navigation'], .ads, .advertisement").forEach((e) => e.remove());
  // Wadah isi utama: article/main, atau elemen dengan teks paragraf terbanyak.
  let root: Element | null = doc.querySelector("article") ?? doc.querySelector("main") ?? doc.querySelector("[role='main']");
  if (!root || (root.textContent ?? "").trim().length < 400) {
    let best: Element = doc.body;
    let bestLen = 0;
    doc.querySelectorAll("div, section").forEach((el) => {
      const len = Array.from(el.querySelectorAll(":scope > p")).reduce((n, p) => n + (p.textContent?.length ?? 0), 0);
      if (len > bestLen) {
        bestLen = len;
        best = el;
      }
    });
    root = bestLen > 400 ? best : doc.body;
  }
  const full = textOf(root ?? doc.body);
  const truncated = full.length > max;
  const text = truncated ? full.slice(0, max) : full;
  return { title, text, words: full.split(/\s+/).filter(Boolean).length, truncated };
}

export async function fetchPage(url: string, signal?: AbortSignal, max = PAGE_MAX_CHARS): Promise<PageText> {
  if (!isPublicHttpUrl(url)) throw new Error("Alamat ini tidak bisa dibuka.");
  const res = await httpRequest({
    url,
    headers: { Accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5", "User-Agent": "Mozilla/5.0 (Linux; Android 11) Mei/1.2" },
    timeoutMs: 20_000,
    signal,
  });
  if (res.status >= 400) throw new HttpError(res.status, `Halaman menolak (${res.status}).`);
  const body = typeof res.data === "string" ? res.data : JSON.stringify(res.data);
  if (/pdf|image|video|audio|octet-stream/.test(res.contentType)) throw new Error("Bukan halaman teks.");
  if (!/html|xml/.test(res.contentType) && !/<html|<body/i.test(body.slice(0, 2000))) {
    const text = body.slice(0, max);
    return { url, title: new URL(url).hostname, text, words: body.split(/\s+/).filter(Boolean).length, truncated: body.length > max };
  }
  return { url, ...extractMainText(body, url, max) };
}
