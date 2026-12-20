import { create } from "zustand";

// Persetujuan aksi (docs/BLUEPRINT.md 15.H). Alat yang mengubah file atau kalender menunggu di sini
// sampai pengguna mengetuk Setujui atau Tolak di kartu persetujuan. Keduanya hanya di memori:
// persetujuan yang tertunda saat aplikasi ditutup tidak pernah dijalankan, dan "Selalu izinkan di
// chat ini" berlaku sampai aplikasi ditutup.

export interface Decision {
  approved: boolean;
  /** Item yang dicentang (untuk aksi dengan banyak item). */
  ids: string[];
  /** Alasan singkat saat menolak (docs/BLUEPRINT.md 15.M). */
  reason?: string;
  /** Bidang yang diubah pengguna di kartu GitHub (v1.8), per kunci. */
  edits?: Record<string, string>;
}

interface ApprovalState {
  /** Kunci persetujuan yang sedang menunggu jawaban. */
  waiting: Record<string, true>;
  /** Percakapan dengan "Selalu izinkan di chat ini". */
  allowed: Record<string, true>;
}

export const useApprovals = create<ApprovalState>(() => ({ waiting: {}, allowed: {} }));

const resolvers = new Map<string, (d: Decision) => void>();

export const approvalKey = (messageId: string, stepId: string) => `${messageId}:${stepId}`;

/** Menunggu keputusan pengguna. Ditolak dengan AbortError jika jawaban dihentikan. */
export function awaitDecision(key: string, signal: AbortSignal): Promise<Decision> {
  return new Promise((resolve, reject) => {
    const done = () => {
      resolvers.delete(key);
      signal.removeEventListener("abort", abort);
      useApprovals.setState((s) => {
        const waiting = { ...s.waiting };
        delete waiting[key];
        return { waiting };
      });
    };
    const abort = () => {
      done();
      reject(new DOMException("Dihentikan", "AbortError"));
    };
    if (signal.aborted) return abort();
    signal.addEventListener("abort", abort, { once: true });
    resolvers.set(key, (d) => {
      done();
      resolve(d);
    });
    useApprovals.setState((s) => ({ waiting: { ...s.waiting, [key]: true } }));
  });
}

export function decide(key: string, d: Decision) {
  resolvers.get(key)?.(d);
}

export const isAlwaysAllowed = (conversationId: string) => !!useApprovals.getState().allowed[conversationId];

export function setAlwaysAllowed(conversationId: string, on: boolean) {
  useApprovals.setState((s) => {
    const allowed = { ...s.allowed };
    if (on) allowed[conversationId] = true;
    else delete allowed[conversationId];
    return { allowed };
  });
}
