// Teks antarmuka bersuara Mei (docs/DESIGN.md 6).

export function greeting(address: string, now = new Date()): string {
  const h = now.getHours();
  const part = h >= 4 && h < 11 ? "pagi" : h >= 11 && h < 15 ? "siang" : h >= 15 && h < 18 ? "sore" : "malam";
  const who = address.trim();
  return who ? `Selamat ${part}, ${who}.` : `Selamat ${part}.`;
}

export const GREETING_SUB = "Ada yang bisa saya bantu?";

export interface Suggestion {
  title: string;
  examples: string[];
}

export const SUGGESTIONS: Suggestion[] = [
  { title: "Jelaskan konsep", examples: ["Cara kerja Keystore Android", "Apa itu inflasi inti", "Bedanya TCP dan UDP", "Cara kerja vaksin mRNA"] },
  { title: "Bantu menulis kode", examples: ["Parser SSE di TypeScript", "Query SQL untuk laporan bulanan", "Regex validasi nomor HP", "Hook React untuk debounce"] },
  { title: "Rangkum", examples: ["Tempel teks panjang di sini", "Poin penting dari artikel", "Notulen rapat jadi daftar tugas"] },
  { title: "Susun rencana", examples: ["Liburan 3 hari di Yogyakarta", "Belajar bahasa Jepang 30 hari", "Menu makan sehat seminggu"] },
];

export function pickExample(s: Suggestion, seed: number): string {
  return s.examples[seed % s.examples.length];
}

export const COPY = {
  composerPlaceholder: "Tanya Mei…",
  composerStreaming: "Mei sedang menjawab…",
  noProvider: "Tambahkan provider dulu agar Mei bisa menjawab.",
  pickModelFirst: "Pilih model dulu.",
  stopped: "Dihentikan",
  contextTrimmed: "Sebagian pesan lama tidak dikirim ke model agar muat.",
  emptyHistory: "Belum ada percakapan. Mulai dari layar utama.",
  noSearchResult: (q: string) => `Tidak ada chat yang cocok dengan "${q}".`,
  confirmDelete: (title: string) => `Hapus "${title}"? Percakapan ini tidak bisa dikembalikan.`,
  exitHint: "Tekan sekali lagi untuk keluar",
  noModels: "Belum ada model. Tambahkan provider di Pengaturan.",
  comingSoon: "Segera",
  offline: "Tidak ada internet. Riwayat tetap bisa dibaca.",
  webUnsupported: "Model ini tidak mendukung internet. Pilih model lain.",
  webNoKey: "Masukkan kunci API pencarian dulu.",
  webFreeModel: "Model gratis: riset bisa cepat menghabiskan 5 permintaan per menit.",
  backupHint: "API key tidak ikut di file cadangan. Setelah import, masukkan ulang API key di Provider.",
  confirmReplace: "Semua chat, provider, dan pengaturan di perangkat ini akan diganti isi file. API key provider yang tidak ada di file ikut dihapus.",
  confirmWipe: "Semua chat, provider, dan pengaturan akan dihapus dari perangkat ini. Ketik HAPUS untuk melanjutkan.",
};

/** "Export terakhir …" untuk pengaturan Data. */
export function exportAgo(at: number | null, now = Date.now()): string {
  if (!at) return "Belum pernah export";
  const day = (t: number) => {
    const d = new Date(t);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  };
  const days = Math.round((day(now) - day(at)) / 86_400_000);
  if (days <= 0) return "Export terakhir hari ini";
  if (days === 1) return "Export terakhir kemarin";
  return `Export terakhir ${days} hari lalu`;
}
