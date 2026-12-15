import { readSse, type SseStats } from "./sse";

// Menjalankan satu request /chat/completions dan mencatat semua detail yang
// dibutuhkan Phase 0: status, header, waktu, field apa saja yang dikirim
// gateway (content, reasoning, usage, finish_reason), dan error.

export interface ChatProbe {
  status: number | null;
  contentType: string | null;
  headers: Record<string, string>;
  ttfbMs: number | null;
  firstTextMs: number | null;
  durationMs: number;
  events: number;
  comments: number;
  textChars: number;
  textPreview: string;
  reasoningChars: number;
  reasoningFields: string[];
  finishReason: string | null;
  usage: unknown;
  topKeys: string[];
  deltaKeys: string[];
  midStreamError: unknown;
  errorBody: string | null;
  rawSample: string[];
  maxGapMs: number;
  gapsOver2s: number[];
  exception: string | null;
  aborted: boolean;
  done: boolean;
}

export interface ProbeOptions {
  baseUrl: string;
  apiKey: string;
  body: Record<string, unknown>;
  signal?: AbortSignal;
  onUpdate?: (text: string, reasoning: string) => void;
}

const KEPT_HEADERS = [
  "content-type",
  "retry-after",
  "x-ratelimit-limit",
  "x-ratelimit-remaining",
  "x-ratelimit-reset",
  "x-request-id",
];

export function joinUrl(baseUrl: string, path: string) {
  return baseUrl.trim().replace(/\/+$/, "") + path;
}

export async function probeChat(opts: ProbeOptions): Promise<ChatProbe> {
  const t0 = performance.now();
  const r: ChatProbe = {
    status: null,
    contentType: null,
    headers: {},
    ttfbMs: null,
    firstTextMs: null,
    durationMs: 0,
    events: 0,
    comments: 0,
    textChars: 0,
    textPreview: "",
    reasoningChars: 0,
    reasoningFields: [],
    finishReason: null,
    usage: null,
    topKeys: [],
    deltaKeys: [],
    midStreamError: null,
    errorBody: null,
    rawSample: [],
    maxGapMs: 0,
    gapsOver2s: [],
    exception: null,
    aborted: false,
    done: false,
  };
  const top = new Set<string>();
  const delta = new Set<string>();
  const reasoningFields = new Set<string>();
  let text = "";
  let reasoning = "";
  let lastChunk = 0;

  const markChunk = () => {
    const now = performance.now();
    if (lastChunk) {
      const gap = now - lastChunk;
      r.maxGapMs = Math.max(r.maxGapMs, Math.round(gap));
      if (gap > 2000) r.gapsOver2s.push(Math.round(gap));
    }
    lastChunk = now;
  };

  const readChoice = (choice: Record<string, unknown> | undefined, key: "delta" | "message") => {
    if (!choice) return;
    if (choice.finish_reason) r.finishReason = String(choice.finish_reason);
    const d = choice[key] as Record<string, unknown> | undefined;
    if (!d) return;
    Object.keys(d).forEach((k) => delta.add(k));
    if (typeof d.content === "string" && d.content) {
      if (r.firstTextMs === null) r.firstTextMs = Math.round(performance.now() - t0);
      text += d.content;
    }
    // Kenari mengirim isi yang sama di `reasoning` dan `reasoning_content`.
    // Semua field dicatat, tetapi isinya hanya diambil dari satu field.
    let picked = false;
    for (const f of ["reasoning_content", "reasoning", "thinking"]) {
      const v = d[f];
      if (typeof v === "string" && v) {
        reasoningFields.add(f);
        if (!picked) {
          reasoning += v;
          picked = true;
        }
      }
    }
    if (Array.isArray(d.reasoning_details)) reasoningFields.add("reasoning_details");
  };

  try {
    const res = await fetch(joinUrl(opts.baseUrl, "/chat/completions"), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${opts.apiKey}`,
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      body: JSON.stringify(opts.body),
      signal: opts.signal,
    });
    r.ttfbMs = Math.round(performance.now() - t0);
    r.status = res.status;
    r.contentType = res.headers.get("content-type");
    for (const h of KEPT_HEADERS) {
      const v = res.headers.get(h);
      if (v !== null) r.headers[h] = v;
    }

    if (!res.ok) {
      r.errorBody = (await res.text()).slice(0, 800);
    } else if (!r.contentType?.includes("event-stream")) {
      // Respons non-streaming (stream: false) atau gateway yang mengabaikan stream: true.
      const raw = await res.text();
      r.rawSample = [raw.slice(0, 800)];
      try {
        const json = JSON.parse(raw) as Record<string, unknown>;
        Object.keys(json).forEach((k) => top.add(k));
        r.usage = json.usage ?? null;
        readChoice((json.choices as Record<string, unknown>[] | undefined)?.[0], "message");
      } catch {
        r.errorBody = "Respons bukan JSON";
      }
      r.done = true;
    } else if (res.body) {
      const stats: SseStats = { comments: 0, rawLines: [] };
      for await (const data of readSse(res.body, stats)) {
        markChunk();
        r.events++;
        if (data === "[DONE]") {
          r.done = true;
          continue;
        }
        let json: Record<string, unknown>;
        try {
          json = JSON.parse(data) as Record<string, unknown>;
        } catch {
          continue;
        }
        Object.keys(json).forEach((k) => top.add(k));
        if (json.error) r.midStreamError = json.error;
        if (json.usage) r.usage = json.usage;
        readChoice((json.choices as Record<string, unknown>[] | undefined)?.[0], "delta");
        opts.onUpdate?.(text, reasoning);
      }
      r.comments = stats.comments;
      r.rawSample = stats.rawLines;
      // Beberapa gateway menutup stream tanpa [DONE]. Dicatat terpisah.
      if (!r.done && r.finishReason) r.done = true;
    }
  } catch (e) {
    const err = e as Error;
    r.aborted = err.name === "AbortError";
    r.exception = `${err.name}: ${err.message}`;
  }

  r.durationMs = Math.round(performance.now() - t0);
  noteRateLimit(r);
  r.textChars = text.length;
  r.textPreview = text.slice(0, 200);
  r.reasoningChars = reasoning.length;
  r.reasoningFields = [...reasoningFields];
  r.topKeys = [...top];
  r.deltaKeys = [...delta];
  opts.onUpdate?.(text, reasoning);
  return r;
}

// Kenari membatasi model gratis per menit (x-ratelimit-limit: 5).
// Waktu tunggu dihitung dari respons terakhir agar uji berikutnya tidak kena 429.
let waitUntil = 0;

function noteRateLimit(p: ChatProbe) {
  const retry = Number(p.headers["retry-after"]);
  if (p.status === 429 && retry > 0) {
    waitUntil = Date.now() + retry * 1000 + 500;
    return;
  }
  if (p.headers["x-ratelimit-remaining"] === "0") {
    const reset = Number(p.headers["x-ratelimit-reset"]);
    if (reset > 0) waitUntil = reset * 1000 + 1000;
  }
}

/** Menunggu sampai kuota rate limit tersedia lagi. Memanggil onWait setiap detik. */
export async function waitForQuota(onWait?: (seconds: number) => void) {
  while (Date.now() < waitUntil) {
    onWait?.(Math.ceil((waitUntil - Date.now()) / 1000));
    await new Promise((r) => setTimeout(r, 1000));
  }
  onWait?.(0);
}

/** Ringkasan pendek untuk tabel di layar. */
export function summarize(p: ChatProbe) {
  return {
    status: p.status,
    finish: p.finishReason,
    usage: p.usage ? "ada" : "tidak",
    reasoning: p.reasoningFields.join(",") || "-",
    text: p.textChars,
    ms: p.durationMs,
    error: p.exception ?? p.errorBody?.slice(0, 120) ?? (p.midStreamError ? JSON.stringify(p.midStreamError).slice(0, 120) : null),
  };
}
