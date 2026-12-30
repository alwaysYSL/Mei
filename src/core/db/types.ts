import type { WireMessage } from "../api/request-builder";
// Tipe data lokal. Sumber: docs/BLUEPRINT.md bagian 7.

/** Id preset di features/providers/presets.ts ("kenari", "custom", …). */
export type ProviderPreset = string;

export interface ProviderOptions {
  maxTokensField: "max_tokens" | "max_completion_tokens";
  streamUsage: boolean;
  reasoningParam: string;
}

export interface ConnectionCheck {
  at: number;
  models: "ok" | "cors" | "error";
  auth: "ok" | "error" | "skipped";
  stream: "ok" | "error" | "skipped";
  message?: string;
}

export interface Provider {
  id: string;
  name: string;
  preset: ProviderPreset;
  baseUrl: string;
  enabled: boolean;
  options: ProviderOptions;
  lastCheck: ConnectionCheck | null;
  createdAt: number;
  updatedAt: number;
}

/** `null` berarti tidak diketahui. */
export interface ModelCapabilities {
  vision: boolean | null;
  reasoning: boolean | null;
  tools: boolean | null;
  fileInput: boolean | null;
}

export interface ModelPricing {
  free: boolean;
  currency: string | null;
  input: number | null;
  output: number | null;
  unit: string | null;
}

/** Override dari pengguna atau dari fallback parameter (blueprint 8.C). */
export interface ModelOverrides {
  capabilities?: Partial<ModelCapabilities>;
  /** Parameter yang pernah ditolak model ini dan tidak dikirim lagi. */
  rejectedParams?: string[];
}

export interface Model {
  /** `${providerId}::${modelId}` */
  id: string;
  providerId: string;
  modelId: string;
  name: string;
  ownedBy: string | null;
  contextLength: number | null;
  capabilities: ModelCapabilities;
  reasoningLevels: string[];
  pricing: ModelPricing | null;
  sunsetAt: number | null;
  source: "api" | "manual";
  available: boolean;
  overrides: ModelOverrides;
  favorite: boolean;
  hidden: boolean;
  syncedAt: number;
  /**
   * Model gambar atau video (v1.11, docs/BLUEPRINT.md 15.W.10). `null` untuk model chat biasa;
   * `undefined` pada model yang disinkronkan sebelum v1.11 (belum diketahui).
   */
  media?: ModelMedia | null;
}

/** Kemampuan model gambar/video dari daftar model provider (Kenari: `endpoints`, `video_*`, `pricing_lines`). */
export interface ModelMedia {
  /** API yang dilayani model, misalnya ["images"], ["videos"], atau ["chat"]. */
  endpoints: string[];
  /** Menerima gambar sebagai input (edit gambar, image to video). `null` = tidak diketahui. */
  imageInput: boolean | null;
  /** Gambar per request lewat `n`. */
  imageMaxCount?: number;
  videoDurations?: number[];
  videoResolutions?: string[];
  videoAspects?: string[];
  /** 0 = tidak menerima `input_images`. Tidak ada = tidak diketahui. */
  maxReferenceImages?: number;
  videoExtensions?: boolean;
  /** Model khusus untuk satu operasi (lipsync, upscale, ...), bukan pembuatan dari prompt. */
  operation?: string;
  /** Harga per unit dalam micro-Rupiah. */
  prices: { unit: string; variant: string | null; microIdr: number }[];
}

export type Persona = "mei" | "neutral";

export interface ChatParams {
  temperature?: number;
  maxTokens?: number;
  reasoningEffort?: string;
}

export interface Conversation {
  id: string;
  title: string;
  /** "auto": potongan pesan pertama, "model": dibuat model (judul otomatis), "user": diganti pengguna. */
  titleSource: "auto" | "model" | "user";
  /** `models.id` untuk pesan berikutnya. */
  modelRef: string | null;
  persona: Persona;
  customInstructions: string;
  params: ChatParams;
  /** Pesan terakhir di cabang yang sedang tampil. */
  currentLeafId: string | null;
  pinned: boolean;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
}

/** "queued": menunggu kuota rate limit sebelum dikirim (blueprint 8.G). */
export type MessageStatus = "complete" | "streaming" | "queued" | "stopped" | "interrupted" | "error";

export interface TokenUsage {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  /** Token masuk yang diambil dari cache prompt provider (v1.8), jika dilaporkan. */
  cachedTokens?: number;
  /** Jumlah permintaan ke model untuk jawaban ini (v1.8). */
  requests?: number;
  /** Bagian token keluar yang dipakai model untuk berpikir (v1.9.1), jika dilaporkan. */
  reasoningTokens?: number;
}

export interface MessageError {
  code: string;
  message: string;
  status?: number;
  /** Epoch ms: kapan pesan yang diantrekan dikirim ulang. */
  retryAt?: number;
}

/** Satu langkah alat dalam jawaban (docs/BLUEPRINT.md 15.D). */
export interface ToolStep {
  id: string;
  /** Nama alat, misalnya "web_search" atau "fetch_page". */
  name: string;
  args: Record<string, unknown>;
  status: "running" | "done" | "error";
  /** Ringkasan untuk ditampilkan, misalnya "5 hasil" atau "1.840 kata". */
  summary: string;
  /** Hasil pencarian (judul, URL, tanggal) untuk rincian langkah. */
  results?: { title: string; url: string; date?: string | null }[];
  error?: string;
  startedAt: number;
  endedAt?: number;
  /** Hasil yang ditampilkan sebagai kartu (file, foto, agenda, kontak, penyimpanan). */
  output?: StepOutput;
  /** Aksi yang mengubah sesuatu dan menunggu persetujuan (docs/BLUEPRINT.md 15.H). */
  approval?: Approval;
  /** Kemajuan selama berjalan, misalnya "Mengindeks Download · 340/1.204". */
  progress?: string;
  /** Posisi di teks jawaban saat alat dipanggil; langkah tampil di titik ini. Tidak ada = di atas. */
  textOffset?: number;
  /** Putaran model (v1.7): langkah dengan nomor sama diminta dalam satu giliran model. */
  round?: number;
  /** Catatan kerja Mei sebelum langkah ini (v1.7), hanya di langkah pertama putarannya. */
  narration?: string;
  /** Id panggilan alat dan hasil untuk model (dipotong), agar pekerjaan bisa dilanjutkan (v1.7). */
  callId?: string;
  result?: string;
}

/** Ringkasan semua file yang cocok di find_files (v1.7), bukan hanya yang ditampilkan. */
export interface FileStats {
  count: number;
  bytes: number;
  byExt: { key: string; count: number; bytes: number }[];
  byFolder: { key: string; count: number; bytes: number }[];
}

export interface FileInfo {
  path: string;
  name: string;
  size: number;
  modified: number;
  dir?: boolean;
  /** Cuplikan isi yang cocok (pencarian isi, v1.5). */
  snippet?: string;
  /** Kata yang dicari, untuk ditandai di cuplikan. */
  terms?: string[];
}

export interface MediaInfo {
  id: number;
  path: string;
  name: string;
  size: number;
  taken: number;
  album: string | null;
  width: number;
  height: number;
  video: boolean;
  /** Cuplikan tulisan di foto yang cocok (v1.6). */
  ocr?: string;
  /** Label objek (bahasa Inggris), misalnya "Dog". */
  labels?: string[];
}

export interface EventInfo {
  id: number;
  title: string;
  start: number;
  end: number;
  allDay: boolean;
  location?: string | null;
  calendar?: string | null;
}

export type StepOutput =
  | { type: "files"; files: FileInfo[]; total: number; stats?: FileStats; label?: string }
  | { type: "photos"; items: MediaInfo[]; viewed?: number[] }
  | { type: "events"; events: EventInfo[]; start: number; end: number }
  | { type: "contacts"; contacts: { id: number; name: string; phones: string[]; emails: string[] }[] }
  | { type: "storage"; total: number; free: number; scanned: number; categories: { key: string; count: number; bytes: number }[] }
  /** GitHub (v1.8): perubahan tertunda di workspace (cuplikan saat langkah selesai). */
  | { type: "gh-workspace"; repo: string; branch: string | null; prNumber: number | null; rev: number; files: GhFileDiff[] }
  /** GitHub: PR yang dibuat atau diperbarui, dengan commit terakhirnya (untuk status CI). */
  | { type: "gh-pr"; repo: string; number: number; title: string; url: string; head: string; base: string; sha: string; add: number; del: number }
  /** GitHub: branch asal berubah di file yang sama sejak dibaca. */
  | { type: "gh-conflict"; repo: string; base: string; paths: string[] }
  /** GitHub: daftar issue atau PR. */
  | { type: "gh-issues"; repo: string; items: { number: number; title: string; url: string; labels: string[]; updatedAt: number; pr: boolean; state: string }[] }
  /** Ingatan yang disimpan, diubah, atau dihapus di jawaban ini (chip "Diingat"). */
  | { type: "memory"; op: "saved" | "updated" | "forgotten"; id: string; text: string; before?: Pick<Memory, "text" | "category" | "expiresAt"> | null };

export interface GhFileDiff {
  path: string;
  status: "modified" | "added" | "deleted";
  add: number;
  del: number;
  hunks: DiffHunk[];
}

export type UndoOp =
  | { op: "move"; from: string; to: string }
  | { op: "restore"; trashId: string }
  | { op: "remove"; path: string }
  | { op: "event-delete"; id: number }
  | { op: "event-update"; id: number; before: Partial<EventInfo> & { description?: string | null } }
  | { op: "event-insert"; calendarId: number; event: Partial<EventInfo> & { description?: string | null; rrule?: string | null } }
  /** Membatalkan pembatalan satu kejadian acara berulang: hapus event pengecualiannya. */
  | { op: "event-exception-delete"; id: number }
  | { op: "contact-delete-raw"; rawId: number }
  | { op: "contact-update"; id: number; kind: "name" | "phone" | "email" | "note"; oldValue: string | null; newValue: string }
  | { op: "reminder-cancel"; id: string }
  | { op: "reminder-restore"; reminder: Reminder };

export interface ApprovalItem {
  id: string;
  label: string;
  from?: string;
  to?: string;
  checked: boolean;
  /** Nama tujuan bentrok (ganti nama massal): tidak bisa dicentang. */
  clash?: boolean;
}

/** Isi kartu persetujuan GitHub (v1.8). */
export interface GhApprovalInfo {
  repo: string;
  /** Teks di bawah judul, misalnya "dari main (a1b2c3d)". */
  context?: string;
  /** Bidang yang bisa diubah pengguna sebelum menyetujui (nama branch, pesan commit, judul PR). */
  fields?: { key: string; label: string; value: string; mono?: boolean; multiline?: boolean }[];
  files?: { path: string; status: "modified" | "added" | "deleted"; add: number; del: number }[];
  /** Peringatan, misalnya pola secret di diff. */
  warnings?: string[];
  /** Baris ringkasan tambahan (label/nilai). */
  rows?: { label: string; value: string }[];
  /** Hasil: PR atau issue yang dibuat. */
  url?: string;
  number?: number;
}

/** Satu langkah di kartu rencana. */
export interface PlanStep {
  id: string;
  tool: string;
  title: string;
  subtitle?: string;
  /** Daftar item langkah ini, untuk "Lihat N …". */
  items?: ApprovalItem[];
  /** Persiapan langkah gagal; diperiksa lagi saat dijalankan (bisa bergantung langkah sebelumnya). */
  note?: string;
  status: "pending" | "running" | "done" | "failed" | "skipped";
  result?: string;
  error?: string;
  /** "9/14" selama berjalan. */
  progress?: string;
}

export type ApprovalOp =
  | "move"
  | "rename"
  | "copy"
  | "mkdir"
  | "delete"
  | "restore"
  | "write"
  | "edit"
  | "event-add"
  | "event-update"
  | "event-delete"
  | "reminder-add"
  | "reminder-cancel"
  | "contact-add"
  | "contact-update"
  | "gh-commit"
  | "gh-merge"
  | "gh-issue"
  | "gh-comment"
  /** Kartu rencana: beberapa langkah dalam satu persetujuan (docs/BLUEPRINT.md 15.N). */
  | "plan";

/** Satu potongan perubahan isi file: baris lama, baris baru, dan baris di sekitarnya. */
export interface DiffHunk {
  before: string[];
  del: string[];
  add: string[];
  after: string[];
  /** Nomor baris (1-based) baris pertama hunk di file lama (v1.8, diff GitHub). */
  at?: number;
}

export interface Approval {
  kind: "files" | "calendar" | "contacts" | "plan" | "github";
  op: ApprovalOp;
  title: string;
  subtitle?: string;
  items: ApprovalItem[];
  status: "pending" | "approved" | "rejected" | "auto";
  /** Ringkasan setelah dijalankan, misalnya "5 file dipindah ke sampah". */
  result?: string;
  /** Baris kedua hasil, misalnya "1,4 GB · bisa dikembalikan 30 hari". */
  detail?: string;
  failed?: string[];
  /** Entri riwayat aksi untuk aksi ini. */
  actionId?: string;
  /** Ringkasan di atas daftar item, misalnya Dari/Ke/Isi/Ukuran (docs/BLUEPRINT.md 15.M). */
  summary?: { label: string; value: string }[];
  /** Perubahan isi file (edit_file). */
  diff?: DiffHunk[];
  /** File hasil aksi tulis, untuk tombol Buka dan Bagikan di kartu selesai. */
  file?: { path: string; name: string; size: number; inMeiFolder: boolean; sourceUrl?: string; sourceTitle?: string };
  /** Alasan dari pengguna saat menolak. */
  reason?: string;
  /** Pola ganti nama massal. */
  pattern?: string;
  /** Aksi GitHub (v1.8, docs/BLUEPRINT.md 15.S): isi kartu, bidang yang bisa diubah, dan hasil. */
  gh?: GhApprovalInfo;
  /** Bidang kontak (tambah/ubah): nilai baru dan, jika diubah, nilai lama. */
  fields?: { label: string; value: string; old?: string }[];
  /** Langkah-langkah kartu rencana. */
  steps?: PlanStep[];
  undo?: UndoOp[];
  undone?: boolean;
}

/** File di sampah Mei (Documents/Mei/.sampah), bisa dikembalikan selama 30 hari. */
export interface TrashEntry {
  id: string;
  original: string;
  trashPath: string;
  name: string;
  size: number;
  deletedAt: number;
}

/** Riwayat aksi yang mengubah file atau kalender. */
export interface ActionLogEntry {
  id: string;
  at: number;
  conversationId: string | null;
  summary: string;
  details: string[];
  undone?: boolean;
}

/** Ingatan Mei lintas percakapan (docs/BLUEPRINT.md 15.M). */
export type MemoryCategory = "preferensi" | "proyek" | "orang" | "rutinitas";

export interface Memory {
  id: string;
  text: string;
  category: MemoryCategory;
  /** Epoch ms; setelah lewat, ingatan tidak dikirim lagi dan tampil sebagai kedaluwarsa. */
  expiresAt: number | null;
  sourceConversationId: string | null;
  sourceTitle: string | null;
  createdAt: number;
  updatedAt: number;
}

export type ReminderRepeat = "none" | "daily" | "weekly" | "monthly" | "yearly";

/** Pengingat lewat notifikasi lokal, tidak masuk kalender (docs/BLUEPRINT.md 15.M). */
export interface Reminder {
  id: string;
  title: string;
  message: string;
  /** Waktu berikutnya (epoch ms). Untuk pengingat berulang: kejadian pertama. */
  at: number;
  repeat: ReminderRepeat;
  status: "pending" | "done" | "skipped";
  /** Id notifikasi Android (bilangan bulat 31-bit). */
  notificationId: number;
  /** Notifikasi tunda yang sedang dijadwalkan, jika ada. */
  snoozeId?: number | null;
  conversationId: string | null;
  createdAt: number;
  doneAt?: number | null;
}

/** Teks file untuk pencarian isi (docs/BLUEPRINT.md 15.N). */
/** Ketersediaan alat GitHub untuk satu jawaban (v1.8). */
export type GhAvailability = "on" | "model" | "expired" | "off" | "none";

/** Perubahan satu file di workspace GitHub (v1.8). */
export interface GhChange {
  status: "modified" | "added" | "deleted";
  /** Isi baru (teks); null untuk hapus. */
  content: string | null;
  /** Isi biner baru dalam base64 (unggahan file biner). */
  base64?: string;
  /** SHA blob di commit asal; null untuk file baru. */
  baseSha: string | null;
  /** Mode file Git, misalnya "100644" atau "100755". */
  mode: string;
}

/**
 * Workspace GitHub per chat (v1.8, docs/BLUEPRINT.md 15.S.5). Perubahan yang belum di-commit; ikut
 * cadangan. `baseSha` adalah commit tempat semua file dibaca; commit baru memakai commit ini sebagai induk.
 */
export interface GhWorkspace {
  conversationId: string;
  repo: string;
  /** Branch asal (branch utama, atau branch PR setelah commit pertama). */
  base: string;
  baseSha: string;
  /** Branch utama repo saat workspace dibuat (tujuan PR). */
  defaultBranch: string;
  /** Branch PR milik Mei, setelah commit pertama. */
  branch: string | null;
  prNumber: number | null;
  files: Record<string, GhChange>;
  /** Path yang sudah dibaca di commit asal (syarat sebelum mengedit). */
  read: string[];
  /** Naik setiap kali isi workspace berubah. */
  rev: number;
  /** Perubahan yang dibuang terakhir, untuk Urungkan. */
  discarded?: { files: Record<string, GhChange>; rev: number } | null;
  updatedAt: number;
}

/** Cache isi blob GitHub per SHA (v1.8). Tidak ikut cadangan. */
/**
 * Isi yang persis dikirim ke model untuk satu jawaban (v1.9.1), agar pesan berikutnya bisa mengirim
 * riwayat yang sama byte demi byte dan memakai cache prompt provider. Satu baris per jawaban
 * (`messageId` = id jawaban), jadi setiap versi jawaban dari Ulangi punya catatannya sendiri.
 * Hanya di HP, tidak ikut cadangan.
 */
export interface PromptLogEntry {
  messageId: string;
  conversationId: string;
  /** Blok konteks aplikasi yang ditempel di pesan user induk jawaban ini. */
  context?: string;
  /** Ingatan di blok itu; blok tidak dikirim ulang jika salah satunya diubah atau dihapus. */
  memoryIds?: string[];
  /** Blok itu memuat daftar ingatan lengkap (bukan "tidak berubah"). */
  memoryFull?: boolean;
  /** Waktu blok itu dibuat (epoch ms), untuk mengecek ingatan yang diubah sesudahnya. */
  contextAt?: number;
  /** Pesan alat yang dikirim, tanpa gambar. */
  work?: WireMessage[];
  /** Posisi di `content` jawaban tempat jawaban akhir (keluaran permintaan terakhir) dimulai. */
  answerFrom?: number;
  /** Perkiraan token `work`. */
  tokens?: number;
  at: number;
}

export interface GhBlobEntry {
  sha: string;
  data: ArrayBuffer;
  size: number;
  usedAt: number;
}

/** Ikon situs yang sudah diunduh (v1.7). `data` null = gagal, dicoba lagi setelah 7 hari. */
export interface FaviconEntry {
  domain: string;
  data: string | null;
  fetchedAt: number;
}

export interface ContentIndexEntry {
  /** Path absolut. */
  path: string;
  size: number;
  modified: number;
  text: string;
  /** Tidak ada teks yang bisa dibaca (misalnya PDF hasil scan). */
  empty?: boolean;
  indexedAt: number;
}

/** Sumber bernomor yang bisa disitasi jawaban sebagai [n]. */
export interface Source {
  n: number;
  title: string;
  url: string;
  /** Cuplikan dari hasil pencarian (v1.7, untuk daftar sumber). */
  snippet?: string;
}

export interface Message {
  id: string;
  conversationId: string;
  /** `null` untuk pesan pertama. Tidak di-index karena IndexedDB tidak meng-index null. */
  parentId: string | null;
  role: "user" | "assistant";
  content: string;
  reasoning: string | null;
  status: MessageStatus;
  error: MessageError | null;
  finishReason: string | null;
  providerId: string | null;
  modelId: string | null;
  usage: TokenUsage | null;
  /** Lama model berpikir, dijumlahkan dari semua putaran jawaban ini (v1.9.1), dalam ms. */
  reasoningMs?: number | null;
  /** Pesan user: ikon internet dinyalakan untuk pesan ini (docs/BLUEPRINT.md 15.E). */
  web?: boolean;
  /** Pesan user dari tombol kartu: alat yang wajib dipanggil di giliran pertama (v1.8). */
  forceTool?: string;
  /** Jawaban: alat GitHub tidak tersedia untuk jawaban yang membutuhkannya (v1.8), beserta alasannya. */
  ghNote?: GhAvailability | null;
  /** Jawaban: langkah alat yang dijalankan sebelum jawaban akhir. */
  toolSteps?: ToolStep[];
  /** Jawaban: sumber dari internet yang bisa disitasi. */
  sources?: Source[];
  /** True jika sebagian pesan lama tidak dikirim agar muat di konteks model. */
  contextTrimmed?: boolean;
  /**
   * Pekerjaan berhenti sebelum tuntas (v1.7): batas putaran tercapai, atau model tidak menulis jawaban
   * akhir. Menampilkan pemberitahuan dengan tombol Lanjutkan.
   */
  workStop?: "limit" | "no_answer" | null;
  createdAt: number;
  updatedAt: number;
}

/** Lampiran pesan pengguna (docs/BLUEPRINT.md 15.B). */
export interface Attachment {
  id: string;
  messageId: string;
  conversationId: string;
  kind: "image" | "document";
  name: string;
  mimeType: string;
  /** Ukuran berkas yang disimpan (gambar: setelah dikompres). */
  size: number;
  /** Teks hasil ekstraksi dokumen; `null` untuk gambar. */
  extractedText: string | null;
  /** Jumlah halaman PDF, jika diketahui. */
  pages?: number | null;
  /** Dokumen tanpa teks yang bisa dibaca (misalnya PDF hasil scan). */
  noText?: boolean;
  width?: number | null;
  height?: number | null;
  blob: Blob;
  createdAt: number;
}

/** Cache pencarian gambar untuk gambar di dalam jawaban (docs/BLUEPRINT.md 15.C). */
export interface ImageCacheEntry {
  /** Kueri yang dinormalisasi. */
  query: string;
  results: ImageResult[];
  createdAt: number;
}

export interface ImageResult {
  id: string;
  title: string;
  thumbnailUrl: string;
  fullUrl: string;
  sourceUrl: string;
  license?: string;
  author?: string;
  width?: number;
  height?: number;
}

export interface AppSetting<T = unknown> {
  key: string;
  value: T;
  updatedAt: number;
}

// ---- Imagine (docs/BLUEPRINT.md 15.W) ----

export type ImagineKind = "image" | "video";
/** `uploading` dan `saving` hanya di HP; sisanya sama dengan `state` tugas kie.ai. */
export type ImagineState = "uploading" | "waiting" | "queuing" | "generating" | "saving" | "success" | "fail";
export type ImagineAction = "create" | "animate" | "edit" | "extend" | "upscale";

/** Pengaturan pembuatan. Hanya yang didukung model yang dipakai. */
export interface ImagineOptions {
  aspectRatio?: string;
  /** Detik. */
  duration?: number;
  /** "480p", "720p", "1080p" (kie.ai), atau tingkat lain dari provider ("360p", "4k"). */
  resolution?: string;
  /** Jumlah gambar per request (provider dengan `n`). */
  count?: number;
  mode?: "normal" | "fun" | "spicy";
  /** Mode kualitas Grok Imagine text to image (`enable_pro`). */
  pro?: boolean;
  /** Video 1.5. */
  audio?: boolean;
  /** Video 1.5: frame awal dipakai sebagai awal dan akhir video. */
  loop?: boolean;
  /** Perpanjang: tambahan 6 atau 10 detik, mulai dari detik ke-`extendAt`. */
  extendSeconds?: 6 | 10;
  extendAt?: number;
}

export interface ImagineOutput {
  /** URL hasil di kie.ai (berlaku 14 hari). */
  url: string;
  mimeType: string;
  /** content:// (galeri) atau file:// (folder aplikasi). `null` selama belum diunduh atau di browser. */
  uri: string | null;
  /** Lokasi yang ditampilkan, misalnya "Pictures/Mei/Imagine/Image/…". */
  path: string | null;
  size: number | null;
  /** Unduhan gagal; URL kie.ai tetap dipakai untuk tampilan. */
  error?: string;
}

export interface ImagineJob {
  id: string;
  /** taskId kie.ai, ada setelah tugas dibuat. */
  taskId: string | null;
  /** Nama model kie.ai, misalnya "grok-imagine/text-to-image". */
  model: string;
  /** Pilihan model di Mei (models.ts), misalnya "grok-video", atau "p:<models.id>" untuk model provider. */
  family: string;
  /** Provider chat yang dipakai (v1.11, 15.W.10). `null`/tidak ada = kie.ai. */
  providerId?: string | null;
  /** Nama model untuk ditampilkan, untuk model provider. */
  modelName?: string;
  kind: ImagineKind;
  action: ImagineAction;
  prompt: string;
  options: ImagineOptions;
  /** Input persis yang dikirim ke createTask. */
  input: Record<string, unknown>;
  /** Tugas sumber untuk animasi, edit, perpanjang, atau upscale. */
  parentId: string | null;
  state: ImagineState;
  failCode: string | null;
  failMsg: string | null;
  /** Perkiraan sebelum membuat dan kredit yang benar-benar terpakai. */
  estimate: number | null;
  credits: number | null;
  outputs: ImagineOutput[];
  createdAt: number;
  updatedAt: number;
  completedAt: number | null;
}
