import { ensureMath } from "../features/response/math-loader";

// Kode yang tidak dibutuhkan untuk membuka layar sambutan dimuat terpisah (docs/BLUEPRINT.md 13,
// Phase 6). Setelah aplikasi tenang, semuanya dimuat di latar belakang agar membuka chat, rumus,
// dan kode tetap instan.

export const loadChat = () => import("../features/chat/ChatScreen");
export const loadMath = ensureMath;
export const loadShiki = () => import("../features/response/shiki");

/** Dijalankan sekali, sedikit setelah intro selesai, satu per satu agar tidak menumpuk di satu frame. */
export async function preloadInBackground() {
  try {
    await loadChat();
    await loadMath();
    (await loadShiki()).warmUpHighlighter();
  } catch {
    // Gagal memuat di latar belakang tidak masalah; akan dimuat lagi saat dibutuhkan.
  }
}
