import type { SearchProvider } from "../../core/db/repositories/settings";
import { readSecret } from "../../core/platform/secrets";
import { HttpError, httpRequest } from "./http";

// Pencarian web (docs/BLUEPRINT.md 15.E). Tavily sebagai utama, Exa sebagai alternatif.
// Kunci API dimasukkan pengguna dan disimpan di secure storage.

export interface SearchResult {
  title: string;
  url: string;
  content: string;
  date?: string | null;
}

export const SEARCH_PROVIDERS: Record<SearchProvider, { name: string; keyHint: string; signup: string }> = {
  tavily: { name: "Tavily", keyHint: "tvly-…", signup: "https://app.tavily.com" },
  exa: { name: "Exa", keyHint: "Kunci API Exa", signup: "https://dashboard.exa.ai" },
};

export const searchKeyName = (p: SearchProvider) => `search:${p}`;

export class SearchKeyError extends Error {}

const SNIPPET_CHARS = 900;

function asError(status: number, data: unknown, provider: string): Error {
  const msg =
    typeof data === "object" && data
      ? String((data as { detail?: { error?: string }; error?: string; message?: string }).detail?.error ?? (data as { error?: string }).error ?? (data as { message?: string }).message ?? "")
      : "";
  if (status === 401 || status === 403) return new SearchKeyError(`Kunci API ${provider} ditolak.`);
  if (status === 429 || status === 432 || status === 433) return new HttpError(status, `Kuota ${provider} habis atau dibatasi. ${msg}`.trim());
  return new HttpError(status, `${provider} gagal (${status}). ${msg}`.trim());
}

export async function webSearch(provider: SearchProvider, query: string, opts: { max?: number; signal?: AbortSignal } = {}): Promise<SearchResult[]> {
  const key = await readSecret(searchKeyName(provider));
  if (key.status !== "ok") throw new SearchKeyError(`Kunci API ${SEARCH_PROVIDERS[provider].name} belum dimasukkan.`);
  const max = Math.min(Math.max(opts.max ?? 5, 1), 8);
  if (provider === "tavily") {
    const res = await httpRequest({
      url: "https://api.tavily.com/search",
      method: "POST",
      headers: { Authorization: `Bearer ${key.value}` },
      body: { query, max_results: max, search_depth: "basic", include_answer: false },
      signal: opts.signal,
    });
    if (res.status >= 400) throw asError(res.status, res.data, "Tavily");
    const results = ((res.data as { results?: Record<string, unknown>[] })?.results ?? []) as Record<string, unknown>[];
    return results.map((r) => ({
      title: String(r.title ?? r.url ?? ""),
      url: String(r.url ?? ""),
      content: String(r.content ?? "").slice(0, SNIPPET_CHARS),
      date: typeof r.published_date === "string" ? r.published_date : null,
    }));
  }
  const res = await httpRequest({
    url: "https://api.exa.ai/search",
    method: "POST",
    headers: { "x-api-key": key.value },
    body: { query, numResults: max, contents: { text: { maxCharacters: SNIPPET_CHARS } } },
    signal: opts.signal,
  });
  if (res.status >= 400) throw asError(res.status, res.data, "Exa");
  const results = ((res.data as { results?: Record<string, unknown>[] })?.results ?? []) as Record<string, unknown>[];
  return results.map((r) => ({
    title: String(r.title ?? r.url ?? ""),
    url: String(r.url ?? ""),
    content: String(r.text ?? "").slice(0, SNIPPET_CHARS),
    date: typeof r.publishedDate === "string" ? r.publishedDate : null,
  }));
}

/** Sisa kredit Tavily bulan ini, jika API-nya menyediakan. */
export async function tavilyUsage(): Promise<{ used: number; limit: number } | null> {
  const key = await readSecret(searchKeyName("tavily"));
  if (key.status !== "ok") return null;
  try {
    const res = await httpRequest({ url: "https://api.tavily.com/usage", headers: { Authorization: `Bearer ${key.value}` }, timeoutMs: 10_000 });
    if (res.status >= 400) return null;
    const d = res.data as { key?: { usage?: number; limit?: number | null }; account?: { plan_usage?: number; plan_limit?: number | null } };
    const used = d.account?.plan_usage ?? d.key?.usage;
    const limit = d.account?.plan_limit ?? d.key?.limit;
    return typeof used === "number" && typeof limit === "number" ? { used, limit } : null;
  } catch {
    return null;
  }
}

/** Uji kunci dengan satu pencarian kecil. Mengembalikan null jika berhasil, atau pesan error. */
export async function testSearchKey(provider: SearchProvider): Promise<string | null> {
  try {
    await webSearch(provider, "Indonesia", { max: 1 });
    return null;
  } catch (e) {
    return String((e as Error)?.message ?? e);
  }
}
