import { describe, expect, it, vi } from "vitest";
import type { Tree } from "./repo";

const requested: string[] = [];
vi.mock("./http", async (orig) => ({
  ...(await orig<typeof import("./http")>()),
  ghJson: async (path: string) => {
    requested.push(path);
    if (path.endsWith("/git/trees/ROOT")) return { tree: [{ path: "src", mode: "040000", type: "tree", sha: "SRC" }] };
    if (path.endsWith("/git/trees/SRC")) return { tree: [{ path: "besar.ts", mode: "100755", type: "blob", sha: "B1", size: 10 }] };
    throw new Error(path);
  },
}));

const { entryAt } = await import("./repo");

describe("entryAt", () => {
  it("daftar terpotong: path yang tidak terdaftar dicari per folder", async () => {
    const tree: Tree = { commit: "C", treeSha: "ROOT", entries: new Map(), truncated: true };
    expect(await entryAt("me/app", tree, "src/besar.ts")).toMatchObject({ path: "src/besar.ts", sha: "B1", mode: "100755" });
    expect(await entryAt("me/app", tree, "src/tidak.ts")).toBeNull();
  });

  it("daftar lengkap: tidak ada permintaan tambahan", async () => {
    requested.length = 0;
    const tree: Tree = { commit: "C", treeSha: "ROOT", entries: new Map(), truncated: false };
    expect(await entryAt("me/app", tree, "src/besar.ts")).toBeNull();
    expect(requested).toEqual([]);
  });
});
