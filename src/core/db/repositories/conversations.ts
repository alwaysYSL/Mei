import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db";
import type { Conversation, Message } from "../types";

export function useConversations(): Conversation[] | null {
  return useLiveQuery(() => db.conversations.orderBy("updatedAt").reverse().filter((c) => !c.archived).toArray(), [], null);
}

/** `undefined` selama memuat, `null` jika tidak ditemukan. */
export function useConversation(id: string | undefined): Conversation | null | undefined {
  return useLiveQuery(async () => (id ? ((await db.conversations.get(id)) ?? null) : null), [id]);
}

export async function renameConversation(id: string, title: string) {
  await db.conversations.update(id, { title: title.trim() || "Tanpa judul", titleSource: "user", updatedAt: Date.now() });
}

export async function setPinned(id: string, pinned: boolean) {
  await db.conversations.update(id, { pinned });
}

export async function deleteConversation(id: string) {
  await db.transaction("rw", [db.conversations, db.messages, db.attachments, db.ghWorkspaces, db.promptLog], async () => {
    await db.attachments.where("conversationId").equals(id).delete();
    await db.promptLog.where("conversationId").equals(id).delete();
    // Workspace GitHub chat ini (perubahan yang belum di-commit) ikut terhapus.
    await db.ghWorkspaces.delete(id);
    await db.messages.where("conversationId").equals(id).delete();
    await db.conversations.delete(id);
  });
}

export function useMessages(conversationId: string | undefined): Message[] | null {
  return useLiveQuery(
    () =>
      conversationId
        ? db.messages.where("[conversationId+createdAt]").between([conversationId, -Infinity], [conversationId, Infinity]).toArray()
        : [],
    [conversationId],
    null,
  );
}

/**
 * Jalur pesan yang sedang tampil: dari currentLeafId menelusuri parentId ke atas
 * (blueprint 7.E). Semua pesan dimuat lalu pohonnya disusun di memori.
 */
export function activePath(messages: Message[], leafId: string | null): Message[] {
  const byId = new Map(messages.map((m) => [m.id, m]));
  const path: Message[] = [];
  let cur = leafId ? byId.get(leafId) : undefined;
  while (cur) {
    path.push(cur);
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }
  return path.reverse();
}

export interface SearchHit {
  /** Cuplikan isi pesan di sekitar kata yang dicari; kosong jika hanya judul yang cocok. */
  snippet: string;
}

const SNIPPET_BEFORE = 28;
const SNIPPET_AFTER = 70;

/** Cuplikan satu baris di sekitar kecocokan pertama. */
export function makeSnippet(content: string, q: string): string {
  const flat = content.replace(/[`*_#>|]+/g, "").replace(/\s+/g, " ").trim();
  const i = flat.toLowerCase().indexOf(q);
  if (i < 0) return "";
  const start = Math.max(0, i - SNIPPET_BEFORE);
  const end = Math.min(flat.length, i + q.length + SNIPPET_AFTER);
  return `${start > 0 ? "…" : ""}${flat.slice(start, end).trim()}${end < flat.length ? "…" : ""}`;
}

/**
 * Mencari di judul dan isi pesan (docs/BLUEPRINT.md 4.F). Semua cabang ikut dicari.
 * Mengembalikan conversationId → cuplikan pesan pertama yang cocok.
 */
export async function searchConversations(query: string): Promise<Map<string, SearchHit>> {
  const q = query.trim().toLowerCase();
  const out = new Map<string, SearchHit>();
  if (!q) return out;
  const convs = await db.conversations.filter((c) => !c.archived).toArray();
  const byId = new Map(convs.map((c) => [c.id, c]));
  for (const c of convs) if (c.title.toLowerCase().includes(q)) out.set(c.id, { snippet: "" });
  await db.messages
    .filter((m) => byId.has(m.conversationId) && m.content.toLowerCase().includes(q))
    .each((m) => {
      const hit = out.get(m.conversationId);
      if (!hit || !hit.snippet) out.set(m.conversationId, { snippet: makeSnippet(m.content, q) });
    });
  return out;
}

/** Kunci anak di peta pohon. Pesan pertama (parentId null) dikelompokkan di bawah ROOT. */
const ROOT = "\u0000root";

/** parentId → anak-anaknya, urut dari yang tertua (urutan cabang ‹ 1/3 ›). */
export function childrenMap(messages: Message[]): Map<string, Message[]> {
  const map = new Map<string, Message[]>();
  for (const m of messages) {
    const k = m.parentId ?? ROOT;
    const list = map.get(k);
    if (list) list.push(m);
    else map.set(k, [m]);
  }
  for (const list of map.values()) list.sort((a, b) => a.createdAt - b.createdAt);
  return map;
}

/** Saudara sebuah pesan (termasuk dirinya), yaitu alternatif hasil regenerate atau edit. */
export function siblingsOf(kids: Map<string, Message[]>, m: Message): Message[] {
  return kids.get(m.parentId ?? ROOT) ?? [m];
}

/**
 * Leaf yang dibuka saat pindah ke sebuah cabang: ujung terdalam yang terakhir diperbarui di bawah
 * pesan itu, sehingga kembali ke cabang lama membuka percakapan lanjutannya juga.
 */
export function latestLeaf(kids: Map<string, Message[]>, from: Message): Message {
  let best = from;
  const stack = [from];
  while (stack.length) {
    const cur = stack.pop()!;
    const children = kids.get(cur.id);
    if (!children?.length) {
      if (best === from || cur.updatedAt > best.updatedAt) best = cur;
      continue;
    }
    stack.push(...children);
  }
  return best;
}

/** Menampilkan cabang lain: currentLeafId diarahkan ke ujung cabang `targetId`. */
export async function switchBranch(conversationId: string, targetId: string) {
  const all = await db.messages.where("conversationId").equals(conversationId).toArray();
  const target = all.find((m) => m.id === targetId);
  if (!target) return;
  const leaf = latestLeaf(childrenMap(all), target);
  await db.conversations.update(conversationId, { currentLeafId: leaf.id });
}

/**
 * Pesan berstatus "streaming" atau "queued" saat aplikasi dibuka berarti stream atau antrean
 * sebelumnya terputus (aplikasi ditutup). Ditandai "interrupted" agar bisa diulang.
 */
export async function markStaleStreamsInterrupted() {
  await db.messages
    .filter((m) => m.status === "streaming" || m.status === "queued")
    .modify({ status: "interrupted", error: { code: "interrupted", message: "" }, updatedAt: Date.now() });
}

// ---- Data contoh untuk Mei Dev (alat pengembang di pengaturan) ----

const SAMPLE_TITLES: [string, number, boolean][] = [
  ["Rencana arsitektur Mei", 0.2, true],
  ["React vs Vue untuk Capacitor", 0.05, false],
  ["Ringkasan bab 3 Sejarah Islam", 0.3, false],
  ["Resep rendang tanpa santan", 1.2, false],
  ["Rumus kemiringan Borobudur", 1.4, false],
  ["Liburan 3 hari di Yogyakarta", 3, false],
  ["Cara kerja Android Keystore", 4.5, false],
  ["Parser SSE di TypeScript", 6, false],
  ["Belajar regex dasar", 12, false],
];

export const SAMPLE_PREFIX = "sample-";

export async function seedSampleConversations() {
  const now = Date.now();
  const day = 86_400_000;
  await db.transaction("rw", db.conversations, db.messages, async () => {
    for (const [i, [title, daysAgo, pinned]] of SAMPLE_TITLES.entries()) {
      const id = `${SAMPLE_PREFIX}${i}`;
      const t = now - daysAgo * day;
      const userId = `${id}-u`;
      const meiId = `${id}-a`;
      await db.messages.bulkPut([
        {
          id: userId, conversationId: id, parentId: null, role: "user", content: title, reasoning: null,
          status: "complete", error: null, finishReason: null, providerId: null, modelId: null, usage: null, createdAt: t, updatedAt: t,
        },
        {
          id: meiId, conversationId: id, parentId: userId, role: "assistant",
          content: `Ini percakapan **contoh** untuk menguji tampilan sidebar dan riwayat.\n\nHapus lewat *Pengaturan → Alat pengembang*.`,
          reasoning: null, status: "complete", error: null, finishReason: "stop", providerId: null, modelId: null, usage: null,
          createdAt: t + 1000, updatedAt: t + 1000,
        },
      ]);
      await db.conversations.put({
        id, title, titleSource: "user", modelRef: null, persona: "mei", customInstructions: "", params: {},
        currentLeafId: meiId, pinned, archived: false, createdAt: t, updatedAt: t + 1000,
      });
    }
  });
}

export async function removeSampleConversations() {
  await db.transaction("rw", db.conversations, db.messages, async () => {
    const ids = (await db.conversations.toCollection().primaryKeys()).filter((k) => k.startsWith(SAMPLE_PREFIX));
    await db.messages.where("conversationId").anyOf(ids).delete();
    await db.conversations.bulkDelete(ids);
  });
}

