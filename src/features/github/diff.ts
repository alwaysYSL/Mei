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

type Chunk = { s: number; e: number; lines: string[] };

/** Perubahan terhadap `base` sebagai potongan: baris base [s, e) diganti `lines`. */
function chunks(base: string[], other: string[]): Chunk[] {
  const out: Chunk[] = [];
  let i = 0;
  let cur: Chunk | null = null;
  for (const o of ops(base, other)) {
    if (o.t === "=") {
      if (cur) out.push(cur);
      cur = null;
      i++;
      continue;
    }
    cur ??= { s: i, e: i, lines: [] };
    if (o.t === "-") {
      i++;
      cur.e = i;
    } else cur.lines.push(o.line);
  }
  if (cur) out.push(cur);
  return out;
}

const sameChunk = (a: Chunk, b: Chunk) => a.s === b.s && a.e === b.e && a.lines.length === b.lines.length && a.lines.every((l, k) => l === b.lines[k]);
const endsWithEol = (t: string) => /\r?\n$/.test(t);

/**
 * Merge tiga arah per baris (v1.10.1): perubahan Mei (`ours`) dan perubahan di branch asal (`theirs`)
 * terhadap versi yang dibaca Mei (`base`). Mengembalikan null jika keduanya mengubah baris yang sama
 * atau bersebelahan (dianggap bentrok; tidak ada penanda konflik yang ditulis ke file). Akhir baris
 * mengikuti versi terbaru branch asal.
 */
export function merge3(base: string, ours: string, theirs: string): string | null {
  if (ours === base) return theirs;
  if (theirs === base || theirs === ours) return ours;
  const b = splitLines(base);
  const mine = chunks(b, splitLines(ours));
  const other = chunks(b, splitLines(theirs));
  const all = [...mine, ...other].sort((x, y) => x.s - y.s || x.e - y.e);
  const picked: Chunk[] = [];
  for (const c of all) {
    const last = picked[picked.length - 1];
    if (last && c.s <= last.e) {
      if (sameChunk(last, c)) continue;
      return null;
    }
    picked.push(c);
  }
  const out: string[] = [];
  let i = 0;
  for (const c of picked) {
    out.push(...b.slice(i, c.s), ...c.lines);
    i = c.e;
  }
  out.push(...b.slice(i));
  const eol = theirs.includes("\r\n") ? "\r\n" : ours.includes("\r\n") && !base.includes("\r\n") ? "\r\n" : "\n";
  const trailing = endsWithEol(ours) !== endsWithEol(base) ? endsWithEol(ours) : endsWithEol(theirs);
  if (!out.length) return "";
  return out.join(eol) + (trailing ? eol : "");
}
