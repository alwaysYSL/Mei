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

/** attachmentId → nomor gambar (1, 2, …) menurut urutan dibuat di seluruh percakapan (penanda lampiran:N). */
export async function imageNumbers(conversationId: string): Promise<Map<string, number>> {
  const imgs = (await attachmentsOfConversation(conversationId)).filter((a) => a.kind === "image");
  return new Map(imgs.map((a, i) => [a.id, i + 1]));
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/** Mengganti penanda lampiran:N di kode HTML dengan gambar lampiran asli (data URL). */
export async function resolveAttachmentRefs(conversationId: string, code: string): Promise<string> {
  if (!/lampiran:\d+/.test(code)) return code;
  const imgs = (await attachmentsOfConversation(conversationId)).filter((a) => a.kind === "image");
  const urls = new Map<number, string>();
  for (const m of code.matchAll(/lampiran:(\d+)/g)) {
    const n = Number(m[1]);
    if (!urls.has(n) && imgs[n - 1]) urls.set(n, await blobToDataUrl(imgs[n - 1].blob));
  }
  return code.replace(/lampiran:(\d+)/g, (m, n: string) => urls.get(Number(n)) ?? m);
}
