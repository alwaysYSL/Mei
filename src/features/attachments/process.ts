import { newId } from "../../core/db/db";

// Menyiapkan lampiran di HP sebelum dikirim (docs/BLUEPRINT.md 15.B):
// gambar dikompres, dokumen dibaca menjadi teks.

export const MAX_ATTACHMENTS = 5;
export const MAX_FILE_BYTES = 20 * 1024 * 1024;
/** Batas teks per dokumen yang disimpan; sisanya tidak mungkin muat di konteks model mana pun. */
export const MAX_TEXT_CHARS = 400_000;
const IMAGE_MAX_SIDE = 1600;
const IMAGE_QUALITY = 0.85;

const TEXT_EXT =
  /\.(txt|md|markdown|csv|tsv|json|xml|html?|css|scss|js|mjs|cjs|ts|tsx|jsx|py|java|kt|kts|c|h|cpp|hpp|cc|cs|go|rs|php|rb|swift|dart|sh|bash|zsh|ps1|ya?ml|toml|ini|cfg|conf|env|sql|log|srt|vtt|tex)$/i;

/** Nilai `accept` untuk pemilih file dokumen. */
export const DOCUMENT_ACCEPT = [
  "application/pdf",
  ".pdf",
  ".docx",
  ".xlsx",
  ".xls",
  ".ods",
  ".pptx",
  ".epub",
  "text/*",
  ".md",
  ".markdown",
  ".csv",
  ".json",
  ".xml",
  ".yaml",
  ".yml",
  ".log",
  ".py",
  ".js",
  ".ts",
  ".tsx",
  ".java",
  ".kt",
  ".c",
  ".cpp",
  ".go",
  ".rs",
  ".php",
  ".sql",
  ".sh",
  "image/*",
].join(",");

export interface PendingAttachment {
  id: string;
  kind: "image" | "document";
  name: string;
  mimeType: string;
  size: number;
  status: "processing" | "ready" | "error";
  error?: string;
  blob?: Blob;
  extractedText?: string | null;
  pages?: number | null;
  noText?: boolean;
  width?: number | null;
  height?: number | null;
}

export class AttachmentError extends Error {}

export function kindOf(file: File): "image" | "document" | null {
  if (file.type.startsWith("image/")) return "image";
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) return "document";
  if (/\.docx$/i.test(file.name)) return "document";
  if (OFFICE_EXT.test(file.name)) return "document";
  if (file.type.startsWith("text/") || TEXT_EXT.test(file.name)) return "document";
  return null;
}

/** Spreadsheet, presentasi, dan buku (docs/BLUEPRINT.md 15.N). */
const OFFICE_EXT = /\.(xlsx|xlsm|xls|ods|pptx|epub)$/i;

async function compressImage(file: File): Promise<{ blob: Blob; width: number; height: number }> {
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new AttachmentError("Format gambar ini tidak didukung.");
  }
  const scale = Math.min(1, IMAGE_MAX_SIDE / Math.max(bmp.width, bmp.height));
  const width = Math.round(bmp.width * scale);
  const height = Math.round(bmp.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new AttachmentError("Gambar tidak bisa diproses.");
  // JPEG tidak punya transparansi: latar putih agar PNG transparan tidak menjadi hitam.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bmp, 0, 0, width, height);
  bmp.close();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", IMAGE_QUALITY));
  if (!blob) throw new AttachmentError("Gambar tidak bisa diproses.");
  return { blob, width, height };
}

async function readDocument(file: File): Promise<{ text: string; pages?: number }> {
  if (OFFICE_EXT.test(file.name)) {
    const x = await import("./extract");
    try {
      if (/\.pptx$/i.test(file.name)) return await x.extractPptx(await file.arrayBuffer());
      if (/\.epub$/i.test(file.name)) return await x.extractEpub(await file.arrayBuffer());
      return await x.extractSheet(await file.arrayBuffer());
    } catch {
      throw new AttachmentError(`${file.name.split(".").pop()?.toUpperCase()} ini tidak bisa dibaca.`);
    }
  }
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
    const { extractPdf } = await import("./extract");
    try {
      return await extractPdf(await file.arrayBuffer());
    } catch (e) {
      if ((e as Error)?.name === "PasswordException") throw new AttachmentError("PDF ini dilindungi kata sandi.");
      throw new AttachmentError("PDF ini tidak bisa dibaca.");
    }
  }
  if (/\.docx$/i.test(file.name)) {
    const { extractDocx } = await import("./extract");
    try {
      return await extractDocx(await file.arrayBuffer());
    } catch {
      throw new AttachmentError("DOCX ini tidak bisa dibaca.");
    }
  }
  return { text: await file.text() };
}

/** Memproses satu file. Tidak melempar: kegagalan dikembalikan sebagai status "error". */
export async function processFile(file: File, id = newId()): Promise<PendingAttachment> {
  const kind = kindOf(file);
  const base = { id, name: file.name || (kind === "image" ? "Gambar" : "Dokumen"), mimeType: file.type || "application/octet-stream", size: file.size };
  try {
    if (!kind) throw new AttachmentError("Jenis file ini belum didukung. Pilih gambar, PDF, DOCX, XLSX, PPTX, EPUB, atau file teks.");
    if (file.size > MAX_FILE_BYTES) throw new AttachmentError("File lebih dari 20 MB.");
    if (kind === "image") {
      const img = await compressImage(file);
      return { ...base, kind, mimeType: "image/jpeg", size: img.blob.size, status: "ready", blob: img.blob, width: img.width, height: img.height, extractedText: null };
    }
    const doc = await readDocument(file);
    const text = doc.text.length > MAX_TEXT_CHARS ? doc.text.slice(0, MAX_TEXT_CHARS) : doc.text;
    return {
      ...base,
      kind,
      status: "ready",
      blob: file,
      extractedText: text,
      pages: doc.pages ?? null,
      // PDF hasil scan: halaman berisi gambar, hampir tanpa teks.
      noText: text.replace(/\s/g, "").length < 20,
    };
  } catch (e) {
    return { ...base, kind: kind ?? "document", status: "error", error: e instanceof AttachmentError ? e.message : "File tidak bisa dibaca." };
  }
}

export function formatSize(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toLocaleString("id-ID", { maximumFractionDigits: 1 })} MB`;
}

/** "PDF · 12 hlm · 1,2 MB" */
export function docMeta(a: { name: string; size: number; pages?: number | null }): string {
  const ext = a.name.includes(".") ? a.name.split(".").pop()!.toUpperCase() : "FILE";
  return [ext, a.pages ? `${a.pages} hlm` : null, formatSize(a.size)].filter(Boolean).join(" · ");
}
