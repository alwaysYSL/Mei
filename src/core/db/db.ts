import Dexie, { type EntityTable } from "dexie";
import type { ActionLogEntry, AppSetting, Attachment, ContentIndexEntry, Conversation, FaviconEntry, GhBlobEntry, GhWorkspace, ImageCacheEntry, ImagineJob, Memory, Message, Model, PromptLogEntry, Provider, Reminder, TrashEntry } from "./types";

// Schema database lokal (docs/BLUEPRINT.md 7). API key TIDAK disimpan di sini,
// melainkan di secure storage lewat core/platform/secrets.ts.
//
// Setiap perubahan schema wajib menaikkan versi dengan this.version(n). Versi cadangan terpisah
// (BACKUP_SCHEMA_VERSION di backup.ts) dan hanya naik jika isi cadangan berubah.

export class MeiDatabase extends Dexie {
  providers!: EntityTable<Provider, "id">;
  models!: EntityTable<Model, "id">;
  conversations!: EntityTable<Conversation, "id">;
  messages!: EntityTable<Message, "id">;
  settings!: EntityTable<AppSetting, "key">;
  attachments!: EntityTable<Attachment, "id">;
  imageCache!: EntityTable<ImageCacheEntry, "query">;
  trash!: EntityTable<TrashEntry, "id">;
  actions!: EntityTable<ActionLogEntry, "id">;
  memories!: EntityTable<Memory, "id">;
  reminders!: EntityTable<Reminder, "id">;
  contentIndex!: EntityTable<ContentIndexEntry, "path">;
  favicons!: EntityTable<FaviconEntry, "domain">;
  ghWorkspaces!: EntityTable<GhWorkspace, "conversationId">;
  ghBlobs!: EntityTable<GhBlobEntry, "sha">;
  promptLog!: EntityTable<PromptLogEntry, "messageId">;
  imagine!: EntityTable<ImagineJob, "id">;

  constructor() {
    super("mei");
    this.version(1).stores({
      providers: "id, enabled",
      models: "id, providerId, favorite",
      conversations: "id, updatedAt, pinned, archived",
      messages: "id, conversationId, [conversationId+createdAt]",
      settings: "key",
    });
    // v1.1: lampiran dan cache gambar (docs/BLUEPRINT.md 15.B, 15.C).
    this.version(2).stores({
      attachments: "id, messageId, conversationId",
      imageCache: "query, createdAt",
    });
    // v1.3: sampah Mei dan riwayat aksi (docs/BLUEPRINT.md 15.H).
    this.version(3).stores({
      trash: "id, deletedAt",
      actions: "id, at",
    });
    // v1.4: ingatan Mei dan pengingat (docs/BLUEPRINT.md 15.M).
    this.version(4).stores({
      memories: "id, category, updatedAt",
      reminders: "id, status, at",
    });
    // v1.5: indeks isi file untuk pencarian isi (docs/BLUEPRINT.md 15.N). Hanya di HP, tidak ikut cadangan.
    this.version(5).stores({
      contentIndex: "path, indexedAt",
    });
    // v1.7: ikon situs untuk daftar sumber (docs/BLUEPRINT.md 15.R). Hanya di HP, tidak ikut cadangan.
    this.version(6).stores({
      favicons: "domain",
    });
    // v1.8: workspace GitHub per chat (ikut cadangan) dan cache blob (docs/BLUEPRINT.md 15.S).
    this.version(7).stores({
      ghWorkspaces: "conversationId, updatedAt",
      ghBlobs: "sha, usedAt",
    });
    // v1.9.1: isi yang persis dikirim per pesan, untuk cache prompt antar-pesan. Hanya di HP, tidak ikut cadangan.
    this.version(8).stores({
      promptLog: "messageId, conversationId",
    });
    // v1.11: riwayat Imagine (docs/BLUEPRINT.md 15.W). Hanya di HP, tidak ikut cadangan; file hasilnya di galeri.
    this.version(9).stores({
      imagine: "id, createdAt, state",
    });
  }
}

export const db = new MeiDatabase();


/** UUID v4. randomUUID hanya ada di secure context, jadi ada cadangan lewat getRandomValues. */
export function newId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
