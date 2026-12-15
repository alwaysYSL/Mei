import { create } from "zustand";

// State UI sementara (tidak disimpan). Data permanen ada di Dexie.

interface UiState {
  sidebarOpen: boolean;
  modelSheetOpen: boolean;
  chatSettingsOpen: boolean;
  toast: { id: number; text: string } | null;
  setSidebar: (open: boolean) => void;
  setModelSheet: (open: boolean) => void;
  setChatSettings: (open: boolean) => void;
  showToast: (text: string) => void;
}

export const useUi = create<UiState>((set) => ({
  sidebarOpen: false,
  modelSheetOpen: false,
  chatSettingsOpen: false,
  toast: null,
  setSidebar: (open) => set({ sidebarOpen: open }),
  setModelSheet: (open) => set({ modelSheetOpen: open }),
  setChatSettings: (open) => set({ chatSettingsOpen: open }),
  showToast: (text) => {
    const id = Date.now();
    set({ toast: { id, text } });
    setTimeout(() => set((s) => (s.toast?.id === id ? { toast: null } : s)), 2200);
  },
}));
