import Dexie, { type EntityTable } from "dexie";
import type { AppSetting, Conversation, Message, Model, Provider } from "./types";

// Schema database lokal (docs/BLUEPRINT.md 7). API key TIDAK disimpan di sini,
// melainkan di secure storage lewat core/platform/secrets.ts.
//
// Setiap perubahan schema wajib menaikkan versi dengan this.version(n).

export class MeiDatabase extends Dexie {
  providers!: EntityTable<Provider, "id">;
  models!: EntityTable<Model, "id">;
  conversations!: EntityTable<Conversation, "id">;
  messages!: EntityTable<Message, "id">;
  settings!: EntityTable<AppSetting, "key">;

  constructor() {
    super("mei");
    this.version(1).stores({
      providers: "id, enabled",
      models: "id, providerId, favorite",
      conversations: "id, updatedAt, pinned, archived",
      messages: "id, conversationId, [conversationId+createdAt]",
      settings: "key",
    });
  }
}

export const db = new MeiDatabase();

export const SCHEMA_VERSION = 1;

export function newId(): string {
  return crypto.randomUUID();
}
