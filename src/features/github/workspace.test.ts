import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeRepo, workspace } from "./test-fakes";

const store = new Map<string, unknown>();
vi.mock("../../core/db/db", () => ({
  db: {
    ghWorkspaces: {
      get: async (id: string) => structuredClone(store.get(id)),
      put: async (ws: { conversationId: string }) => {
        // Jeda kecil agar penyimpanan yang bersamaan benar-benar saling menyela.
        await new Promise((r) => setTimeout(r, 5));
        store.set(ws.conversationId, structuredClone(ws));
      },
      delete: async (id: string) => store.delete(id),
    },
  },
}));

let repo = fakeRepo({});
vi.mock("./repo", () => ({
  EDIT_MAX: 1024 * 1024,
  getTree: async (_r: string, commit: string) => repo.trees.get(commit)!,
  entryAt: async (_r: string, tree: { entries: Map<string, unknown> }, path: string) => tree.entries.get(path) ?? null,
  readBlob: async (_r: string, sha: string) => repo.blobs.get(sha)!,
  decodeText: (b: Uint8Array) => ({ kind: "text", text: new TextDecoder().decode(b) }),
  branchHead: async () => "C0",
}));

const ws$ = await import("./workspace");

beforeEach(() => {
  store.clear();
  repo = fakeRepo({ C0: { "src/a.ts": "const a = 1;\r\nconst b = 2;\r\n", "README.md": "# App" } });
});

describe("cleanPath", () => {
  it("menolak path berbahaya", () => {
    expect(ws$.cleanPath("./src/a.ts")).toBe("src/a.ts");
    expect(() => ws$.cleanPath("../x")).toThrow();
    expect(() => ws$.cleanPath("/etc/passwd")).toThrow();
    expect(() => ws$.cleanPath(".git/config")).toThrow();
    expect(() => ws$.cleanPath("")).toThrow();
  });
});

describe("editFile", () => {
  it("wajib dibaca dulu", async () => {
    await expect(ws$.editFile(workspace(), "src/a.ts", "1", "3", false)).rejects.toThrow(/gh_read/);
  });

  it("mengganti tepat satu kali dan mempertahankan CRLF", async () => {
    const w = workspace({ read: ["src/a.ts"] });
    await ws$.editFile(w, "src/a.ts", "const b = 2;", "const b = 3;", false);
    expect(w.files["src/a.ts"].content).toBe("const a = 1;\r\nconst b = 3;\r\n");
  });

  it("menolak teks yang tidak cocok atau muncul lebih dari sekali", async () => {
    const w = workspace({ read: ["src/a.ts"] });
    await expect(ws$.editFile(w, "src/a.ts", "tidak ada", "x", false)).rejects.toThrow(/not found/);
    await expect(ws$.editFile(w, "src/a.ts", "const", "let", false)).rejects.toThrow(/2 times/);
    expect((await ws$.editFile(w, "src/a.ts", "const", "let", true)).count).toBe(2);
  });

  it("kembali sama dengan aslinya: perubahan hilang", async () => {
    const w = workspace({ read: ["README.md"] });
    await ws$.editFile(w, "README.md", "# App", "# Mei", false);
    await ws$.editFile(w, "README.md", "# Mei", "# App", false);
    expect(ws$.pendingCount(w)).toBe(0);
  });
});

describe("writeFile", () => {
  it("menolak workflow dan file lama yang belum dibaca", async () => {
    await expect(ws$.writeFile(workspace(), ".github/workflows/ci.yml", "x")).rejects.toThrow(/workflows/);
    await expect(ws$.writeFile(workspace(), "README.md", "x")).rejects.toThrow(/already exists/);
    const w = workspace();
    expect((await ws$.writeFile(w, "baru.md", "hai")).created).toBe(true);
  });
});

describe("wsBytes", () => {
  it("menghitung byte UTF-8, bukan panjang string", () => {
    expect(ws$.wsBytes(workspace({ files: { "a.md": { status: "added", content: "é", baseSha: null, mode: "100644" } } }))).toBe(2);
  });
});

describe("markRead", () => {
  it("baca bersamaan tidak saling menimpa daftar read", async () => {
    await ws$.saveWorkspace(workspace());
    await Promise.all(["a", "b", "c", "d"].map((p) => ws$.markRead("c1", p)));
    expect((await ws$.getWorkspace("c1"))!.read.sort()).toEqual(["a", "b", "c", "d"]);
  });
});
