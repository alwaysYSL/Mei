import type { GhWorkspace } from "../../core/db/types";
import type { Tree, TreeEntry } from "./repo";

// Tiruan untuk uji modul GitHub: repo kecil di memori (blob per SHA dari isinya, tree per commit).

export const enc = (t: string) => new TextEncoder().encode(t);

export function fakeRepo(commits: Record<string, Record<string, string>>) {
  const blobs = new Map<string, Uint8Array>();
  const trees = new Map<string, Tree>();
  for (const [commit, files] of Object.entries(commits)) {
    const entries = new Map<string, TreeEntry>();
    for (const [path, text] of Object.entries(files)) {
      const sha = `blob:${text.length}:${[...text].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7)}`;
      blobs.set(sha, enc(text));
      entries.set(path, { path, mode: "100644", type: "blob", sha, size: text.length });
    }
    trees.set(commit, { commit, treeSha: `tree:${commit}`, entries, truncated: false });
  }
  return { blobs, trees };
}

export function workspace(over: Partial<GhWorkspace> = {}): GhWorkspace {
  return {
    conversationId: "c1",
    repo: "me/app",
    base: "main",
    baseSha: "C0",
    defaultBranch: "main",
    branch: null,
    prNumber: null,
    files: {},
    read: [],
    rev: 0,
    discarded: null,
    updatedAt: 0,
    ...over,
  };
}
