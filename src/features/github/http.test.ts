import { beforeEach, describe, expect, it, vi } from "vitest";

const fetches: { url: string; headers: Record<string, string>; method: string }[] = [];
let respond: (url: string) => Response = () => new Response("{}");
vi.mock("../../core/api/provider-fetch", () => ({
  appFetch: async (url: string, init: RequestInit) => {
    fetches.push({ url, headers: init.headers as Record<string, string>, method: String(init.method) });
    return respond(url);
  },
}));
vi.mock("./auth", () => ({
  accessToken: async () => "ghu_token",
  renewAfter401: async () => "ghu_baru",
  GhAuthError: class extends Error {},
}));

const { gh, ghJson, ghPages, clearEtags } = await import("./http");
const json = (d: unknown, headers: Record<string, string> = {}, status = 200) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json", ...headers } });

beforeEach(() => {
  fetches.length = 0;
  clearEtags();
});

describe("klien GitHub", () => {
  it("redirect ke domain lain diikuti tanpa Authorization", async () => {
    respond = (url) => (url.includes("api.github.com") ? new Response(null, { status: 302, headers: { location: "https://pipelines.actions.githubusercontent.com/log?sig=1" } }) : new Response("isi log"));
    const r = await gh<ArrayBuffer>("/repos/me/app/actions/jobs/1/logs", { binary: true });
    expect(new TextDecoder().decode(r.data)).toBe("isi log");
    expect(fetches[0].headers.Authorization).toBe("Bearer ghu_token");
    expect(fetches[1].headers.Authorization).toBeUndefined();
  });

  it("401: token diperbarui sekali lalu diulang", async () => {
    let n = 0;
    respond = () => (n++ === 0 ? json({ message: "Bad credentials" }, {}, 401) : json({ ok: true }));
    expect(await ghJson("/user")).toEqual({ ok: true });
    expect(fetches[1].headers.Authorization).toBe("Bearer ghu_baru");
  });

  it("ETag: 304 memakai data yang diingat", async () => {
    respond = () => json({ v: 1 }, { etag: '"a"' });
    await ghJson("/repos/me/app/commits/x/status", { etag: true });
    respond = () => new Response(null, { status: 304 });
    expect(await ghJson("/repos/me/app/commits/x/status", { etag: true })).toEqual({ v: 1 });
    expect(fetches[1].headers["If-None-Match"]).toBe('"a"');
  });

  it("404 menjadi not_found, batas utama habis menjadi rate_limit tanpa menunggu lama", async () => {
    respond = () => json({ message: "Not Found" }, {}, 404);
    await expect(ghJson("/repos/me/x")).rejects.toMatchObject({ code: "not_found" });
    respond = () => json({ message: "API rate limit exceeded" }, { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(Math.floor(Date.now() / 1000) + 3600) }, 403);
    await expect(ghJson("/repos/me/x")).rejects.toMatchObject({ code: "rate_limit" });
  });

  it("ghPages mengikuti header Link", async () => {
    respond = (url) => (url.includes("page=2") ? json([3]) : json([1, 2], { link: '<https://api.github.com/x?page=2>; rel="next"' }));
    expect(await ghPages("/x", (d) => d as number[])).toEqual([1, 2, 3]);
  });
});
