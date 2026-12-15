// Normalisasi base URL gateway (docs/BLUEPRINT.md 8.B).

export type NormalizedUrl = { ok: true; url: string } | { ok: false; error: string };

export function normalizeBaseUrl(input: string): NormalizedUrl {
  let s = input.trim();
  if (!s) return { ok: false, error: "Base URL wajib diisi." };
  if (!/^[a-z]+:\/\//i.test(s)) s = `https://${s}`;

  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return { ok: false, error: "Base URL tidak valid." };
  }

  const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
  if (u.protocol !== "https:" && !(local && u.protocol === "http:")) {
    return { ok: false, error: "Base URL harus memakai https://." };
  }
  if (u.username || u.password) return { ok: false, error: "Jangan menaruh kredensial di URL." };

  let path = u.pathname.replace(/\/+$/, "");
  path = path.replace(/\/(chat\/completions|models)$/i, "");
  return { ok: true, url: `${u.protocol}//${u.host}${path}` };
}

export function joinUrl(baseUrl: string, path: string): string {
  return baseUrl.replace(/\/+$/, "") + (path.startsWith("/") ? path : `/${path}`);
}

/** True jika path belum punya segmen versi seperti /v1, untuk saran saat /models 404. */
export function lacksVersionSegment(baseUrl: string): boolean {
  try {
    return !/\/v\d+[a-z]*(\/|$)/i.test(new URL(baseUrl).pathname);
  } catch {
    return false;
  }
}
