import { db } from "../../core/db/db";
import type { UndoOp } from "../../core/db/types";
import { Phone } from "../../core/platform/phone";
import { deleteReminder, restoreReminder } from "../reminders/reminders";
import { moveToTrash, restoreFromTrash } from "./trash";

// Urungkan aksi dari kartu "Selesai" (docs/BLUEPRINT.md 15.H). Langkah dibalik dari yang terakhir.
// File salinan dan folder baru tidak dihapus permanen, tetapi dipindah ke Sampah Mei.

async function runUndo(op: UndoOp): Promise<void> {
  switch (op.op) {
    case "move":
      return Phone.fileOp({ op: "move", from: op.from, to: op.to });
    case "restore":
      await restoreFromTrash(op.trashId);
      return;
    case "remove": {
      const s = await Phone.stat({ path: op.path });
      if (s.exists) await moveToTrash(op.path, s.file?.size ?? 0);
      return;
    }
    case "event-delete":
      await Phone.calendarWrite({ op: "delete", id: op.id });
      return;
    case "event-update":
      await Phone.calendarWrite({ op: "update", id: op.id, event: op.before });
      return;
    case "event-insert":
      await Phone.calendarWrite({ op: "insert", calendarId: op.calendarId, event: op.event });
      return;
    case "reminder-cancel":
      await deleteReminder(op.id);
      return;
    case "event-exception-delete":
      // Menghapus event pengecualian mengembalikan kejadian acara berulang itu.
      await Phone.calendarWrite({ op: "delete", id: op.id });
      return;
    case "contact-delete-raw":
      await Phone.contactWrite({ op: "deleteRaw", rawId: op.rawId });
      return;
    case "contact-update":
      await Phone.contactWrite({ op: "update", id: op.id, kind: op.kind, oldValue: op.oldValue, newValue: op.newValue });
      return;
    case "reminder-restore":
      await restoreReminder(op.reminder);
      return;
  }
}

/** Mengurungkan aksi di langkah `stepId` pada jawaban `messageId`. Mengembalikan jumlah yang gagal. */
export async function undoStep(messageId: string, stepId: string): Promise<number> {
  const msg = await db.messages.get(messageId);
  const step = msg?.toolSteps?.find((s) => s.id === stepId);
  const a = step?.approval;
  if (!msg || !step || !a?.undo?.length || a.undone) return 0;
  let failed = 0;
  for (const op of [...a.undo].reverse()) {
    try {
      await runUndo(op);
    } catch {
      failed++;
    }
  }
  // Langkah dibaca ulang agar perubahan lain di pesan ini (misalnya jawaban yang masih mengalir) tidak tertimpa.
  await db.transaction("rw", db.messages, db.actions, async () => {
    const cur = await db.messages.get(messageId);
    if (!cur?.toolSteps) return;
    await db.messages.update(messageId, {
      toolSteps: cur.toolSteps.map((s) => (s.id === stepId && s.approval ? { ...s, approval: { ...s.approval, undone: true } } : s)),
    });
    if (a.actionId) await db.actions.update(a.actionId, { undone: true });
  });
  return failed;
}
