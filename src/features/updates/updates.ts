import { getSettings, setSetting, type UpdateInfo } from "../../core/db/repositories/settings";

// Cek update dari GitHub Releases (docs/BLUEPRINT.md 4.H). Repo publik, jadi tanpa token.
// - Mei (rilis): /releases/latest, yang mengabaikan pre-release seperti "dev".
// - Mei Dev: pre-release `dev-build-N` (satu rilis per build, semuanya disimpan sebagai riwayat),
//   ditambah rilis lama "dev" (sampai build 19). Nomor build dibaca dari nama APK mei-dev-build-N.apk.
// Maksimal sekali sehari, kecuali diminta lewat Pengaturan.

const API = "https://api.github.com/repos/alwaysYSL/Mei";
const CHECK_EVERY_MS = 20 * 60 * 60 * 1000;
const TIMEOUT_MS = 10_000;

/** "v1.2.3", "1.2.3-dev" → [1, 2, 3]. */
export function parseVersion(v: string): [number, number, number] | null {
  const m = v.trim().replace(/^v/i, "").match(/^(\d+)\.(\d+)\.(\d+)/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

export function compareVersions(a: string, b: string): number {
  const x = parseVersion(a);
  const y = parseVersion(b);
  if (!x || !y) return 0;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

/** Update ini lebih baru dari aplikasi yang terpasang. */
export function isNewer(u: UpdateInfo, channel = __CHANNEL__, version = __APP_VERSION__, build = __BUILD__): boolean {
  if (channel === "dev") {
    const cur = Number(build);
    return Number.isFinite(cur) && Number(u.version) > cur;
  }
  return compareVersions(u.version, version) > 0;
}

/** Catatan rilis singkat untuk banner: teks polos beberapa baris pertama. */
export function shortNotes(body: string): string {
  return body
    .split("\n")
    .map((l) => l.replace(/^#+\s*/, "").replace(/^[-*]\s+/, "• ").replace(/\*\*|__|`/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").trim())
    .filter((l) => l && !/^(what's changed|full changelog)/i.test(l))
    .slice(0, 4)
    .join("\n");
}

interface GhAsset {
  name: string;
  browser_download_url: string;
  /** "sha256:<hex>" (GitHub mengisinya untuk aset rilis). */
  digest?: string | null;
}

const sha256Of = (a: GhAsset) => (a.digest?.startsWith("sha256:") ? a.digest.slice(7).toLowerCase() : null);

/** versionCode rilis, sama dengan workflow: MAJOR*1000000 + MINOR*1000 + PATCH. */
export function releaseCode(version: string): number | null {
  const v = parseVersion(version);
  return v ? v[0] * 1_000_000 + v[1] * 1_000 + v[2] : null;
}
interface GhRelease {
  tag_name: string;
  body: string | null;
  html_url: string;
  assets: GhAsset[];
  prerelease?: boolean;
}

async function getJson<T>(path: string): Promise<T | null> {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${API}${path}`, { headers: { Accept: "application/vnd.github+json" }, signal: controller.signal });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`GitHub ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(t);
  }
}

/** Rilis terbaru di kanal aplikasi ini, tanpa membandingkan versi. */
export async function fetchLatest(channel = __CHANNEL__): Promise<UpdateInfo | null> {
  if (channel === "dev") {
    const list = await getJson<GhRelease[]>("/releases?per_page=50");
    if (!list) return null;
    let best: { n: number; url: string; page: string; sha256: string | null } | null = null;
    for (const r of list) {
      if (!r.prerelease || !(r.tag_name === "dev" || r.tag_name.startsWith("dev-build-"))) continue;
      for (const a of r.assets) {
        const m = a.name.match(/^mei-dev-build-(\d+)\.apk$/);
        if (m && (!best || Number(m[1]) > best.n)) best = { n: Number(m[1]), url: a.browser_download_url, page: r.html_url, sha256: sha256Of(a) };
      }
    }
    if (!best) return null;
    return { version: String(best.n), label: `Mei Dev build ${best.n}`, notes: "", apkUrl: best.url, pageUrl: best.page, sha256: best.sha256, versionCode: best.n };
  }
  const r = await getJson<GhRelease>("/releases/latest");
  if (!r || !parseVersion(r.tag_name)) return null;
  const apk = r.assets.find((a) => a.name.endsWith(".apk"));
  const version = r.tag_name.replace(/^v/i, "");
  return {
    version,
    label: `Mei ${version}`,
    notes: shortNotes(r.body ?? ""),
    apkUrl: apk?.browser_download_url ?? null,
    pageUrl: r.html_url,
    sha256: apk ? sha256Of(apk) : null,
    versionCode: releaseCode(version),
  };
}

/**
 * Cek update. Tanpa `force`, dilewati jika dimatikan di pengaturan atau sudah dicek dalam 20 jam
 * terakhir. Hasilnya disimpan agar banner tetap tampil saat aplikasi dibuka lagi.
 * Mengembalikan update yang lebih baru, atau null.
 */
export async function checkForUpdate({ force = false } = {}): Promise<UpdateInfo | null> {
  const s = await getSettings();
  if (!force) {
    if (!s.checkUpdates) return null;
    if (s.lastUpdateCheckAt && Date.now() - s.lastUpdateCheckAt < CHECK_EVERY_MS) {
      return s.availableUpdate && isNewer(s.availableUpdate) ? s.availableUpdate : null;
    }
  }
  const latest = await fetchLatest();
  const update = latest && isNewer(latest) ? latest : null;
  await setSetting("lastUpdateCheckAt", Date.now());
  await setSetting("availableUpdate", update);
  return update;
}
