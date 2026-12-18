import { db } from "../../core/db/db";
import type { ContentIndexEntry } from "../../core/db/types";
import { MeiSystem } from "../../core/platform/mei-system";

// Pindahkan indeks foto dan indeks isi file ke aplikasi Mei lain di HP yang sama (misalnya dari Mei
// Dev ke Mei rilis). Satu file SQLite: indeks foto disalin native, indeks isi file dikirim dari Dexie
// bertahap. Disimpan dan dipilih lewat pemilih file Android.

interface Plugin {
  indexExportBegin(): Promise<{ photos: number }>;
  indexExportAdd(o: { rows: ContentIndexEntry[] }): Promise<void>;
  indexExportSave(o: { name: string }): Promise<{ saved: boolean }>;
  indexImportPick(): Promise<{ cancelled?: boolean; photos?: number; files?: number }>;
  indexImportFiles(o: { offset: number; limit: number }): Promise<{ rows: ContentIndexEntry[] }>;
  indexImportDone(): Promise<void>;
}

const P = MeiSystem as unknown as Plugin;
const BATCH = 100;

export async function exportIndexes(): Promise<{ saved: boolean; photos: number; files: number }> {
  const { photos } = await P.indexExportBegin();
  const keys = await db.contentIndex.toCollection().primaryKeys();
  for (let i = 0; i < keys.length; i += BATCH) {
    const rows = (await db.contentIndex.bulkGet(keys.slice(i, i + BATCH))).filter((r): r is ContentIndexEntry => !!r);
    await P.indexExportAdd({ rows });
  }
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  const { saved } = await P.indexExportSave({ name: `mei-indeks-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.db` });
  return { saved, photos, files: keys.length };
}

export async function importIndexes(): Promise<{ cancelled: boolean; photos: number; files: number }> {
  const r = await P.indexImportPick();
  if (r.cancelled) return { cancelled: true, photos: 0, files: 0 };
  try {
    const total = r.files ?? 0;
    for (let offset = 0; offset < total; offset += BATCH) {
      const { rows } = await P.indexImportFiles({ offset, limit: BATCH });
      if (!rows.length) break;
      // Entri yang sudah ada di sini dan lebih baru tidak ditimpa.
      const existing = await db.contentIndex.bulkGet(rows.map((x) => x.path));
      await db.contentIndex.bulkPut(rows.filter((x, i) => !existing[i] || existing[i]!.indexedAt < x.indexedAt));
    }
  } finally {
    await P.indexImportDone().catch(() => {});
  }
  return { cancelled: false, photos: r.photos ?? 0, files: r.files ?? 0 };
}
