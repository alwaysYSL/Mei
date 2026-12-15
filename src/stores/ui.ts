import { create } from "zustand";

// State UI sementara (tidak disimpan). Data permanen ada di Dexie.

interface UiState {
  sidebarOpen: boolean;
  modelSheetOpen: boolean;
  chatSettingsOpen: boolean;
  /** Pesan yang info-nya sedang ditampilkan. */
  infoMessageId: string | null;
  toast: { id: number; text: string; leaving: boolean } | null;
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
