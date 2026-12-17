import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db";
import type { Attachment } from "../types";

// Lampiran pesan (docs/BLUEPRINT.md 15.B).

const EMPTY = new Map<string, Attachment[]>();

/** messageId → lampiran (urut seperti saat dipilih) untuk satu percakapan. */
export function useConversationAttachments(conversationId: string | undefined): Map<string, Attachment[]> {
  return (
    useLiveQuery(
      async () => {
        if (!conversationId) return EMPTY;
        const all = await db.attachments.where("conversationId").equals(conversationId).sortBy("createdAt");
        const map = new Map<string, Attachment[]>();
        for (const a of all) {
          const list = map.get(a.messageId);
          if (list) list.push(a);
          else map.set(a.messageId, [a]);
        }
        return map;
      },
      [conversationId],
      EMPTY,
    ) ?? EMPTY
  );
}

export async function attachmentsOfConversation(conversationId: string): Promise<Attachment[]> {
  return db.attachments.where("conversationId").equals(conversationId).sortBy("createdAt");
}
