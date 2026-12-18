import { HttpError } from "./http";

// Petunjuk di hasil alat yang gagal (v1.7, docs/BLUEPRINT.md 15.R): model diberi tahu langkah
// berikutnya, bukan hanya pesan error, agar tidak mengulang panggilan yang sama.

export const RETRY_HINT = "Do not repeat this exact call. Fix the arguments, try another way, or tell the user plainly what failed.";

export const PAGE_HINT = "The page could not be opened. Do not retry this URL: open another search result, or search with different words.";

/** Ringkasan singkat untuk baris langkah yang gagal membuka halaman. */
export function pageFailSummary(name: string, e: unknown): string {
  if (name !== "fetch_page") return "Gagal";
  const status = e instanceof HttpError ? e.status : 0;
  if (status === 401 || status === 403 || status === 429) return "ditolak situs";
  if (status === 404) return "tidak ditemukan";
  return "gagal dibuka";
}
