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
  /** Ingatan yang disimpan, diubah, atau dihapus di jawaban ini (chip "Diingat"). */
  | { type: "memory"; op: "saved" | "updated" | "forgotten"; id: string; text: string; before?: Pick<Memory, "text" | "category" | "expiresAt"> | null };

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
  /** Kartu rencana: beberapa langkah dalam satu persetujuan (docs/BLUEPRINT.md 15.N). */
  | "plan";

/** Satu potongan perubahan isi file: baris lama, baris baru, dan baris di sekitarnya. */
export interface DiffHunk {
  before: string[];
  del: string[];
  add: string[];
  after: string[];
}

export interface Approval {
  kind: "files" | "calendar" | "contacts" | "plan";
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
  /** Lama model berpikir sebelum teks jawaban pertama, dalam ms. */
  reasoningMs?: number | null;
  /** Pesan user: ikon internet dinyalakan untuk pesan ini (docs/BLUEPRINT.md 15.E). */
  web?: boolean;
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
