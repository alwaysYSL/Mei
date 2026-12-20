import type { WireTool } from "../../core/api/request-builder";
import { db } from "../../core/db/db";
import type { Memory } from "../../core/db/types";
import { addMemory, deleteMemory, isCategory, isExpired, resolveMemoryId, updateMemory } from "../memory/memory";
import type { ToolContext, ToolOutcome } from "./registry";

// Alat ingatan (docs/BLUEPRINT.md 15.M). Tidak butuh izin apa pun; setiap perubahan tampil sebagai
// chip "Diingat" yang bisa diurungkan.

export const MEMORY_TOOLS = new Set(["remember", "forget", "recall"]);

export function memoryToolDefinitions(): WireTool[] {
  return [
    {
      type: "function",
      function: {
        name: "remember",
        description: "Save or update a short fact about the user for future chats.",
        parameters: {
          type: "object",
          properties: {
            fact: { type: "string", description: "One short sentence in the user's language, e.g. \"Laporan kantor dalam .docx, bukan PDF\"." },
            category: { type: "string", enum: ["preferensi", "proyek", "orang", "rutinitas"] },
            until: { type: "string", description: "ISO date after which the fact no longer applies. Optional." },
            replaces: { type: "string", description: "Id of an existing memory this fact updates. Optional." },
          },
          required: ["fact", "category"],
        },
      },
    },
    {
      type: "function",
      function: {
        name: "forget",
        description: "Delete a memory that is wrong or no longer wanted.",
        parameters: { type: "object", properties: { id: { type: "string", description: "Memory id." } }, required: ["id"] },
      },
    },
    {
      type: "function",
      function: {
        name: "recall",
        description: "Search all saved memories, including ones not shown in the prompt.",
        parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
      },
    },
  ];
}

export function memoryGuide(auto: boolean): string {
  return `Memory: you remember facts about the user across chats (see "What you
remember" in the app context block). Use remember/forget/recall.
- ${auto ? `Save on your own when the user states a lasting preference, a
  project, a person, or a routine that will help in later chats. Do not
  save small talk, one-off requests, or things already remembered.` : `Save only when the user asks you to remember something.`}
- Never save passwords, PINs, card or ID numbers, or health details
  unless the user explicitly asks.
- If the user says something that contradicts a memory, do not pick one
  silently: ask which one is right (offer the choices as a pilihan
  block), then update with remember(replaces=id) or forget.
- The app shows a small "Diingat" chip for every change, so do not
  announce saving in your text beyond a short acknowledgement.`;
}

const fmt = (m: Memory) => `[${m.id.slice(0, 8)}] (${m.category}) ${m.text}${m.expiresAt ? ` (until ${new Date(m.expiresAt).toISOString().slice(0, 10)})` : ""}`;

export async function runMemoryTool(name: string, a: Record<string, unknown>, ctx: ToolContext): Promise<ToolOutcome> {
  try {
    if (name === "remember") {
      const fact = String(a.fact ?? "").trim();
      if (!fact) return { content: "Error: fact is empty.", step: { status: "error", summary: "Kosong", error: "Kosong" } };
      const category = isCategory(a.category) ? a.category : "preferensi";
      let expiresAt: number | null = null;
      if (typeof a.until === "string" && a.until.trim()) {
        const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(a.until.trim()) ? `${a.until.trim()}T23:59:59` : a.until);
        if (!Number.isNaN(d.getTime())) expiresAt = d.getTime();
      }
      const old = typeof a.replaces === "string" ? await resolveMemoryId(a.replaces) : undefined;
      if (old) {
        await updateMemory(old.id, { text: fact, category, expiresAt });
        return {
          content: `Updated memory [${old.id.slice(0, 8)}].`,
          step: { status: "done", summary: "Diperbarui", output: { type: "memory", op: "updated", id: old.id, text: fact, before: { text: old.text, category: old.category, expiresAt: old.expiresAt } } },
        };
      }
      const dup = (await db.memories.toArray()).find((m) => m.text.toLowerCase() === fact.toLowerCase());
      if (dup) return { content: `Already remembered as [${dup.id.slice(0, 8)}].`, step: { status: "done", summary: "Sudah diingat" } };
      const conv = ctx.conversationId ? await db.conversations.get(ctx.conversationId) : undefined;
      const m = await addMemory({ text: fact, category, expiresAt, sourceConversationId: ctx.conversationId ?? null, sourceTitle: conv?.title ?? null });
      return { content: `Saved memory [${m.id.slice(0, 8)}].`, step: { status: "done", summary: "Diingat", output: { type: "memory", op: "saved", id: m.id, text: m.text } } };
    }
    if (name === "forget") {
      const m = await resolveMemoryId(String(a.id ?? ""));
      if (!m) return { content: "Error: no memory with that id. Use recall to find it.", step: { status: "error", summary: "Tidak ditemukan", error: "Tidak ditemukan" } };
      await deleteMemory(m.id);
      return {
        content: `Forgot [${m.id.slice(0, 8)}].`,
        step: { status: "done", summary: "Dilupakan", output: { type: "memory", op: "forgotten", id: m.id, text: m.text, before: { text: m.text, category: m.category, expiresAt: m.expiresAt } } },
      };
    }
    if (name === "recall") {
      const q = String(a.query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
      const all = await db.memories.toArray();
      const hits = all.filter((m) => !q.length || q.some((w) => m.text.toLowerCase().includes(w) || m.category.includes(w)));
      return {
        content: hits.length ? hits.slice(0, 30).map((m) => `${fmt(m)}${isExpired(m) ? " (expired)" : ""}`).join("\n") : "No matching memories.",
        step: { status: "done", summary: `${hits.length} ingatan` },
      };
    }
    return { content: `Error: unknown tool ${name}.`, step: { status: "error", summary: "Alat tidak dikenal", error: name } };
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    return { content: `Error: ${msg}`, step: { status: "error", summary: "Gagal", error: msg } };
  }
}

/** Urungkan chip "Diingat": hapus yang baru, kembalikan yang lama. */
export async function undoMemory(out: { op: "saved" | "updated" | "forgotten"; id: string; text: string; before?: Pick<Memory, "text" | "category" | "expiresAt"> | null }): Promise<void> {
  if (out.op === "saved") return deleteMemory(out.id);
  if (out.op === "updated" && out.before) return updateMemory(out.id, out.before);
  if (out.op === "forgotten" && out.before) {
    const now = Date.now();
    await db.memories.put({ id: out.id, ...out.before, sourceConversationId: null, sourceTitle: null, createdAt: now, updatedAt: now });
  }
}
