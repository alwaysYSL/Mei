import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, mergeName, streamChat, type StreamEvent } from "./client";

function sseResponse(lines: string[], headers: Record<string, string> = {}) {
  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      for (const l of lines) c.enqueue(enc.encode(l));
      c.close();
    },
  });
  return new Response(body, { status: 200, headers: { "content-type": "text/event-stream", ...headers } });
}

const chunk = (delta: object, extra: object = {}) => `data: ${JSON.stringify({ choices: [{ delta, finish_reason: null, index: 0 }], ...extra })}\n\n`;

async function run(res: Response, onRate = vi.fn()) {
  vi.stubGlobal("fetch", vi.fn(async () => res));
  const events: StreamEvent[] = [];
  for await (const e of streamChat({ baseUrl: "https://kenari.id/v1", apiKey: "k", body: {}, signal: new AbortController().signal, onRate })) events.push(e);
  return events;
}

afterEach(() => vi.unstubAllGlobals());

describe("streamChat", () => {
  it("format Kenari: reasoning ganda diambil sekali, usage di chunk terakhir", async () => {
    const onRate = vi.fn();
    const events = await run(
      sseResponse(
        [
          chunk({ content: "", role: "assistant" }),
          chunk({ reasoning: "Berpikir", reasoning_content: "Berpikir" }),
          chunk({ content: "Halo" }),
          `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop", index: 0 }], usage: { prompt_tokens: 5, completion_tokens: 2, total_tokens: 7 } })}\n\n`,
          "data: [DONE]\n\n",
        ],
        { "x-ratelimit-limit": "5", "x-ratelimit-remaining": "4", "x-ratelimit-reset": "1797341720" },
      ),
      onRate,
    );
    expect(events).toEqual([
      { type: "reasoning", text: "Berpikir" },
      { type: "text", text: "Halo" },
      { type: "usage", usage: { promptTokens: 5, completionTokens: 2, totalTokens: 7, requests: 1 } },
      { type: "finish", reason: "stop" },
    ]);
    expect(onRate).toHaveBeenCalledWith({ limit: 5, remaining: 4, resetAt: 1797341720 * 1000 });
  });

  it("token berpikir dan cache dibaca dari usage", async () => {
    const usage = { prompt_tokens: 100, completion_tokens: 40, total_tokens: 140, prompt_tokens_details: { cached_tokens: 80 }, completion_tokens_details: { reasoning_tokens: 30 } };
    const events = await run(sseResponse([chunk({ content: "Hai" }), `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop", index: 0 }], usage })}\n\n`, "data: [DONE]\n\n"]));
    expect(events).toContainEqual({ type: "usage", usage: { promptTokens: 100, completionTokens: 40, totalTokens: 140, cachedTokens: 80, reasoningTokens: 30, requests: 1 } });
  });

  it("tool call: nama yang dipecah digabung, nama yang dikirim ulang tidak digandakan", async () => {
    const call = (fn: object, id?: string) => chunk({ tool_calls: [{ index: 0, ...(id ? { id } : {}), function: fn }] });
    const split = await run(sseResponse([call({ name: "gh_", arguments: "" }, "c1"), call({ name: "read", arguments: '{"path":' }), call({ arguments: '"a.ts"}' }), `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "tool_calls", index: 0 }] })}\n\n`, "data: [DONE]\n\n"]));
    expect(split).toContainEqual({ type: "tool_calls", calls: [{ id: "c1", name: "gh_read", arguments: '{"path":"a.ts"}' }] });
    const repeated = await run(sseResponse([call({ name: "gh_read", arguments: '{"path":' }, "c2"), call({ name: "gh_read", arguments: '"b.ts"}' }), `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "tool_calls", index: 0 }] })}\n\n`, "data: [DONE]\n\n"]));
    expect(repeated).toContainEqual({ type: "tool_calls", calls: [{ id: "c2", name: "gh_read", arguments: '{"path":"b.ts"}' }] });
  });

  it("mergeName", () => {
    expect(mergeName("", "gh_read")).toBe("gh_read");
    expect(mergeName("gh_", "read")).toBe("gh_read");
    expect(mergeName("gh_read", "gh_read")).toBe("gh_read");
  });

  it("koneksi ditutup tanpa finish dan tanpa [DONE] → interrupted", async () => {
    await expect(run(sseResponse([chunk({ content: "setengah" })]))).rejects.toMatchObject({ error: { code: "interrupted" } });
  });

  it("429 → ApiError rate_limit dengan retryAfter", async () => {
    const res = new Response('{"error":{"code":"free_quota_rpm","type":"rate_limit_exceeded","message":"slow down"}}', {
      status: 429,
      headers: { "content-type": "application/json", "retry-after": "18" },
    });
    const err = await run(res).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).error).toMatchObject({ code: "rate_limit", retryAfter: 18, status: 429 });
  });

  it("gateway yang mengirim JSON utuh tetap terbaca", async () => {
    const res = new Response(JSON.stringify({ choices: [{ message: { content: "utuh", reasoning_content: "pikir" }, finish_reason: "stop" }] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
    expect(await run(res)).toEqual([
      { type: "reasoning", text: "pikir" },
      { type: "text", text: "utuh" },
      { type: "finish", reason: "stop" },
    ]);
  });

  it("SSE dengan content-type salah tetap dibaca sebagai stream", async () => {
    const res = new Response(chunk({ content: "hai" }) + `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }] })}\n\n`, {
      status: 200,
      headers: { "content-type": "application/octet-stream" },
    });
    expect(await run(res)).toEqual([{ type: "text", text: "hai" }, { type: "finish", reason: "stop" }]);
  });

  it("error di tengah stream → ApiError", async () => {
    const res = sseResponse([chunk({ content: "a" }), `data: ${JSON.stringify({ error: { message: "upstream failed" } })}\n\n`]);
    await expect(run(res)).rejects.toBeInstanceOf(ApiError);
  });

  it("dibatalkan pengguna → AbortError", async () => {
    const controller = new AbortController();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        controller.abort();
        if (init.signal?.aborted) throw new DOMException("aborted", "AbortError");
        return sseResponse([]);
      }),
    );
    const it = streamChat({ baseUrl: "https://x/v1", apiKey: "k", body: {}, signal: controller.signal });
    await expect(it.next()).rejects.toMatchObject({ name: "AbortError" });
  });

  it("stop sebelum request dimulai → AbortError tanpa fetch", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const c = new AbortController();
    c.abort();
    await expect(streamChat({ baseUrl: "https://x/v1", apiKey: "k", body: {}, signal: c.signal }).next()).rejects.toMatchObject({ name: "AbortError" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("komentar keep-alive mencegah timeout stream diam", async () => {
    const enc = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      async start(c) {
        for (let i = 0; i < 4; i++) {
          c.enqueue(enc.encode(": keep-alive\n\n"));
          await new Promise((r) => setTimeout(r, 40));
        }
        c.enqueue(enc.encode(chunk({ content: "selesai" }) + "data: [DONE]\n\n"));
        c.close();
      },
    });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } })));
    const events: StreamEvent[] = [];
    for await (const e of streamChat({ baseUrl: "https://x/v1", apiKey: "k", body: {}, signal: new AbortController().signal, stallTimeoutMs: 100 })) events.push(e);
    expect(events).toEqual([{ type: "text", text: "selesai" }, { type: "finish", reason: null }]);
  });

  it("stop saat body error dibaca → AbortError, bukan diantrekan", async () => {
    const c = new AbortController();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_u: string, init: RequestInit) => {
        // Body yang belum selesai; fetch sungguhan menggagalkannya saat sinyal dibatalkan.
        const body = new ReadableStream<Uint8Array>({
          start(ctrl) {
            init.signal?.addEventListener("abort", () => ctrl.error(new DOMException("aborted", "AbortError")));
          },
        });
        setTimeout(() => c.abort(), 10);
        return new Response(body, { status: 429, headers: { "retry-after": "5" } });
      }),
    );
    await expect(streamChat({ baseUrl: "https://x/v1", apiKey: "k", body: {}, signal: c.signal }).next()).rejects.toMatchObject({ name: "AbortError" });
  });
});
