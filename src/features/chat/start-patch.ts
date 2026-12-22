import type { GhAvailability, Message } from "../../core/db/types";

// Isi awal pesan assistant saat sebuah permintaan dimulai (v1.9.1).

export type StartMode = "fresh" | "continue" | "resume";

/**
 * - fresh (kirim, ulangi, coba lagi): langkah, sumber, dan catatan GitHub lama dikosongkan.
 * - continue (Lanjutkan jawaban yang terpotong) dan resume (Lanjutkan setelah batas putaran): langkah
 *   alat, sumber, dan catatan GitHub jawaban itu tetap ada, karena teks baru hanya disambung di
 *   belakangnya. Sebelum v1.9.1, Continue ikut mengosongkannya sehingga blok Aktivitas dan daftar
 *   sumber jawaban itu hilang.
 */
export function startPatch(mode: StartMode, contextTrimmed: boolean, ghNote: GhAvailability | null): Partial<Message> {
  if (mode !== "fresh") return { contextTrimmed, workStop: null };
  return { contextTrimmed, toolSteps: [], sources: [], workStop: null, ghNote };
}
