import { newId } from "../../core/db/db";
import { useUi } from "../../stores/ui";
import { MAX_ATTACHMENTS, processFile, type PendingAttachment } from "./process";

// Menambahkan file ke lampiran draf (composer, kartu file, dan "Bagikan ke Mei"). File langsung tampil
// di baki lampiran dan diproses di latar belakang. Mengembalikan jumlah file yang tidak muat.

export function attachFiles(key: string, files: File[]): number {
  const ui = useUi.getState();
  const room = Math.max(0, MAX_ATTACHMENTS - (ui.pending[key]?.length ?? 0));
  const chosen = files.slice(0, room);
  const items: PendingAttachment[] = chosen.map((f) => ({
    id: newId(),
    kind: f.type.startsWith("image/") ? "image" : "document",
    name: f.name || "Lampiran",
    mimeType: f.type,
    size: f.size,
    status: "processing",
    // Pratinjau langsung dari file asli selagi dikompres.
    blob: f.type.startsWith("image/") ? f : undefined,
  }));
  if (items.length) ui.addPending(key, items);
  items.forEach((item, i) => void processFile(chosen[i], item.id).then((done) => useUi.getState().updatePending(key, done)));
  return files.length - chosen.length;
}
