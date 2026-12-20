import { db } from "../../core/db/db";
import { getSettings, setSetting } from "../../core/db/repositories/settings";
import type { Model } from "../../core/db/types";
import { effectiveCapabilities, isFree } from "./mappers";

export function sortModels(list: Model[]): Model[] {
  return [...list].sort((a, b) => a.name.localeCompare(b.name, "id"));
}

/** Model gratis lain yang tersedia, untuk tombol "Pakai …" saat kuota habis. */
export function alternativeFree(models: Model[], currentRef: string | null): Model | null {
  const current = models.find((m) => m.id === currentRef);
  const candidates = sortModels(models.filter((m) => m.available && !m.hidden && isFree(m) && m.id !== currentRef));
  // Utamakan provider yang sama.
  return candidates.find((m) => m.providerId === current?.providerId) ?? candidates[0] ?? null;
}

/**
 * Memilih model. Di dalam percakapan: berlaku untuk pesan berikutnya di percakapan itu.
 * Di layar utama: menjadi model default untuk chat baru.
 */
export async function chooseModel(modelRef: string, conversationId: string | null) {
  await noteRecentModel(modelRef);
  if (conversationId) {
    await db.conversations.update(conversationId, { modelRef });
    const s = await db.settings.get("defaultModelRef");
    if (!s?.value) await setSetting("defaultModelRef", modelRef);
  } else {
    await setSetting("defaultModelRef", modelRef);
  }
}

/** Mencatat model yang baru dipakai untuk chip "Terakhir" (maksimal 5). */
export async function noteRecentModel(modelRef: string) {
  const { recentModels } = await getSettings();
  const next = [modelRef, ...recentModels.filter((r) => r !== modelRef)].slice(0, 5);
  if (next.join() !== recentModels.join()) await setSetting("recentModels", next);
}

/** Keterangan singkat model: "Alat · gambar · 128K · gratis". */
export function modelMeta(m: Model): string {
  const c = effectiveCapabilities(m);
  const parts: string[] = [];
  if (c.tools) parts.push("Alat");
  if (c.vision) parts.push("gambar");
  if (c.reasoning) parts.push("pikir");
  if (m.contextLength) parts.push(m.contextLength >= 1_000_000 ? `${+(m.contextLength / 1_000_000).toFixed(1)}M` : `${Math.round(m.contextLength / 1000)}K`);
  if (isFree(m)) parts.push("gratis");
  const s = parts.join(" · ");
  return s ? s[0].toUpperCase() + s.slice(1) : m.modelId;
}

export function modelTags(m: Model): string[] {
  const c = effectiveCapabilities(m);
  const tags: string[] = [];
  if (isFree(m)) tags.push("Gratis");
  if (c.reasoning) tags.push("Pikir");
  if (c.vision) tags.push("Visi");
  return tags;
}

export function formatSunset(ts: number): string {
  return new Date(ts).toLocaleDateString("id-ID", { day: "numeric", month: "short" });
}
