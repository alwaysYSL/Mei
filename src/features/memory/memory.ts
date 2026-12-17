import { useLiveQuery } from "dexie-react-hooks";
import { db, newId } from "../../core/db/db";
import type { Memory, MemoryCategory } from "../../core/db/types";

// Ingatan Mei lintas percakapan (docs/BLUEPRINT.md 15.M). Disimpan hanya di HP, ikut cadangan, dan
// ingatan yang relevan ikut dikirim ke model bersama prompt sistem.

export const CATEGORIES: { key: MemoryCategory; label: string }[] = [
  { key: "preferensi", label: "Preferensi" },
  { key: "proyek", label: "Proyek" },
  { key: "orang", label: "Orang" },
  { key: "rutinitas", label: "Rutinitas" },
];

export const isCategory = (v: unknown): v is MemoryCategory => CATEGORIES.some((c) => c.key === v);

const MAX_TEXT = 300;
/** Batas ingatan yang dikirim per request, agar prompt tetap kecil. */
const MAX_SENT = 40;
const MAX_SENT_CHARS = 3500;

export const isExpired = (m: Memory, now = Date.now()) => m.expiresAt !== null && m.expiresAt < now;

export async function addMemory(v: { text: string; category: MemoryCategory; expiresAt?: number | null; sourceConversationId?: string | null; sourceTitle?: string | null }): Promise<Memory> {
  const now = Date.now();
  const m: Memory = {
    id: newId(),
    text: v.text.trim().slice(0, MAX_TEXT),
    category: v.category,
    expiresAt: v.expiresAt ?? null,
    sourceConversationId: v.sourceConversationId ?? null,
    sourceTitle: v.sourceTitle ?? null,
    createdAt: now,
    updatedAt: now,
  };
  await db.memories.add(m);
  return m;
}

export async function updateMemory(id: string, patch: Partial<Pick<Memory, "text" | "category" | "expiresAt">>): Promise<void> {
  await db.memories.update(id, { ...patch, ...(patch.text !== undefined ? { text: patch.text.trim().slice(0, MAX_TEXT) } : {}), updatedAt: Date.now() });
}

export async function deleteMemory(id: string): Promise<void> {
  await db.memories.delete(id);
}

export function useMemories(): Memory[] | undefined {
  return useLiveQuery(() => db.memories.orderBy("updatedAt").reverse().toArray(), []);
}

const words = (s: string) => new Set(s.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []);

/**
 * Ingatan untuk prompt sistem. Jika semuanya muat, semua dikirim; jika tidak, yang paling cocok
 * dengan pesan terakhir pengguna dan yang paling baru diutamakan.
 */
export async function memoriesForPrompt(lastUserText: string, now = Date.now()): Promise<Memory[]> {
  const all = (await db.memories.toArray()).filter((m) => !isExpired(m, now));
  const total = all.reduce((n, m) => n + m.text.length + 40, 0);
  if (all.length <= MAX_SENT && total <= MAX_SENT_CHARS) return all.sort((a, b) => a.createdAt - b.createdAt);
  const q = words(lastUserText);
  const newest = Math.max(...all.map((m) => m.updatedAt));
  const scored = all.map((m) => {
    const overlap = [...words(m.text)].filter((w) => q.has(w)).length;
    const recency = 1 - Math.min(1, (newest - m.updatedAt) / (90 * 24 * 3600 * 1000));
    return { m, score: overlap * 2 + recency + (m.category === "preferensi" ? 0.5 : 0) };
  });
  scored.sort((a, b) => b.score - a.score);
  const out: Memory[] = [];
  let chars = 0;
  for (const { m } of scored) {
    if (out.length >= MAX_SENT || chars + m.text.length + 40 > MAX_SENT_CHARS) break;
    out.push(m);
    chars += m.text.length + 40;
  }
  return out.sort((a, b) => a.createdAt - b.createdAt);
}

export function memoryBlock(list: Memory[]): string | null {
  if (!list.length) return null;
  const fmt = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return `What you remember about the user (from earlier chats; ids are for update/forget):
${list.map((m) => `- [${m.id.slice(0, 8)}] (${m.category}) ${m.text}${m.expiresAt ? ` (until ${fmt(m.expiresAt)})` : ""}`).join("\n")}`;
}

/** Id pendek di prompt (8 karakter) menjadi id penuh. */
export async function resolveMemoryId(short: string): Promise<Memory | undefined> {
  const s = short.trim().replace(/^\[|\]$/g, "");
  if (!s) return undefined;
  const exact = await db.memories.get(s);
  if (exact) return exact;
  return (await db.memories.toArray()).find((m) => m.id.startsWith(s));
}
