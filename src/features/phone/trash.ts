import { useLiveQuery } from "dexie-react-hooks";
import { db, newId } from "../../core/db/db";
import type { ActionLogEntry, TrashEntry } from "../../core/db/types";
import { isNative } from "../../core/platform";
import { Phone } from "../../core/platform/phone";
import { baseName, dirName, loadRoot, safeFileName, toAbs, toRel, TRASH_DIR } from "./paths";

// Sampah Mei dan riwayat aksi (docs/BLUEPRINT.md 15.H). File yang "dihapus" Mei dipindah ke
// Documents/Mei/.sampah dan baru dihapus permanen 30 hari kemudian, atau saat sampah dikosongkan.

export const TRASH_DAYS = 30;
const DAY_MS = 24 * 3600 * 1000;

/** Memindahkan file atau folder ke sampah Mei. Mengembalikan entri sampahnya. */
export async function moveToTrash(abs: string, size: number): Promise<TrashEntry> {
  await loadRoot();
  const now = Date.now();
  const name = baseName(abs);
  const trashPath = toAbs(`${TRASH_DIR}/${now}-${safeFileName(name)}`);
  await Phone.fileOp({ op: "move", from: abs, to: trashPath });
  const entry: TrashEntry = { id: newId(), original: abs, trashPath, name, size, deletedAt: now };
  await db.trash.add(entry);
  return entry;
}

/** Menyimpan salinan file ke sampah sebelum isinya diganti, agar perubahan bisa diurungkan. */
export async function copyToTrash(abs: string, size: number): Promise<TrashEntry> {
  await loadRoot();
  const now = Date.now();
  const name = baseName(abs);
  const trashPath = toAbs(`${TRASH_DIR}/${now}-sebelum-${safeFileName(name)}`);
  await Phone.fileOp({ op: "copy", from: abs, to: trashPath });
  const entry: TrashEntry = { id: newId(), original: abs, trashPath, name, size, deletedAt: now };
  await db.trash.add(entry);
  return entry;
}

/** Mengembalikan file dari sampah ke lokasi asalnya. Jika lokasinya sudah terisi, namanya diberi akhiran. */
export async function restoreFromTrash(id: string): Promise<string> {
  const e = await db.trash.get(id);
  if (!e) throw new Error("File sudah tidak ada di sampah.");
  let target = e.original;
  const dot = e.name.lastIndexOf(".");
  for (let i = 2; i < 50 && (await Phone.stat({ path: target })).exists; i++) {
    const n = dot > 0 ? `${e.name.slice(0, dot)} (${i})${e.name.slice(dot)}` : `${e.name} (${i})`;
    target = `${dirName(e.original)}/${n}`;
  }
  await Phone.fileOp({ op: "move", from: e.trashPath, to: target });
  await db.trash.delete(id);
  return toRel(target);
}

export async function deleteForever(id: string): Promise<void> {
  const e = await db.trash.get(id);
  if (!e) return;
  try {
    await Phone.fileOp({ op: "delete", from: e.trashPath });
  } catch (err) {
    // File yang sudah hilang dari folder sampah cukup dihapus catatannya.
    if ((await Phone.stat({ path: e.trashPath })).exists) throw err;
  }
  await db.trash.delete(id);
}

export async function emptyTrash(): Promise<number> {
  const all = await db.trash.toArray();
  let n = 0;
  for (const e of all) {
    try {
      await deleteForever(e.id);
      n++;
    } catch {
      // Lanjutkan file lainnya.
    }
  }
  return n;
}

/** Menghapus permanen isi sampah yang lebih dari 30 hari. Dipanggil sekali saat aplikasi dibuka. */
export async function purgeOldTrash(): Promise<void> {
  if (!isNative) return;
  const old = await db.trash.where("deletedAt").below(Date.now() - TRASH_DAYS * DAY_MS).toArray();
  for (const e of old) await deleteForever(e.id).catch(() => {});
}

export const daysLeft = (e: TrashEntry) => Math.max(0, Math.ceil((e.deletedAt + TRASH_DAYS * DAY_MS - Date.now()) / DAY_MS));

export function useTrash(): TrashEntry[] | undefined {
  return useLiveQuery(() => db.trash.orderBy("deletedAt").reverse().toArray(), []);
}

// ---- Riwayat aksi ----

const LOG_KEEP = 500;

export async function logAction(entry: Omit<ActionLogEntry, "id" | "at">): Promise<string> {
  const id = newId();
  await db.actions.add({ id, at: Date.now(), ...entry });
  const count = await db.actions.count();
  if (count > LOG_KEEP) {
    const old = await db.actions.orderBy("at").limit(count - LOG_KEEP).primaryKeys();
    await db.actions.bulkDelete(old);
  }
  return id;
}

export function useActionLog(): ActionLogEntry[] | undefined {
  return useLiveQuery(() => db.actions.orderBy("at").reverse().limit(200).toArray(), []);
}
