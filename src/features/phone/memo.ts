import type { Message } from "../../core/db/types";
import { isoLocal } from "./format";
import { toRel } from "./paths";

// Catatan hasil alat HP untuk riwayat (docs/BLUEPRINT.md 15.H). Hasil alat tidak disimpan sebagai
// pesan, jadi jawaban lama dikirim dengan daftar bernomor singkat agar permintaan lanjutan seperti
// "hapus yang kedua" tetap merujuk ke file yang benar.

const MAX = 1800;

export function phoneMemo(m: Message): string | null {
  const parts: string[] = [];
  for (const s of m.toolSteps ?? []) {
    const o = s.output;
    if (o?.type === "files") parts.push(`${s.name}: ${o.files.slice(0, 20).map((f, i) => `${i + 1}. ${toRel(f.path)}${f.dir ? "/" : ""}`).join("; ")}`);
    else if (o?.type === "photos") parts.push(`${s.name}: ${o.items.slice(0, 24).map((p, i) => `${i + 1}. id ${p.id} ${p.name}`).join("; ")}`);
    else if (o?.type === "events") parts.push(`${s.name}: ${o.events.slice(0, 20).map((e, i) => `${i + 1}. id ${e.id} ${e.title} ${isoLocal(e.start, e.allDay)}`).join("; ")}`);
    else if (o?.type === "contacts") parts.push(`${s.name}: ${o.contacts.map((c, i) => `${i + 1}. ${c.name}`).join("; ")}`);
    const a = s.approval;
    if (a) {
      const state = a.undone ? "done, then undone by the user" : a.status === "rejected" ? "rejected by the user" : a.status === "pending" ? "not run" : (a.result ?? "done");
      parts.push(`${s.name}: ${a.title} → ${state}`);
    }
  }
  if (!parts.length) return null;
  const text = parts.join("\n");
  return `[Phone tool results from this reply, for reference:\n${text.length > MAX ? `${text.slice(0, MAX)}…` : text}]`;
}
