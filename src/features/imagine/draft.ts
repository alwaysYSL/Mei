import { useLiveQuery } from "dexie-react-hooks";
import { useMemo } from "react";
import { create } from "zustand";
import { db, newId } from "../../core/db/db";
import { getSettings, setSetting, useSettings } from "../../core/db/repositories/settings";
import type { ImagineAction, ImagineKind, ImagineOptions } from "../../core/db/types";
import { processFile } from "../attachments/process";
import { FAMILIES, familyOf, normalizeOptions, type Family } from "./models";
import { providerFamily } from "./provider";

// Draf composer Imagine (tidak disimpan; pilihan model dan pengaturan disimpan di settings.imagineChoice).

export interface DraftRef {
  id: string;
  /** Untuk <img>. */
  preview: string;
  status: "processing" | "ready" | "error";
  error?: string;
  /** File dari HP (diunggah ke kie.ai saat membuat). */
  blob?: Blob;
  /** Gambar yang sudah online (hasil Imagine sebelumnya). */
  url?: string;
  /** Gambar Grok text to image: dipakai lewat task_id untuk video. */
  task?: { taskId: string; index: number };
}

interface DraftState {
  prompt: string;
  refs: DraftRef[];
  firstFrame: DraftRef | null;
  lastFrame: DraftRef | null;
  action: ImagineAction;
  parentId: string | null;
  setPrompt: (p: string) => void;
  addFiles: (files: FileList | File[], max: number) => Promise<void>;
  addRef: (r: Omit<DraftRef, "id" | "status">) => void;
  removeRef: (id: string) => void;
  setFrame: (which: "first" | "last", file: File | null) => Promise<void>;
  /** Memulai dari hasil sebelumnya (animasikan, edit, pakai prompt). */
  load: (d: { prompt?: string; refs?: Omit<DraftRef, "id" | "status">[]; action?: ImagineAction; parentId?: string | null }) => void;
  reset: () => void;
}

const revoke = (r: DraftRef | null | undefined) => {
  if (r?.blob && r.preview.startsWith("blob:")) URL.revokeObjectURL(r.preview);
};

async function fromFile(file: File): Promise<DraftRef> {
  const id = newId();
  const p = await processFile(file, id);
  if (p.status !== "ready" || !p.blob || p.kind !== "image") return { id, preview: "", status: "error", error: p.error ?? "Pilih file gambar." };
  return { id, preview: URL.createObjectURL(p.blob), status: "ready", blob: p.blob };
}

export const useImagineDraft = create<DraftState>((set, get) => ({
  prompt: "",
  refs: [],
  firstFrame: null,
  lastFrame: null,
  action: "create",
  parentId: null,
  setPrompt: (prompt) => set({ prompt }),
  addFiles: async (files, max) => {
    const list = [...files].slice(0, Math.max(0, max - get().refs.length));
    const placeholders = list.map((): DraftRef => ({ id: newId(), preview: "", status: "processing" }));
    set((s) => ({ refs: [...s.refs, ...placeholders] }));
    await Promise.all(
      list.map(async (f, i) => {
        const r = await fromFile(f);
        set((s) => ({ refs: s.refs.map((x) => (x.id === placeholders[i].id ? { ...r, id: x.id } : x)) }));
      }),
    );
    set((s) => ({ refs: s.refs.filter((r) => r.status !== "error") }));
  },
  addRef: (r) => set((s) => ({ refs: [...s.refs, { ...r, id: newId(), status: "ready" }] })),
  removeRef: (id) =>
    set((s) => {
      revoke(s.refs.find((r) => r.id === id));
      const refs = s.refs.filter((r) => r.id !== id);
      return { refs, ...(refs.length === 0 ? { action: "create" as const, parentId: null } : {}) };
    }),
  setFrame: async (which, file) => {
    const key = which === "first" ? "firstFrame" : "lastFrame";
    revoke(get()[key]);
    if (!file) return set({ [key]: null } as Partial<DraftState>);
    const r = await fromFile(file);
    set({ [key]: r.status === "ready" ? r : null } as Partial<DraftState>);
  },
  load: (d) =>
    set((s) => {
      for (const r of s.refs) revoke(r);
      return {
        prompt: d.prompt ?? s.prompt,
        refs: (d.refs ?? []).map((r) => ({ ...r, id: newId(), status: "ready" as const })),
        action: d.action ?? "create",
        parentId: d.parentId ?? null,
      };
    }),
  reset: () =>
    set((s) => {
      for (const r of [...s.refs, s.firstFrame, s.lastFrame]) revoke(r);
      return { prompt: "", refs: [], firstFrame: null, lastFrame: null, action: "create", parentId: null };
    }),
}));

/**
 * Model kie.ai ditambah model gambar/video dari provider chat yang aktif (docs/BLUEPRINT.md 15.W.10),
 * misalnya model `images`/`videos` di Kenari.
 */
export function useFamilies(): Family[] {
  const rows = useLiveQuery(async () => {
    const providers = (await db.providers.toArray()).filter((p) => p.enabled);
    const byId = new Map(providers.map((p) => [p.id, p]));
    const models = await db.models.where("providerId").anyOf([...byId.keys()]).toArray();
    return models
      .filter((m) => m.available && !m.hidden && m.media)
      .map((m) => providerFamily(m, byId.get(m.providerId)!))
      .filter((f): f is Family => !!f)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [], [] as Family[]);
  return useMemo(() => [...FAMILIES, ...rows], [rows]);
}

/** Jenis, model, dan pengaturan terpilih (disimpan di settings.imagineChoice). */
export function useImagineChoice(refCount: number) {
  const settings = useSettings();
  const families = useFamilies();
  const choice = settings?.imagineChoice ?? null;
  const kind: ImagineKind = choice?.kind ?? "image";
  const family = familyOf(choice ? choice[kind] : null, kind, families);
  const options = normalizeOptions(family, choice?.options[family.id], refCount);
  return { ready: !!settings, kind, family, options, families };
}

export async function updateChoice(fn: (c: { kind: ImagineKind; image: string; video: string; options: Record<string, ImagineOptions> }) => void) {
  const { imagineChoice } = await getSettings();
  const next = { ...imagineChoice, options: { ...imagineChoice.options } };
  fn(next);
  await setSetting("imagineChoice", next);
}

export const setKind = (kind: ImagineKind) => updateChoice((c) => void (c.kind = kind));
export const setFamily = (f: Family) =>
  updateChoice((c) => {
    c.kind = f.kind;
    c[f.kind] = f.id;
  });
export const setOptions = (f: Family, patch: ImagineOptions) =>
  updateChoice((c) => {
    c.options[f.id] = { ...(c.options[f.id] ?? {}), ...patch };
  });
