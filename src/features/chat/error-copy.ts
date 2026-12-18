// Teks error bersuara Mei (docs/DESIGN.md 6, "Pesan error").

export type ErrorAction = "retry" | "continue" | "open_provider" | "pick_free" | "pick_model" | "retry_no_limit" | "lower_reasoning" | "cancel" | "test_connection";

export interface ErrorCopy {
  title: string;
  body: string;
  actions: ErrorAction[];
}

export interface CopyVars {
  provider: string;
  model: string;
  address: string;
  gatewayMessage: string;
  limit: number | null;
}

export function errorCopy(code: string, v: CopyVars): ErrorCopy {
  const who = v.address.trim() || "kamu";
  switch (code) {
    case "auth":
      return { title: "API key ditolak", body: `${v.provider} menolak API key yang tersimpan. Periksa atau ganti key-nya.`, actions: ["open_provider", "retry"] };
    case "credit":
      return { title: "Kredit habis", body: `Saldo di ${v.provider} tidak cukup untuk model ini. Model gratis tetap bisa dipakai.`, actions: ["pick_free", "retry"] };
    case "model_not_found":
      return { title: "Model tidak tersedia", body: `${v.model} tidak ditemukan di ${v.provider}, mungkin sudah dihentikan.`, actions: ["pick_model"] };
    case "bad_param":
      return { title: "Permintaan ditolak", body: v.gatewayMessage || `${v.provider} menolak permintaan ini.`, actions: ["retry", "pick_model"] };
    case "rate_limit":
      return {
        title: "Kuota model gratis habis",
        body: `${v.model} hanya menerima ${v.limit ?? "beberapa"} permintaan per menit. Pesan ${who} sudah saya antrekan dan akan terkirim otomatis.`,
        actions: ["pick_free", "pick_model", "cancel"],
      };
    case "rate_limit_final":
      return { title: "Kuota model gratis masih habis", body: `${v.model} masih menolak permintaan. Coba lagi sebentar lagi atau pakai model lain.`, actions: ["retry", "pick_free", "pick_model"] };
    case "reasoning_exhausted":
      return { title: "Kehabisan token saat berpikir", body: "Model memakai seluruh batas token untuk berpikir sebelum sempat menjawab.", actions: ["retry_no_limit", "lower_reasoning"] };
    case "network":
      return { title: `Tidak bisa terhubung ke ${v.provider}`, body: `Saya tidak bisa menghubungi ${v.provider}. Periksa Base URL-nya, atau ${v.provider} mungkin sedang bermasalah.`, actions: ["retry", "test_connection"] };
    case "offline":
      return { title: "Tidak ada internet", body: "Saya kirim ulang otomatis begitu koneksi kembali.", actions: ["retry"] };
    case "interrupted":
      return { title: "Jawaban terputus", body: "Koneksi terputus di tengah jawaban. Bagian yang sudah masuk saya simpan.", actions: ["retry"] };
    case "timeout":
      return { title: "Tidak ada respons", body: `${v.model} belum merespons setelah 60 detik.`, actions: ["retry", "pick_model"] };
    case "server":
      return { title: `${v.provider} bermasalah`, body: v.gatewayMessage || `${v.provider} sedang mengalami gangguan.`, actions: ["retry", "pick_model"] };
    case "missing_key":
      return { title: "API key perlu dimasukkan ulang", body: `Saya tidak bisa membaca API key ${v.provider} dari penyimpanan aman. Riwayat chat tetap utuh.`, actions: ["open_provider"] };
    case "no_model":
      return { title: "Model tidak tersedia", body: "Model untuk percakapan ini sudah dihapus atau provider-nya nonaktif. Pilih model lain.", actions: ["pick_model"] };
    default:
      return { title: "Terjadi kesalahan", body: v.gatewayMessage || "Permintaan gagal.", actions: ["retry"] };
  }
}

export const ACTION_LABEL: Record<ErrorAction, string> = {
  retry: "Coba lagi",
  continue: "Lanjutkan",
  open_provider: "Buka provider",
  pick_free: "Pilih model gratis",
  pick_model: "Model lain",
  retry_no_limit: "Ulangi tanpa batas",
  lower_reasoning: "Kurangi reasoning",
  cancel: "Batal",
  test_connection: "Uji koneksi",
};
