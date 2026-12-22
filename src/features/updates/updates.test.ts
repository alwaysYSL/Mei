import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchLatest, releaseCode } from "./updates";

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

afterEach(() => vi.unstubAllGlobals());

describe("update dari dalam aplikasi", () => {
  it("versionCode rilis sama dengan workflow rilis", () => {
    expect(releaseCode("1.9.1")).toBe(1_009_001);
    expect(releaseCode("v1.10.0")).toBe(1_010_000);
    expect(releaseCode("bukan versi")).toBeNull();
  });

  it("rilis: URL APK, SHA-256 dari digest, dan versionCode", async () => {
    vi.stubGlobal("fetch", vi.fn(async () =>
      json({
        tag_name: "v1.9.1",
        body: "Mei 1.9.1",
        html_url: "https://github.com/alwaysYSL/Mei/releases/tag/v1.9.1",
        assets: [{ name: "mei-v1.9.1.apk", browser_download_url: "https://x/mei-v1.9.1.apk", digest: "sha256:ABCDEF" }],
      }),
    ));
    expect(await fetchLatest("release")).toMatchObject({ version: "1.9.1", apkUrl: "https://x/mei-v1.9.1.apk", sha256: "abcdef", versionCode: 1_009_001 });
  });

  it("Mei Dev: build terbesar, dengan SHA-256 dan nomor build sebagai versionCode", async () => {
    vi.stubGlobal("fetch", vi.fn(async () =>
      json([
        { tag_name: "dev-build-58", prerelease: true, html_url: "p58", body: "", assets: [{ name: "mei-dev-build-58.apk", browser_download_url: "u58", digest: "sha256:58" }] },
        { tag_name: "dev-build-59", prerelease: true, html_url: "p59", body: "", assets: [{ name: "mei-dev-build-59.apk", browser_download_url: "u59", digest: "sha256:59" }] },
        { tag_name: "v1.9.1", prerelease: false, html_url: "r", body: "", assets: [{ name: "mei-v1.9.1.apk", browser_download_url: "r" }] },
      ]),
    ));
    expect(await fetchLatest("dev")).toMatchObject({ version: "59", apkUrl: "u59", sha256: "59", versionCode: 59 });
  });
});
