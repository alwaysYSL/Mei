import { useLiveQuery } from "dexie-react-hooks";
import { db, newId } from "../db";
import type { Model, Provider, ProviderOptions, ProviderPreset } from "../types";
import { deleteApiKey } from "../../platform/secrets";

export function useProviders(): Provider[] | null {
  return useLiveQuery(() => db.providers.orderBy("id").toArray().then((l) => l.sort((a, b) => a.createdAt - b.createdAt)), [], null);
}

export function useProvider(id: string | undefined): Provider | null | undefined {
  return useLiveQuery(async () => (id ? ((await db.providers.get(id)) ?? null) : null), [id]);
}

export async function createProvider(input: { name: string; preset: ProviderPreset; baseUrl: string; options: ProviderOptions }): Promise<Provider> {
  const now = Date.now();
  const p: Provider = { id: newId(), ...input, enabled: true, lastCheck: null, createdAt: now, updatedAt: now };
  await db.providers.add(p);
  return p;
}

export async function updateProvider(id: string, patch: Partial<Omit<Provider, "id" | "createdAt">>) {
  await db.providers.update(id, { ...patch, updatedAt: Date.now() });
}

/**
 * Menghapus provider beserta modelnya dan API key-nya.
 * Percakapan lama tetap ada dan tetap bisa dibaca (blueprint 4.A).
 */
export async function deleteProvider(id: string) {
  await db.transaction("rw", db.providers, db.models, async () => {
    await db.models.where("providerId").equals(id).delete();
    await db.providers.delete(id);
  });
  await deleteApiKey(id);
}

/**
 * Menyimpan hasil sinkronisasi. Model yang hilang dari daftar ditandai tidak tersedia
 * (tidak dihapus, karena masih dirujuk riwayat). Favorit, hidden, dan override dipertahankan.
 */
export async function saveSyncedModels(providerId: string, fresh: Model[]): Promise<{ added: number; total: number; removed: number }> {
  return db.transaction("rw", db.models, async () => {
    const existing = await db.models.where("providerId").equals(providerId).toArray();
    const byId = new Map(existing.map((m) => [m.id, m]));
    const freshIds = new Set(fresh.map((m) => m.id));
    let added = 0;
    const merged = fresh.map((m) => {
      const old = byId.get(m.id);
      if (!old) added++;
      return old ? { ...m, favorite: old.favorite, hidden: old.hidden, overrides: old.overrides } : m;
    });
    const gone = existing.filter((m) => !freshIds.has(m.id) && m.source === "api" && m.available).map((m) => ({ ...m, available: false }));
    await db.models.bulkPut([...merged, ...gone]);
    return { added, total: fresh.length, removed: gone.length };
  });
}

export function useModels(): Model[] | null {
  return useLiveQuery(() => db.models.toArray(), [], null);
}

export function useModel(ref: string | null | undefined): Model | null | undefined {
  return useLiveQuery(async () => (ref ? ((await db.models.get(ref)) ?? null) : null), [ref]);
}

export async function setModelFlags(id: string, patch: Partial<Pick<Model, "favorite" | "hidden">>) {
  await db.models.update(id, patch);
}

/** Fallback parameter (blueprint 8.C): parameter yang ditolak tidak dikirim lagi ke model ini. */
export async function rememberRejectedParam(modelRef: string, param: string) {
  const m = await db.models.get(modelRef);
  if (!m) return;
  const list = new Set(m.overrides.rejectedParams ?? []);
  list.add(param);
  await db.models.update(modelRef, { overrides: { ...m.overrides, rejectedParams: [...list] } });
}
