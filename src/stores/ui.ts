import { create } from "zustand";

// State UI sementara (tidak disimpan). Data permanen ada di Dexie.

interface UiState {
  sidebarOpen: boolean;
  modelSheetOpen: boolean;
  chatSettingsOpen: boolean;
  /** Pesan yang info-nya sedang ditampilkan. */
  infoMessageId: string | null;
  toast: { id: number; text: string; leaving: boolean } | null;
  /** Draf composer per percakapan ("home" untuk layar utama), agar tidak hilang saat berpindah layar. */
  drafts: Record<string, string>;
  /** Intro pembuka aplikasi (docs/DESIGN.md 9): "running" sampai tanda Mei mendarat di layar sambutan. */
  intro: "running" | "done";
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
  toast: null,
  drafts: {},
  intro: "running",
  setIntro: (v) => set({ intro: v }),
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
