import type { DiffHunk } from "../../core/db/types";

// Diff per baris untuk workspace GitHub (v1.8). Awalan dan akhiran yang sama dipangkas dulu, lalu
// bagian tengah dibandingkan dengan LCS. Bagian tengah yang sangat besar ditampilkan sebagai satu
// blok "hapus semua, tambah semua" agar HP tidak berat.

const CONTEXT = 2;
const MAX_CELLS = 4_000_000;

type Op = { t: "=" | "-" | "+"; line: string };

export function splitLines(text: string): string[] {
  if (text === "") return [];
  const lines = text.split(/\r?\n/);
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
}

function ops(a: string[], b: string[]): Op[] {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const head: Op[] = a.slice(0, start).map((line) => ({ t: "=", line }));
  const tail: Op[] = a.slice(endA).map((line) => ({ t: "=", line }));
  const ma = a.slice(start, endA);
  const mb = b.slice(start, endB);
  let mid: Op[];
  if (ma.length * mb.length > MAX_CELLS) {
    mid = [...ma.map((line) => ({ t: "-" as const, line })), ...mb.map((line) => ({ t: "+" as const, line }))];
  } else {
    const n = ma.length;
    const m = mb.length;
    const w = m + 1;
    const dp = new Uint32Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i * w + j] = ma[i] === mb[j] ? dp[(i + 1) * w + j + 1] + 1 : Math.max(dp[(i + 1) * w + j], dp[i * w + j + 1]);
    mid = [];
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (ma[i] === mb[j]) {
        mid.push({ t: "=", line: ma[i] });
        i++;
        j++;
      } else if (dp[(i + 1) * w + j] >= dp[i * w + j + 1]) mid.push({ t: "-", line: ma[i++] });
      else mid.push({ t: "+", line: mb[j++] });
    }
    while (i < n) mid.push({ t: "-", line: ma[i++] });
    while (j < m) mid.push({ t: "+", line: mb[j++] });
  }
  return [...head, ...mid, ...tail];
}

/** Hunk dengan 2 baris konteks; `maxHunks` membatasi panjang kartu. */
export function diffText(oldText: string, newText: string, maxHunks = 12): { hunks: DiffHunk[]; add: number; del: number } {
  const list = ops(splitLines(oldText), splitLines(newText));
  let add = 0;
  let del = 0;
  for (const o of list) {
    if (o.t === "+") add++;
    else if (o.t === "-") del++;
  }
  const hunks: DiffHunk[] = [];
  let k = 0;
  let oldLine = 1;
  const lineAt: number[] = [];
  for (const o of list) {
    lineAt.push(oldLine);
    if (o.t !== "+") oldLine++;
  }
  while (k < list.length && hunks.length < maxHunks) {
    if (list[k].t === "=") {
      k++;
      continue;
    }
    const startCtx = Math.max(0, k - CONTEXT);
    const before = list.slice(startCtx, k).map((o) => o.line);
    const dels: string[] = [];
    const adds: string[] = [];
    let end = k;
    while (end < list.length && list[end].t !== "=") {
      if (list[end].t === "-") dels.push(list[end].line);
      else adds.push(list[end].line);
      end++;
    }
    const after: string[] = [];
    for (let x = end; x < list.length && after.length < CONTEXT && list[x].t === "="; x++) after.push(list[x].line);
    hunks.push({ before, del: dels, add: adds, after, at: lineAt[startCtx] });
    const lastChange = end - 1;
    k = lastChange + 1;
  }
  return { hunks, add, del };
}
