import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeRepo, workspace } from "./test-fakes";
import { GhError } from "./http";

vi.mock("../../core/db/db", () => ({ db: { ghWorkspaces: { get: async () => undefined, put: async () => {}, delete: async () => {} } } }));

let repo = fakeRepo({});
let heads: Record<string, string> = {};
vi.mock("./repo", () => ({
  EDIT_MAX: 1024 * 1024,
  getTree: async (_r: string, commit: string) => repo.trees.get(commit)!,
  entryAt: async (_r: string, tree: { entries: Map<string, unknown> }, path: string) => tree.entries.get(path) ?? null,
  readBlob: async (_r: string, sha: string) => repo.blobs.get(sha)!,
  decodeText: (b: Uint8Array) => ({ kind: "text", text: new TextDecoder().decode(b) }),
  branchHead: async (_r: string, branch: string) => {
    if (!heads[branch]) throw new GhError(404, "not_found", "no branch");
    return heads[branch];
  },
}));

type Call = { method: string; path: string; body?: Record<string, unknown> };
let calls: Call[] = [];
let route: (c: Call) => unknown = () => ({});
vi.mock("./http", async (orig) => {
  const real = await orig<typeof import("./http")>();
  const handle = async (path: string, opts: { method?: string; body?: Record<string, unknown> } = {}) => {
    const c = { method: opts.method ?? "GET", path, body: opts.body };
    calls.push(c);
    return route(c);
  };
  return {
    ...real,
    gh: async (path: string, opts?: { method?: string; body?: Record<string, unknown> }) => ({ status: 200, headers: new Headers(), data: await handle(path, opts) }),
    ghJson: handle,
    ghGraphql: async () => ({}),
  };
});

const { branchName, commitWorkspace, scanSecretFile, scanSecrets, syncWorkspace } = await import("./commit");

beforeEach(() => {
  calls = [];
  heads = { main: "C0" };
  repo = fakeRepo({ C0: { "a.md": "satu\ndua\ntiga\nempat\nlima\n", "b.md": "x\n" } });
});

describe("branchName", () => {
  it("selalu berawalan mei/ dan aman untuk Git", () => {
    expect(branchName("Perbaiki tombol Stop!")).toBe("mei/perbaiki-tombol-stop");
    expect(branchName("mei/ubah docs/hitung.md")).toBe("mei/ubah-docs-hitung-md");
    expect(branchName("...")).toBe("mei/perubahan");
  });
});

describe("pindai secret", () => {
  it("mengenali pola di baris dan nama file", () => {
    expect(scanSecrets("a.ts", [`const k = "ghp_${"a".repeat(36)}";`])).toEqual(["token GitHub di a.ts"]);
    expect(scanSecrets("a.ts", [`stripe = "sk_live_${"b".repeat(24)}"`])).toEqual(["kunci Stripe di a.ts"]);
    expect(scanSecretFile(".env")).toMatch(/\.env/);
    expect(scanSecretFile("config/.env.production")).toMatch(/\.env/);
    expect(scanSecretFile(".env.example")).toBeNull();
    expect(scanSecretFile("android/keystore/rilis.jks")).toMatch(/keystore/);
    expect(scanSecretFile("src/key.ts")).toBeNull();
  });
});

describe("commitWorkspace", () => {
  const changed = () => workspace({ files: { "a.md": { status: "modified", content: "SATU\n", baseSha: repo.trees.get("C0")!.entries.get("a.md")!.sha, mode: "100644" } } });

  it("PR gagal dibuka: branch disimpan, percobaan berikutnya memakai branch yang sama", async () => {
    let prFails = true;
    route = (c) => {
      if (c.path.endsWith("/git/trees")) return { sha: "T1" };
      if (c.path.endsWith("/git/commits") && c.method === "POST") return { sha: "C1" };
      if (c.path.endsWith("/git/refs")) {
        heads["mei/ubah-a"] = "C1";
        return {};
      }
      if (c.path.endsWith("/git/commits/C1")) return { sha: "C1", tree: { sha: "T1" }, parents: [{ sha: "C0" }] };
      if (c.path.endsWith("/pulls") && c.method === "POST") {
        if (prFails) throw new GhError(0, "network", "Tidak bisa terhubung ke GitHub.");
        throw new GhError(422, "invalid", "A pull request already exists");
      }
      if (c.path.includes("/pulls?state=open&head=")) return [{ number: 7, html_url: "https://github.com/me/app/pull/7", title: "Ubah a" }];
      throw new Error(`tak terduga: ${c.method} ${c.path}`);
    };
    const w = changed();
    await expect(commitWorkspace(w, { message: "Ubah a", branch: "ubah-a" })).rejects.toThrow(/reuses this branch/);
    expect(w.branch).toBe("mei/ubah-a");
    expect(w.prNumber).toBeNull();
    expect(Object.keys(w.files)).toEqual(["a.md"]);

    prFails = false;
    calls = [];
    const r = await commitWorkspace(w, { message: "Ubah a", branch: "lain" });
    expect(r).toMatchObject({ branch: "mei/ubah-a", prNumber: 7, sha: "C1", created: false });
    // Tidak ada branch atau commit baru.
    expect(calls.some((c) => c.path.endsWith("/git/refs"))).toBe(false);
    expect(calls.some((c) => c.path.endsWith("/git/commits") && c.method === "POST")).toBe(false);
    expect(w).toMatchObject({ base: "mei/ubah-a", baseSha: "C1", prNumber: 7, files: {} });
  });

  it("perubahan bertambah setelah PR gagal: commit baru di atas branch itu tanpa force", async () => {
    heads["mei/ubah-a"] = "C1";
    route = (c) => {
      if (c.path.endsWith("/git/trees")) return { sha: "T2" };
      if (c.path.endsWith("/git/commits/C1")) return { sha: "C1", tree: { sha: "T1" }, parents: [{ sha: "C0" }] };
      if (c.path.endsWith("/git/commits") && c.method === "POST") return { sha: "C2" };
      if (c.path.includes("/git/refs/heads/") && c.method === "PATCH") return {};
      if (c.path.endsWith("/pulls") && c.method === "POST") return { number: 8, html_url: "u" };
      throw new Error(`tak terduga: ${c.method} ${c.path}`);
    };
    const w = { ...changed(), branch: "mei/ubah-a" };
    const r = await commitWorkspace(w, { message: "Ubah a lagi" });
    expect(r).toMatchObject({ branch: "mei/ubah-a", prNumber: 8, sha: "C2", created: true });
    expect(calls.find((c) => c.method === "POST" && c.path.endsWith("/git/commits"))!.body!.parents).toEqual(["C1"]);
    expect(calls.find((c) => c.method === "PATCH")!.body).toEqual({ sha: "C2", force: false });
  });
});

describe("syncWorkspace", () => {
  it("menggabungkan baris berbeda, mengeluarkan yang bentrok dengan diff", async () => {
    repo = fakeRepo({
      C0: { "a.md": "satu\ndua\ntiga\nempat\nlima\n", "b.md": "x\n", "c.md": "tetap\n" },
      C9: { "a.md": "satu\ndua\ntiga\nempat\nLIMA\n", "b.md": "y\n", "c.md": "tetap\n" },
    });
    heads.main = "C9";
    const e = repo.trees.get("C0")!.entries;
    const w = workspace({
      files: {
        "a.md": { status: "modified", content: "SATU\ndua\ntiga\nempat\nlima\n", baseSha: e.get("a.md")!.sha, mode: "100644" },
        "b.md": { status: "modified", content: "z\n", baseSha: e.get("b.md")!.sha, mode: "100644" },
        "c.md": { status: "modified", content: "berubah\n", baseSha: e.get("c.md")!.sha, mode: "100644" },
      },
    });
    const r = await syncWorkspace(w);
    expect(r.kept).toEqual(["c.md"]);
    expect(r.merged).toEqual(["a.md"]);
    expect(w.files["a.md"].content).toBe("SATU\ndua\ntiga\nempat\nLIMA\n");
    expect(w.files["a.md"].baseSha).toBe(repo.trees.get("C9")!.entries.get("a.md")!.sha);
    expect(r.dropped.map((d) => d.path)).toEqual(["b.md"]);
    expect(r.dropped[0].diff).toContain("+ z");
    expect(w.files["b.md"]).toBeUndefined();
    expect(w.baseSha).toBe("C9");
  });
});
