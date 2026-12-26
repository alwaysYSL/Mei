import type { TokenUsage } from "../db/types";
import { mapException, mapHttpError, type ChatError } from "./errors";
import { readSse } from "./sse";
import { joinUrl } from "./url";
import { providerFetch } from "./provider-fetch";
import { checkOnline } from "../platform/online";

// Klien OpenAI-compatible (docs/BLUEPRINT.md 8). Semua provider memakai jalur ini. Di aplikasi Android
// request lewat HTTP native (provider-fetch.ts), jadi provider tanpa header CORS tetap bisa dipakai.

export class ApiError extends Error {
  readonly error: ChatError;
  constructor(error: ChatError) {
    super(error.message || error.code);
    this.name = "ApiError";
    this.error = error;
  }
}

export interface RateInfo {
  limit: number | null;
  remaining: number | null;
  /** Epoch ms. */
  resetAt: number | null;
}

export interface ToolCall {
  id: string;
  name: string;
  /** JSON mentah dari model; bisa tidak valid. */
  arguments: string;
}

export type StreamEvent =
  | { type: "text"; text: string }
  | { type: "tool_calls"; calls: ToolCall[] }
  | { type: "reasoning"; text: string }
  | { type: "usage"; usage: TokenUsage }
  | { type: "finish"; reason: string | null };

export interface StreamRequest {
  baseUrl: string;
  apiKey: string;
  body: Record<string, unknown>;
  signal: AbortSignal;
  onRate?: (rate: RateInfo) => void;
  firstByteTimeoutMs?: number;
  stallTimeoutMs?: number;
}

function readRate(h: Headers): RateInfo | null {
  const limit = h.get("x-ratelimit-limit");
  const remaining = h.get("x-ratelimit-remaining");
  const reset = h.get("x-ratelimit-reset");
  if (limit === null && remaining === null) return null;
  const num = (v: string | null) => (v === null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
  const r = num(reset);
  // Kenari: Unix detik. Nilai kecil dianggap "detik dari sekarang".
  const resetAt = r === null ? null : r > 1e12 ? r : r > 1e9 ? r * 1000 : Date.now() + r * 1000;
  return { limit: num(limit), remaining: num(remaining), resetAt };
}


function authHeaders(apiKey?: string): Record<string, string> {
  return apiKey ? { Authorization: `Bearer ${apiKey}` } : {};
}

const LIST_TIMEOUT_MS = 30_000;

export async function listModels(baseUrl: string, apiKey?: string, signal?: AbortSignal): Promise<unknown> {
  const timeout = AbortSignal.timeout(LIST_TIMEOUT_MS);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let res: Response;
  let text: string;
  try {
    res = await providerFetch(joinUrl(baseUrl, "/models"), { headers: { ...authHeaders(apiKey), Accept: "application/json" }, signal: combined });
    text = await res.text();
  } catch (e) {
    if (signal?.aborted) throw e;
    if (timeout.aborted) throw new ApiError({ code: "timeout", message: "Daftar model tidak merespons dalam 30 detik." });
    throw new ApiError(mapException(e, await checkOnline()));
  }
  if (!res.ok) throw new ApiError(mapHttpError(res.status, text, res.headers.get("retry-after")));
  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError({ code: "server", message: "Respons /models bukan JSON." });
  }
}

/** Mengambil satu field reasoning saja: Kenari mengirim isi yang sama di dua field (Phase 0). */
function reasoningOf(delta: Record<string, unknown>): string {
  for (const f of ["reasoning_content", "reasoning", "thinking"]) {
    const v = delta[f];
    if (typeof v === "string" && v) return v;
  }
  return "";
}

function usageOf(u: unknown): TokenUsage | null {
  if (!u || typeof u !== "object") return null;
  const o = u as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === "number" ? v : undefined);
  // Cache prompt: OpenAI dan kebanyakan gateway memakai prompt_tokens_details.cached_tokens;
  // API DeepSeek langsung memakai prompt_cache_hit_tokens.
  const details = (o.prompt_tokens_details ?? {}) as Record<string, unknown>;
  const cached = n(details.cached_tokens) ?? n(o.prompt_cache_hit_tokens) ?? n(o.cached_tokens);
  // Token berpikir termasuk dalam completion_tokens (v1.9.1).
  const out = (o.completion_tokens_details ?? {}) as Record<string, unknown>;
  const reasoning = n(out.reasoning_tokens) ?? n(o.reasoning_tokens);
  return {
    promptTokens: n(o.prompt_tokens),
    completionTokens: n(o.completion_tokens),
    totalTokens: n(o.total_tokens),
    ...(cached !== undefined ? { cachedTokens: cached } : {}),
    ...(reasoning !== undefined ? { reasoningTokens: reasoning } : {}),
    requests: 1,
  };
}

export async function* streamChat(req: StreamRequest): AsyncGenerator<StreamEvent> {
  // Stop yang ditekan sebelum request dimulai tidak boleh terlewat.
  if (req.signal.aborted) throw new DOMException("Dihentikan", "AbortError");

  const firstByteMs = req.firstByteTimeoutMs ?? 60_000;
  const stallMs = req.stallTimeoutMs ?? 90_000;
  const inner = new AbortController();
  let timedOut: "first" | "stall" | null = null;
  const onOuterAbort = () => inner.abort();
  req.signal.addEventListener("abort", onOuterAbort);

  let timer = setTimeout(() => {
    timedOut = "first";
    inner.abort();
  }, firstByteMs);
  /** Dipanggil setiap ada byte masuk, termasuk komentar keep-alive SSE. */
  const resetStall = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      timedOut = "stall";
      inner.abort();
    }, stallMs);
  };

  const fail = async (e: unknown): Promise<never> => {
    if (req.signal.aborted) throw new DOMException("Dihentikan", "AbortError");
    if (timedOut === "first") throw new ApiError({ code: "timeout", message: "" });
    if (timedOut === "stall") throw new ApiError({ code: "interrupted", message: "Stream diam terlalu lama." });
    if (e instanceof ApiError) throw e;
    throw new ApiError(mapException(e, await checkOnline()));
  };

  try {
    let res: Response;
    try {
      res = await providerFetch(joinUrl(req.baseUrl, "/chat/completions"), {
        method: "POST",
        headers: { ...authHeaders(req.apiKey), "Content-Type": "application/json", Accept: "text/event-stream" },
        body: JSON.stringify(req.body),
        signal: inner.signal,
      });
    } catch (e) {
      return await fail(e);
    }

    const rate = readRate(res.headers);
    if (rate) req.onRate?.(rate);

    if (!res.ok) {
      let text = "";
      try {
        text = await res.text();
      } catch (e) {
        await fail(e);
      }
      // Stop ditekan saat body error dibaca: tetap dianggap dihentikan, bukan diantrekan.
      if (req.signal.aborted) throw new DOMException("Dihentikan", "AbortError");
      throw new ApiError(mapHttpError(res.status, text, res.headers.get("retry-after")));
    }
    if (!res.body) throw new ApiError({ code: "interrupted", message: "Respons tanpa isi." });
    resetStall();

    const reader = res.body.getReader();
    const read = async () => {
      try {
        const r = await reader.read();
        if (!r.done) resetStall();
        return r;
      } catch (e) {
        return await fail(e);
      }
    };

    // Cek chunk pertama: SSE (walau content-type keliru) atau JSON utuh.
    const first = await read();
    const head = first.done ? "" : new TextDecoder().decode(first.value.slice(0, 64));
    const isSse = (res.headers.get("content-type") ?? "").includes("event-stream") || /^\s*(data:|event:|id:|:)/.test(head);

    if (!isSse) {
      // Gateway yang mengabaikan stream: true dan mengirim JSON utuh.
      const parts: Uint8Array[] = first.done ? [] : [first.value];
      for (let r = await read(); !r.done; r = await read()) parts.push(r.value);
      const raw = new TextDecoder().decode(concat(parts));
      let json: { choices?: { message?: Record<string, unknown>; finish_reason?: string }[]; usage?: unknown };
      try {
        json = JSON.parse(raw);
      } catch {
        throw new ApiError({ code: "server", message: "Respons provider tidak bisa dibaca." });
      }
      const choice = json.choices?.[0];
      const msg = choice?.message ?? {};
      const r = reasoningOf(msg);
      if (r) yield { type: "reasoning", text: r };
      if (typeof msg.content === "string" && msg.content) yield { type: "text", text: msg.content };
      const calls = toolCallsOf(msg.tool_calls);
      if (calls.length) yield { type: "tool_calls", calls };
      const u = usageOf(json.usage);
      if (u) yield { type: "usage", usage: u };
      yield { type: "finish", reason: choice?.finish_reason ?? null };
      return;
    }

    // Chunk pertama dikembalikan ke depan stream untuk parser SSE.
    let pending: Uint8Array | null = first.done ? null : first.value;
    const sseBody = new ReadableStream<Uint8Array>({
      async pull(c) {
        if (pending) {
          c.enqueue(pending);
          pending = null;
          return;
        }
        const r = await read();
        if (r.done) c.close();
        else c.enqueue(r.value);
      },
      cancel() {
        void reader.cancel().catch(() => {});
      },
    });

    let finished = false;
    let sawDone = false;
    // Potongan tool call dari delta, dikumpulkan per index (docs/BLUEPRINT.md 15.D).
    const calls = new Map<number, ToolCall>();
    let callsSent = false;
    const flushCalls = (): StreamEvent | null => {
      if (callsSent || !calls.size) return null;
      callsSent = true;
      return { type: "tool_calls", calls: [...calls.entries()].sort((a, b) => a[0] - b[0]).map(([, c]) => c).filter((c) => c.name) };
    };
    try {
      for await (const data of readSse(sseBody)) {
        if (data === "[DONE]") {
          sawDone = true;
          break;
        }
        let json: Record<string, unknown>;
        try {
          json = JSON.parse(data) as Record<string, unknown>;
        } catch {
          continue;
        }
        if (json.error) {
          const e = json.error as { message?: string; code?: string };
          throw new ApiError(mapHttpError(500, JSON.stringify({ error: e }), null));
        }
        const choice = (json.choices as Record<string, unknown>[] | undefined)?.[0];
        const delta = (choice?.delta ?? {}) as Record<string, unknown>;
        const r = reasoningOf(delta);
        if (r) yield { type: "reasoning", text: r };
        if (typeof delta.content === "string" && delta.content) yield { type: "text", text: delta.content };
        if (Array.isArray(delta.tool_calls)) {
          for (const raw of delta.tool_calls as Record<string, unknown>[]) {
            const idx = typeof raw.index === "number" ? raw.index : calls.size;
            const fn = (raw.function ?? {}) as { name?: string; arguments?: string };
            const cur = calls.get(idx) ?? { id: "", name: "", arguments: "" };
            if (typeof raw.id === "string" && raw.id) cur.id = raw.id;
            // Sebagian gateway mengirim ulang nama lengkap di setiap chunk; yang lain memecahnya.
            if (fn.name) cur.name = mergeName(cur.name, fn.name);
            if (typeof fn.arguments === "string") cur.arguments += fn.arguments;
            calls.set(idx, cur);
          }
        }
        const u = usageOf(json.usage);
        if (u) yield { type: "usage", usage: u };
        if (choice?.finish_reason) {
          finished = true;
          const tc = flushCalls();
          if (tc) yield tc;
          yield { type: "finish", reason: String(choice.finish_reason) };
        }
      }
    } catch (e) {
      await fail(e);
    }
    const tc = flushCalls();
    if (tc) yield tc;
    if (!finished) {
      // Ditutup tanpa finish_reason: selesai normal jika ada [DONE], terputus jika tidak.
      if (!sawDone) throw new ApiError({ code: "interrupted", message: "Koneksi ditutup sebelum jawaban selesai." });
      yield { type: "finish", reason: null };
    }
  } finally {
    clearTimeout(timer);
    req.signal.removeEventListener("abort", onOuterAbort);
    inner.abort();
  }
}

/** Menggabungkan potongan nama alat: potongan yang mengulang nama sejauh ini menggantikannya. */
export function mergeName(cur: string, piece: string): string {
  if (!cur || piece.startsWith(cur)) return piece;
  return cur + piece;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

function toolCallsOf(v: unknown): ToolCall[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((raw: Record<string, unknown>, i) => {
      const fn = (raw?.function ?? {}) as { name?: string; arguments?: unknown };
      return {
        id: typeof raw?.id === "string" ? raw.id : `call_${i}`,
        name: fn.name ?? "",
        arguments: typeof fn.arguments === "string" ? fn.arguments : JSON.stringify(fn.arguments ?? {}),
      };
    })
    .filter((c) => c.name);
}
