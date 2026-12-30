import { db } from "./db";
import { markStaleStreamsInterrupted } from "./repositories/conversations";
import { DEVICE_SETTING_KEYS } from "./repositories/settings";
import type { AppSetting, Attachment, Conversation, GhWorkspace, Memory, Message, Model, Provider } from "./types";

// Export, import, dan hapus semua data (docs/BLUEPRINT.md 7.G).
// - File JSON berversi. API key TIDAK ikut: key ada di secure storage dan tidak dibaca di sini.
// - Import memvalidasi format dan versi schema, lalu "gabungkan" atau "ganti semua".

export const BACKUP_APP = "mei";
export const BACKUP_FORMAT = 1;
/**
 * Versi isi cadangan. Hanya naik jika isi cadangan berubah (tabel atau field baru yang ikut cadangan),
 * bukan untuk setiap versi database: cadangan dengan versi lebih tinggi ditolak oleh Mei versi lama.
 * 7 = v1.8 (ghWorkspaces). Tabel yang hanya di HP (contentIndex, favicons, ghBlobs, promptLog) tidak
 * mengubahnya.
 */
export const BACKUP_SCHEMA_VERSION = 7;

export interface BackupData {
  providers: Provider[];
  models: Model[];
  conversations: Conversation[];
  messages: Message[];
  settings: AppSetting[];
  /** Hanya jika "Sertakan lampiran" dipilih saat export. Isi file dalam base64. */
  attachments?: BackupAttachment[];
  /** Ingatan Mei (schema 4+, docs/BLUEPRINT.md 15.M). */
  memories?: Memory[];
  /** Workspace GitHub yang belum di-commit (schema 7+, docs/BLUEPRINT.md 15.S). */
  ghWorkspaces?: GhWorkspace[];
}

export type BackupAttachment = Omit<Attachment, "blob"> & { data: string };

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

function base64ToBlob(data: string, type: string): Blob {
  const bin = atob(data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

export interface Backup {
  app: typeof BACKUP_APP;
  format: typeof BACKUP_FORMAT;
  schemaVersion: number;
  exportedAt: number;
  appVersion: string;
  data: BackupData;
}

export async function buildBackup(appVersion: string, now = Date.now(), opts: { attachments?: boolean } = {}): Promise<Backup> {
  const [providers, models, conversations, messages, settings, memories, ghWorkspaces] = await Promise.all([
    db.providers.toArray(),
    db.models.toArray(),
    db.conversations.toArray(),
    db.messages.toArray(),
    db.settings.toArray(),
    db.memories.toArray(),
    db.ghWorkspaces.toArray(),
  ]);
  let attachments: BackupAttachment[] | undefined;
  if (opts.attachments) {
    attachments = [];
    for (const a of await db.attachments.toArray()) {
      const { blob, ...rest } = a;
      attachments.push({ ...rest, data: await blobToBase64(blob) });
    }
  }
  return {
    app: BACKUP_APP,
    format: BACKUP_FORMAT,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: now,
    appVersion,
    // Waktu export terakhir dan status update milik perangkat ini, bukan bagian dari cadangan.
    data: { providers, models, conversations, messages, settings: settings.filter((s) => !DEVICE_SETTING_KEYS.includes(s.key)), memories, ghWorkspaces, ...(attachments ? { attachments } : {}) },
  };
}

export function backupFileName(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `mei-backup-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}.json`;
}

export class BackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BackupError";
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown) => typeof v === "string" && v.length > 0;

function rows<T>(v: unknown, name: string, ok: (r: Record<string, unknown>) => boolean): T[] {
  if (v === undefined) return [];
  if (!Array.isArray(v)) throw new BackupError(`Bagian "${name}" di file rusak.`);
  for (const r of v) if (!isObj(r) || !ok(r)) throw new BackupError(`Ada data "${name}" yang tidak valid di file.`);
  return v as T[];
}

/** Memeriksa isi file cadangan. Melempar BackupError dengan pesan yang bisa ditampilkan. */
export function parseBackup(text: string): Backup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new BackupError("File ini bukan JSON yang valid.");
  }
  if (!isObj(raw) || raw.app !== BACKUP_APP) throw new BackupError("File ini bukan cadangan Mei.");
  if (raw.format !== BACKUP_FORMAT) throw new BackupError("Format cadangan ini tidak dikenal. Perbarui Mei lalu coba lagi.");
  if (typeof raw.schemaVersion !== "number" || raw.schemaVersion > BACKUP_SCHEMA_VERSION) {
    throw new BackupError("Cadangan ini dibuat oleh Mei versi lebih baru. Perbarui Mei lalu coba lagi.");
  }
  const d = isObj(raw.data) ? raw.data : null;
  if (!d) throw new BackupError("File cadangan tidak berisi data.");

  const conversations = rows<Conversation>(d.conversations, "chat", (r) => str(r.id) && typeof r.title === "string");
  const ids = new Set(conversations.map((c) => c.id));
  const messages = rows<Message>(
    d.messages,
    "pesan",
    (r) => str(r.id) && str(r.conversationId) && (r.role === "user" || r.role === "assistant") && typeof r.content === "string",
  ).filter((m) => ids.has(m.conversationId));
  const providers = rows<Provider>(d.providers, "provider", (r) => str(r.id) && typeof r.baseUrl === "string" && typeof r.name === "string");
  const providerIds = new Set(providers.map((p) => p.id));
  const models = rows<Model>(d.models, "model", (r) => str(r.id) && str(r.providerId) && str(r.modelId)).filter((m) => providerIds.has(m.providerId));
  const settings = rows<AppSetting>(d.settings, "pengaturan", (r) => str(r.key)).filter((s) => !DEVICE_SETTING_KEYS.includes(s.key));
  const messageIds = new Set(messages.map((m) => m.id));
  const attachments = rows<BackupAttachment>(
    d.attachments,
    "lampiran",
    (r) => str(r.id) && str(r.messageId) && str(r.conversationId) && (r.kind === "image" || r.kind === "document") && typeof r.data === "string",
  ).filter((a) => messageIds.has(a.messageId));
  const memories = rows<Memory>(d.memories, "ingatan", (r) => str(r.id) && typeof r.text === "string" && typeof r.category === "string").map((m) => ({
    ...m,
    expiresAt: typeof m.expiresAt === "number" ? m.expiresAt : null,
    createdAt: typeof m.createdAt === "number" ? m.createdAt : 0,
    updatedAt: typeof m.updatedAt === "number" ? m.updatedAt : 0,
  }));

  const ghWorkspaces = rows<GhWorkspace>(
    d.ghWorkspaces,
    "workspace GitHub",
    (r) => str(r.conversationId) && typeof r.repo === "string" && typeof r.baseSha === "string" && isObj(r.files),
  ).filter((w) => ids.has(w.conversationId));

  return {
    app: BACKUP_APP,
    format: BACKUP_FORMAT,
    schemaVersion: raw.schemaVersion,
    exportedAt: typeof raw.exportedAt === "number" ? raw.exportedAt : 0,
    appVersion: typeof raw.appVersion === "string" ? raw.appVersion : "",
    data: { providers, models, conversations, messages, settings, attachments, memories, ghWorkspaces },
  };
}

export type ImportMode = "merge" | "replace";

export interface ImportResult {
  conversations: number;
  /** Provider dari file yang belum punya API key di perangkat ini. */
  providersNeedingKey: string[];
  /** Provider di perangkat ini yang hilang karena "ganti semua"; key-nya perlu dihapus. */
  removedProviderIds: string[];
}

/**
 * - merge: chat dan pesan dari file ditambahkan (id yang sama ditimpa versi file). Provider dan
 *   model hanya ditambahkan jika belum ada; pengaturan perangkat ini tidak diubah.
 * - replace: semua data diganti isi file.
 * Pemanggil bertanggung jawab menghentikan stream yang berjalan dan mengurus API key.
 */
export async function applyBackup(b: Backup, mode: ImportMode, hasKey: (providerId: string) => Promise<boolean>): Promise<ImportResult> {
  const { data } = b;
  const before = await db.providers.toCollection().primaryKeys();
  let added: Provider[] = [];

  const attachments: Attachment[] = (data.attachments ?? []).map(({ data: b64, ...a }) => ({ ...a, blob: base64ToBlob(b64, a.mimeType) }));
  await db.transaction("rw", [db.providers, db.models, db.conversations, db.messages, db.settings, db.attachments, db.memories, db.ghWorkspaces, db.promptLog], async () => {
    if (mode === "replace") {
      await db.memories.clear();
      await db.ghWorkspaces.clear();
      await db.promptLog.clear();
      const device = (await db.settings.bulkGet(DEVICE_SETTING_KEYS)).filter((x) => x !== undefined);
      await Promise.all([db.providers.clear(), db.models.clear(), db.conversations.clear(), db.messages.clear(), db.settings.clear(), db.attachments.clear()]);
      await db.providers.bulkAdd(data.providers);
      await db.models.bulkAdd(data.models);
      await db.settings.bulkAdd(data.settings);
      await db.settings.bulkPut(device);
      added = data.providers;
    } else {
      const existing = new Set(before);
      added = data.providers.filter((p) => !existing.has(p.id));
      const addedIds = new Set(added.map((p) => p.id));
      await db.providers.bulkAdd(added);
      await db.models.bulkPut(data.models.filter((m) => addedIds.has(m.providerId)));
    }
    // Impor gabung menimpa pesan dengan id yang sama; catatan kiriman lamanya (v1.9.1) tidak cocok lagi.
    if (mode !== "replace") await db.promptLog.where("conversationId").anyOf(data.conversations.map((c) => c.id)).delete();
    await db.conversations.bulkPut(data.conversations);
    await db.messages.bulkPut(data.messages);
    if (attachments.length) await db.attachments.bulkPut(attachments);
    if (data.memories?.length) await db.memories.bulkPut(data.memories);
    if (data.ghWorkspaces?.length) await db.ghWorkspaces.bulkPut(data.ghWorkspaces);
  });
  await markStaleStreamsInterrupted();

  const needing: string[] = [];
  for (const p of added) if (!(await hasKey(p.id))) needing.push(p.name);
  const keep = new Set(data.providers.map((p) => p.id));
  return {
    conversations: data.conversations.length,
    providersNeedingKey: needing,
    removedProviderIds: mode === "replace" ? before.filter((id) => !keep.has(id)) : [],
  };
}

/**
 * Menghapus semua tabel. API key dihapus terpisah lewat clearAllSecrets(). Catatan Sampah Mei
 * dipertahankan karena merujuk ke file nyata di HP: tanpa catatan itu, file di sampah tidak bisa
 * dikembalikan dan tidak pernah dibersihkan otomatis.
 */
export async function wipeDatabase() {
  const tables = [db.providers, db.models, db.conversations, db.messages, db.settings, db.attachments, db.imageCache, db.actions, db.memories, db.reminders, db.contentIndex, db.favicons, db.ghWorkspaces, db.ghBlobs, db.promptLog, db.imagine];
  await db.transaction("rw", tables, async () => {
    await Promise.all(tables.map((t) => t.clear()));
  });
}

export interface DataStats {
  conversations: number;
  messages: number;
  /** Perkiraan ukuran penyimpanan web dalam byte, jika browser menyediakannya. */
  bytes: number | null;
}

export async function dataStats(): Promise<DataStats> {
  const [conversations, messages] = await Promise.all([db.conversations.count(), db.messages.count()]);
  let bytes: number | null = null;
  try {
    bytes = (await navigator.storage?.estimate?.())?.usage ?? null;
  } catch {
    bytes = null;
  }
  return { conversations, messages, bytes };
}
