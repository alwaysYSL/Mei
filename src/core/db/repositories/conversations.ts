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
  await db.transaction("rw", db.conversations, db.messages, async () => {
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
          content: `Ini percakapan contoh untuk menguji tampilan.\n\nRenderer Markdown lengkap datang di Phase 4, jadi teks ini tampil apa adanya.`,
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

