// Pemetaan error gateway (docs/BLUEPRINT.md 8.F).
// error.code / error.type dari body dipakai lebih dulu, status HTTP sebagai cadangan.
// Body dibaca sebagai teks lalu dicoba di-parse JSON (Kenari: 401 berupa teks biasa).

export type ChatErrorCode =
  | "auth"
  | "credit"
  | "model_not_found"
  | "bad_param"
  | "rate_limit"
  | "reasoning_exhausted"
  | "server"
  | "network"
  | "offline"
  | "timeout"
  | "interrupted"
  | "missing_key"
  | "no_model";

export interface ChatError {
  code: ChatErrorCode;
  /** Pesan asli dari gateway, jika ada. Tidak pernah berisi API key. */
  message: string;
  status?: number;
  /** Detik sampai boleh mencoba lagi (dari retry-after). */
  retryAfter?: number;
  /** Nama parameter opsional yang ditolak, untuk fallback parameter (blueprint 8.C). */
  rejectedParam?: string;
}

const OPTIONAL_PARAMS = ["reasoning_effort", "reasoning", "temperature", "max_completion_tokens", "max_tokens", "top_p", "stream_options"];

export function parseErrorBody(text: string): { code?: string; type?: string; message: string } {
  try {
    const json = JSON.parse(text) as { error?: { code?: unknown; type?: unknown; message?: unknown } | string; message?: unknown };
    if (typeof json.error === "string") return { message: json.error };
    const e = json.error;
    if (e && typeof e === "object") {
      return {
        code: typeof e.code === "string" ? e.code : undefined,
        type: typeof e.type === "string" ? e.type : undefined,
        message: typeof e.message === "string" ? e.message : text,
      };
    }
    if (typeof json.message === "string") return { message: json.message };
  } catch {
    // Bukan JSON.
  }
  return { message: text.trim().slice(0, 500) };
}

export function mapHttpError(status: number, bodyText: string, retryAfterHeader: string | null): ChatError {
  const { code, type, message } = parseErrorBody(bodyText);
  const tag = `${code ?? ""} ${type ?? ""}`.toLowerCase();
  const retry = retryAfterHeader ? Number(retryAfterHeader) : NaN;
  const base = { status, message };

  if (/model_not_found/.test(tag)) return { code: "model_not_found", ...base };
  if (/rate_limit|quota_rpm|too_many/.test(tag) || status === 429) {
    return { code: "rate_limit", ...base, retryAfter: Number.isFinite(retry) && retry >= 0 ? retry : undefined };
  }
  if (/insufficient|credit|balance|payment/.test(tag) || status === 402) return { code: "credit", ...base };
  if (status === 401 || status === 403 || /auth|invalid_api_key|unauthori[sz]ed/.test(tag)) return { code: "auth", ...base };
  if (status === 404) return { code: "model_not_found", ...base };
  if (status >= 500) return { code: "server", ...base };
  if (status >= 400) {
    const lower = message.toLowerCase();
    const rejectedParam = OPTIONAL_PARAMS.find((p) => lower.includes(p));
    return { code: "bad_param", ...base, rejectedParam };
  }
  return { code: "server", ...base };
}

export function mapException(e: unknown, online: boolean): ChatError {
  const err = e as Error;
  if (!online) return { code: "offline", message: err?.message ?? "" };
  return { code: "network", message: err?.message ?? String(e) };
}
