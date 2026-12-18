import { create } from "zustand";
import type { PendingAttachment } from "../features/attachments/process";
import type { Source } from "../core/db/types";

/** Bottom sheet daftar (v1.7): sumber jawaban, atau semua file hasil find_files. Data tetap ada saat menutup agar animasinya mulus. */
export type ListSheet =
  | { kind: "sources"; sources: Source[]; text: string }
  | { kind: "files"; query: Record<string, unknown>; title: string; total: number; draftKey: string };

// State UI sementara (tidak disimpan). Data permanen ada di Dexie.

interface UiState {
  sidebarOpen: boolean;
  modelSheetOpen: boolean;
  chatSettingsOpen: boolean;
  /** Pesan yang info-nya sedang ditampilkan. */
  infoMessageId: string | null;
  listSheet: ListSheet | null;
  listSheetOpen: boolean;
  openListSheet: (sheet: ListSheet) => void;
  closeListSheet: () => void;
  toast: { id: number; text: string; leaving: boolean } | null;
  /** Draf composer per percakapan ("home" untuk layar utama), agar tidak hilang saat berpindah layar. */
  drafts: Record<string, string>;
  /** Lampiran yang dipilih tetapi belum dikirim, per draf (docs/BLUEPRINT.md 15.B). */
  pending: Record<string, PendingAttachment[]>;
  addPending: (key: string, items: PendingAttachment[]) => void;
  updatePending: (key: string, item: PendingAttachment) => void;
  removePending: (key: string, id: string) => void;
  clearPending: (key: string) => void;
  /** Intro pembuka aplikasi (docs/DESIGN.md 9): "running" sampai tanda Mei mendarat di layar sambutan. */
  intro: "running" | "done";
  /** Pesan user yang sedang diedit lewat composer. `prevDraft` dikembalikan saat edit dibatalkan. */
  editing: { conversationId: string; messageId: string; prevDraft: string } | null;
  /** Pemilih model sedang dibuka untuk "Ulangi dengan model lain" pada jawaban ini. */
  regenFor: { conversationId: string; messageId: string } | null;
  /** Ikon internet di composer menyala (docs/BLUEPRINT.md 15.E). Bertahan selama sesi. */
  web: boolean;
  setWeb: (on: boolean) => void;
  /** Kiriman terakhir dari "Bagikan ke Mei" yang masih di layar utama (docs/BLUEPRINT.md 15.G). */
  shared: "file" | "files" | "text" | null;
  setShared: (v: "file" | "files" | "text" | null) => void;
  /** Dialog tawaran pengecualian optimasi baterai (docs/BLUEPRINT.md 15.A). */
  batteryPromptOpen: boolean;
  setBatteryPrompt: (open: boolean) => void;
  startEdit: (conversationId: string, messageId: string, text: string) => void;
  /** Keluar dari mode edit (dikirim atau dibatalkan); draf sebelum edit dikembalikan. */
  endEdit: () => void;
  setRegenFor: (v: { conversationId: string; messageId: string } | null) => void;
  setIntro: (v: "running" | "done") => void;
  setDraft: (key: string, text: string) => void;
  setSidebar: (open: boolean) => void;
  setModelSheet: (open: boolean) => void;
  setChatSettings: (open: boolean) => void;
  setInfoMessage: (id: string | null) => void;
  showToast: (text: string) => void;
}

const TOAST_MS = 2200;
const TOAST_EXIT_MS = 180;

export const useUi = create<UiState>((set) => ({
  sidebarOpen: false,
  modelSheetOpen: false,
  chatSettingsOpen: false,
  infoMessageId: null,
  listSheet: null,
  listSheetOpen: false,
  openListSheet: (sheet) => set({ listSheet: sheet, listSheetOpen: true }),
  closeListSheet: () => set({ listSheetOpen: false }),
  toast: null,
  drafts: {},
  pending: {},
  addPending: (key, items) => set((s) => ({ pending: { ...s.pending, [key]: [...(s.pending[key] ?? []), ...items] } })),
  updatePending: (key, item) =>
    set((s) => ({ pending: { ...s.pending, [key]: (s.pending[key] ?? []).map((x) => (x.id === item.id ? item : x)) } })),
  removePending: (key, id) => set((s) => ({ pending: { ...s.pending, [key]: (s.pending[key] ?? []).filter((x) => x.id !== id) } })),
  clearPending: (key) =>
    set((s) => {
      const pending = { ...s.pending };
      delete pending[key];
      return { pending };
    }),
  intro: "running",
  setIntro: (v) => set({ intro: v }),
  editing: null,
  regenFor: null,
  web: false,
  setWeb: (on) => set({ web: on }),
  shared: null,
  setShared: (v) => set({ shared: v }),
  batteryPromptOpen: false,
  setBatteryPrompt: (open) => set({ batteryPromptOpen: open }),
  startEdit: (conversationId, messageId, text) =>
    set((s) => {
      const prevDraft = s.editing?.conversationId === conversationId ? s.editing.prevDraft : (s.drafts[conversationId] ?? "");
      return { editing: { conversationId, messageId, prevDraft }, drafts: { ...s.drafts, [conversationId]: text } };
    }),
  endEdit: () =>
    set((s) => {
      if (!s.editing) return s;
      const drafts = { ...s.drafts };
      const { conversationId, prevDraft } = s.editing;
      if (prevDraft) drafts[conversationId] = prevDraft;
      else delete drafts[conversationId];
      return { editing: null, drafts };
    }),
  setRegenFor: (v) => set({ regenFor: v, modelSheetOpen: v !== null }),
  setDraft: (key, text) =>
    set((s) => {
      const drafts = { ...s.drafts };
      if (text) drafts[key] = text;
      else delete drafts[key];
      return { drafts };
    }),
  setSidebar: (open) => set({ sidebarOpen: open }),
  setModelSheet: (open) => set({ modelSheetOpen: open }),
  setChatSettings: (open) => set({ chatSettingsOpen: open }),
  setInfoMessage: (id) => set({ infoMessageId: id }),
  showToast: (text) => {
    const id = Date.now();
    set({ toast: { id, text, leaving: false } });
    setTimeout(() => set((s) => (s.toast?.id === id ? { toast: { ...s.toast, leaving: true } } : s)), TOAST_MS);
    setTimeout(() => set((s) => (s.toast?.id === id ? { toast: null } : s)), TOAST_MS + TOAST_EXIT_MS);
  },
}));
