import { create } from "zustand";
import { appFetch } from "../../core/api/provider-fetch";
import { deleteSecret, readSecret, saveSecret } from "../../core/platform/secrets";
import { ghEnv, GH_CLIENT_ID, GH_WEB } from "./config";

// Masuk ke GitHub (v1.8, docs/BLUEPRINT.md 15.S.2): device flow GitHub App, token kedaluwarsa 8 jam
// dengan refresh token 6 bulan. Token device flow diperbarui tanpa client secret. Refresh token hanya
// bisa dipakai sekali, jadi pembaruan berjalan satu per satu dan token baru disimpan sebelum dipakai.

const SECRET = "github";
const EARLY_MS = 5 * 60_000;

export interface GhTokens {
  access: string;
  /** Epoch ms; 0 = tidak kedaluwarsa. */
  accessExp: number;
  refresh: string | null;
  refreshExp: number;
  login: string;
}

export type GhStatus = "loading" | "out" | "in" | "expired";

interface GhState {
  status: GhStatus;
  login: string;
}

export const useGitHub = create<GhState>(() => ({ status: "loading", login: "" }));

let cached: GhTokens | null | undefined;
let refreshing: Promise<GhTokens> | null = null;
/** Token tetap untuk uji otomatis (tanpa secure storage). */
let testToken: string | null = null;

export class GhAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GhAuthError";
  }
}

export function setTestToken(token: string | null) {
  testToken = token;
}

async function load(): Promise<GhTokens | null> {
  if (cached !== undefined) return cached;
  const r = await readSecret(SECRET);
  if (r.status !== "ok") {
    cached = null;
  } else {
    try {
      cached = JSON.parse(r.value) as GhTokens;
    } catch {
      cached = null;
    }
  }
  return cached;
}

async function store(t: GhTokens | null) {
  cached = t;
  if (t) await saveSecret(SECRET, JSON.stringify(t));
  else await deleteSecret(SECRET);
}

/** Membaca status masuk saat aplikasi dibuka atau layar GitHub dibuka. */
export async function initGitHub(): Promise<GhStatus> {
  const t = await load();
  const status: GhStatus = !t ? "out" : t.refreshExp && t.refreshExp < Date.now() && t.accessExp < Date.now() ? "expired" : "in";
  useGitHub.setState({ status, login: t?.login ?? "" });
  return status;
}

/** POST form ke github.com. Parameter (termasuk refresh token) di body, bukan di URL (v1.10.1). */
async function postForm(url: string, params: Record<string, string>): Promise<Record<string, unknown>> {
  const res = await appFetch(url, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded", "User-Agent": `Mei/${__APP_VERSION__}` },
    body: new URLSearchParams(params).toString(),
  });
  const text = await res.text();
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new GhAuthError(`GitHub menjawab ${res.status}.`);
  }
}

function tokensFrom(r: Record<string, unknown>, login: string, now = Date.now()): GhTokens {
  const access = String(r.access_token ?? "");
  if (!access) throw new GhAuthError(String(r.error_description ?? r.error ?? "Token tidak diterima."));
  return {
    access,
    accessExp: typeof r.expires_in === "number" ? now + r.expires_in * 1000 : 0,
    refresh: typeof r.refresh_token === "string" ? r.refresh_token : null,
    refreshExp: typeof r.refresh_token_expires_in === "number" ? now + r.refresh_token_expires_in * 1000 : 0,
    login,
  };
}

async function refresh(t: GhTokens): Promise<GhTokens> {
  if (!t.refresh) throw new GhAuthError("Sesi GitHub habis. Masuk lagi di Pengaturan → Alat → GitHub.");
  const r = await postForm(`${GH_WEB}/login/oauth/access_token`, { client_id: GH_CLIENT_ID, grant_type: "refresh_token", refresh_token: t.refresh });
  if (r.error) {
    if (r.error === "bad_refresh_token") {
      useGitHub.setState({ status: "expired" });
      throw new GhAuthError("Sesi GitHub habis. Masuk lagi di Pengaturan → Alat → GitHub.");
    }
    throw new GhAuthError(String(r.error_description ?? r.error));
  }
  const next = tokensFrom(r, t.login);
  // Simpan dulu: refresh token lama sudah tidak berlaku.
  await store(next);
  return next;
}

/** Satu pembaruan dalam satu waktu; pemanggil lain menunggu hasil yang sama. */
function refreshOnce(t: GhTokens): Promise<GhTokens> {
  refreshing ??= refresh(t).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

/** Access token yang masih berlaku; diperbarui otomatis 5 menit sebelum habis. */
export async function accessToken(): Promise<string> {
  if (testToken) return testToken;
  if (refreshing) return (await refreshing).access;
  const t = await load();
  if (!t) throw new GhAuthError("GitHub belum terhubung. Masuk di Pengaturan → Alat → GitHub.");
  if (t.accessExp && t.accessExp - EARLY_MS < Date.now()) return (await refreshOnce(t)).access;
  return t.access;
}

/** Dipanggil saat GitHub menjawab 401: perbarui sekali, lalu permintaan diulang. */
export async function renewAfter401(rejected: string): Promise<string> {
  if (testToken) throw new GhAuthError("Token uji ditolak GitHub.");
  const t = await load();
  if (!t) throw new GhAuthError("GitHub belum terhubung.");
  // Permintaan lain sudah memperbarui token.
  if (t.access !== rejected) return t.access;
  return (await refreshOnce(t)).access;
}

export interface DeviceCode {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  expiresAt: number;
  interval: number;
}

export async function startDeviceFlow(): Promise<DeviceCode> {
  const r = await postForm(`${GH_WEB}/login/device/code`, { client_id: GH_CLIENT_ID });
  if (r.error) throw new GhAuthError(r.error === "device_flow_disabled" ? "Device flow belum diaktifkan di pengaturan GitHub App." : String(r.error_description ?? r.error));
  return {
    deviceCode: String(r.device_code),
    userCode: String(r.user_code),
    verificationUri: String(r.verification_uri ?? `${GH_WEB}/login/device`),
    expiresAt: Date.now() + Number(r.expires_in ?? 900) * 1000,
    interval: Math.max(5, Number(r.interval ?? 5)),
  };
}

export type PollResult = { state: "pending"; interval: number } | { state: "done"; login: string } | { state: "expired" } | { state: "denied" };

/** Satu kali cek. Pemanggil menjaga jeda `interval` di antara pengecekan. */
export async function pollDeviceFlow(code: DeviceCode): Promise<PollResult> {
  if (Date.now() > code.expiresAt) return { state: "expired" };
  const r = await postForm(`${GH_WEB}/login/oauth/access_token`, {
    client_id: GH_CLIENT_ID,
    device_code: code.deviceCode,
    grant_type: "urn:ietf:params:oauth:grant-type:device_code",
  });
  if (r.error === "authorization_pending") return { state: "pending", interval: code.interval };
  if (r.error === "slow_down") return { state: "pending", interval: Number(r.interval ?? code.interval + 5) };
  if (r.error === "expired_token") return { state: "expired" };
  if (r.error === "access_denied") return { state: "denied" };
  if (r.error) throw new GhAuthError(String(r.error_description ?? r.error));
  const t = tokensFrom(r, "");
  const me = await appFetch(`${ghEnv.api}/user`, {
    headers: { Authorization: `Bearer ${t.access}`, Accept: "application/vnd.github+json", "User-Agent": `Mei/${__APP_VERSION__}` },
  });
  const user = (await me.json().catch(() => ({}))) as { login?: string };
  t.login = user.login ?? "";
  await store(t);
  useGitHub.setState({ status: "in", login: t.login });
  return { state: "done", login: t.login };
}

/** True jika akun GitHub terhubung (membaca status tersimpan sekali). */
export async function githubReady(): Promise<boolean> {
  if (testToken) return true;
  const st = useGitHub.getState().status;
  return (st === "loading" ? await initGitHub() : st) === "in";
}

/** Menghapus token dari HP. Otorisasi di GitHub dicabut pengguna sendiri (butuh client secret). */
export async function logout() {
  await store(null);
  useGitHub.setState({ status: "out", login: "" });
}
