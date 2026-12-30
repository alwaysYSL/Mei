import { create } from "zustand";
import type { RateInfo } from "../core/api/client";

// State sementara selama streaming dan info rate limit. Tidak disimpan ke database;
// isi pesan disimpan terpisah oleh chat.service setiap ±1 detik.

export interface LiveMessage {
  text: string;
  reasoning: string;
  /** Epoch ms saat reasoning pertama tiba. */
  reasoningStart: number | null;
  /** Lama berpikir sampai teks pertama, jika sudah diketahui. */
  reasoningMs: number | null;
}

interface LiveState {
  messages: Record<string, LiveMessage>;
  /** conversationId → id pesan assistant yang sedang streaming atau diantrekan. */
  active: Record<string, string>;
  /** models.id → info rate limit terakhir. */
  rates: Record<string, RateInfo & { at: number }>;
  setLive: (id: string, m: LiveMessage) => void;
  clearLive: (id: string) => void;
  setActive: (conversationId: string, messageId: string | null) => void;
  setRate: (modelRef: string, r: RateInfo) => void;
  /** Tugas Imagine yang sedang diunggah, dibuat, atau diunduh (docs/BLUEPRINT.md 15.W). */
  imagine: number;
  setImagine: (n: number) => void;
  /** Sisa kredit kie.ai terakhir yang terbaca. */
  credits: number | null;
  setCredits: (n: number | null) => void;
}

export const useLive = create<LiveState>((set) => ({
  messages: {},
  active: {},
  rates: {},
  imagine: 0,
  setImagine: (n) => set({ imagine: n }),
  credits: null,
  setCredits: (n) => set({ credits: n }),
  setLive: (id, m) => set((s) => ({ messages: { ...s.messages, [id]: m } })),
  clearLive: (id) =>
    set((s) => {
      const { [id]: _removed, ...rest } = s.messages;
      void _removed;
      return { messages: rest };
    }),
  setActive: (conversationId, messageId) =>
    set((s) => {
      const active = { ...s.active };
      if (messageId) active[conversationId] = messageId;
      else delete active[conversationId];
      return { active };
    }),
  setRate: (modelRef, r) => set((s) => ({ rates: { ...s.rates, [modelRef]: { ...r, at: Date.now() } } })),
}));

/** Sisa kuota yang masih berlaku. `null` jika tidak diketahui atau sudah lewat waktu reset. */
export function currentQuota(r: (RateInfo & { at: number }) | undefined, now = Date.now()) {
  if (!r || r.limit === null || r.remaining === null) return null;
  if (r.resetAt !== null && now >= r.resetAt) return { remaining: r.limit, limit: r.limit, resetAt: null };
  return { remaining: r.remaining, limit: r.limit, resetAt: r.resetAt };
}
