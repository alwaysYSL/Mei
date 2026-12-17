// Penanda gambar di dalam jawaban (docs/BLUEPRINT.md 15.C):
//   [[image: Borobudur temple aerial view | Candi Borobudur dari udara]]
// Model menaruhnya di posisi gambar seharusnya tampil. Sebelum Markdown di-parse, penanda diubah
// menjadi gambar Markdown dengan URL khusus (host .invalid tidak pernah bisa dimuat), lalu renderer
// menggantinya dengan kartu gambar hasil pencarian.

const MARKER = /\[\[\s*(?:image|gambar)\s*:\s*([^\]|\n]+?)\s*(?:\|\s*([^\]\n]*?)\s*)?\]\]/gi;
/** Penanda yang belum selesai di ujung teks selama streaming; disembunyikan sampai lengkap. */
const PARTIAL = /\[\[\s*(?:i(?:m(?:a(?:ge?)?)?)?|g(?:a(?:m(?:b(?:ar?)?)?)?)?)?(?:\s*:[^\]\n]*)?\]?$/i;
const HOST = "https://mei.invalid/image";

export function imageMarkersToMarkdown(text: string): string {
  const out = text.replace(MARKER, (_, query: string, caption?: string) => {
    const c = (caption ?? "").replace(/[[\]]/g, "").trim();
    return `![${c}](${HOST}?q=${encodeURIComponent(query.trim())}${c ? `&c=${encodeURIComponent(c)}` : ""})`;
  });
  return out.replace(PARTIAL, "");
}

/** Penanda dari URL khusus di atas, atau null untuk gambar biasa. */
export function parseImageSrc(src: string): { query: string; caption: string } | null {
  if (!src.startsWith(`${HOST}?`)) return null;
  const p = new URLSearchParams(src.slice(HOST.length + 1));
  const query = p.get("q")?.trim();
  return query ? { query, caption: p.get("c")?.trim() ?? "" } : null;
}

/** Teks untuk disalin atau dibagikan: penanda dihapus (bersama baris kosong yang tersisa). */
export function stripImageMarkers(text: string): string {
  return text
    .replace(MARKER, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
