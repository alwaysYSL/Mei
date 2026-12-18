import type { PluginListenerHandle } from "@capacitor/core";
import { isNative } from ".";
import { MeiSystem } from "./mei-system";
import type { FileStats } from "../db/types";

// Akses HP v1.3 (docs/BLUEPRINT.md 15.G, 15.H, 15.L) lewat plugin native MeiSystem.
// Di browser (pengembangan) semua fungsi ini tidak tersedia.

export interface PhoneFile {
  path: string;
  name: string;
  size: number;
  modified: number;
  dir: boolean;
  mime?: string | null;
}

export interface PhoneMedia {
  id: number;
  path: string;
  name: string;
  size: number;
  taken: number;
  album: string | null;
  width: number;
  height: number;
  video: boolean;
  /** Indeks foto v1.6: cuplikan tulisan yang cocok dan label objek (bahasa Inggris). */
  ocr?: string;
  text?: string;
  labels?: string[];
}

export interface PhotoIndexStatus {
  total: number;
  indexed: number;
  enabled: boolean;
  running: boolean;
  lastRun: number;
  /** Model ML Kit belum siap (masih diunduh Google Play Services). */
  modelMissing: boolean;
  bytes: number;
}

export interface PhoneEvent {
  id: number;
  title: string;
  start: number;
  end: number;
  allDay: boolean;
  location?: string | null;
  calendar?: string | null;
  calendarId?: number;
  color?: number;
  description?: string | null;
  /** Bagian dari acara berulang (v1.5). */
  recurring?: boolean;
  rrule?: string | null;
  duration?: string | null;
}

export interface PhoneCalendar {
  id: number;
  name: string;
  writable: boolean;
  primary: boolean;
  account: string;
}

export interface PhoneContact {
  id: number;
  name: string;
  phones: string[];
  emails: string[];
  note?: string | null;
}

export interface StorageCategory {
  key: "bigVideos" | "oldDownloads" | "apks" | "duplicates" | "screenshots";
  count: number;
  bytes: number;
  items: PhoneFile[];
}

export interface AccessStatus {
  files: boolean;
  gallery: boolean;
  calendar: boolean;
  contacts: boolean;
}

export type SharedItem = { kind: "file"; path: string; name: string; mime: string | null; size: number } | { kind: "text"; text: string; subject?: string };

interface Plugin {
  accessStatus(): Promise<AccessStatus>;
  requestAllFiles(): Promise<AccessStatus | void>;
  requestAccess(o: { kind: "gallery" | "calendar" | "contacts" }): Promise<AccessStatus>;
  searchFiles(o: Record<string, unknown>): Promise<{ files: PhoneFile[]; root: string; stats?: FileStats }>;
  listFolder(o: { path: string; excluded: string[] }): Promise<{ files: PhoneFile[]; root: string }>;
  readFile(o: { path: string }): Promise<{ data: string }>;
  writeFile(o: { path: string; data: string }): Promise<void>;
  stat(o: { path: string }): Promise<{ exists: boolean; file?: PhoneFile }>;
  fileOp(o: { op: "move" | "copy" | "mkdir" | "delete"; from?: string; to?: string }): Promise<void>;
  analyzeStorage(o: { excluded: string[] }): Promise<{ total: number; free: number; scanned: number; categories: StorageCategory[] }>;
  searchMedia(o: Record<string, unknown>): Promise<{ items: PhoneMedia[]; albums: { name: string; count: number }[] }>;
  thumbnail(o: { id: number; video: boolean; size: number }): Promise<{ data: string }>;
  calendarEvents(o: { start: number; end: number; query?: string }): Promise<{ events: PhoneEvent[]; calendars: PhoneCalendar[] }>;
  calendarEvent(o: { id: number }): Promise<{ event?: PhoneEvent }>;
  calendarWrite(o: { op: "insert" | "update" | "delete"; id?: number; calendarId?: number; event?: Partial<PhoneEvent> }): Promise<{ id?: number }>;
  cancelEventInstance(o: { id: number; begin: number }): Promise<{ id: number }>;
  contactWrite(
    o:
      | { op: "insert"; name: string; phones: string[]; emails: string[]; note: string }
      | { op: "update"; id: number; kind: "name" | "phone" | "email" | "note"; oldValue?: string | null; newValue: string }
      | { op: "deleteRaw"; rawId: number },
  ): Promise<{ rawId?: number }>;
  searchContacts(o: { query: string; limit?: number; id?: number }): Promise<{ contacts: PhoneContact[] }>;
  openIntent(o: { action: "dial" | "sms" | "email"; value: string }): Promise<void>;
  takeShared(): Promise<{ items: SharedItem[] }>;
  photoIndexConfigure(o: { enabled: boolean; excluded: string[] }): Promise<void>;
  photoIndexStatus(): Promise<PhotoIndexStatus>;
  photoIndexRun(o: { maxMs: number; after?: number; before?: number; album?: string }): Promise<{ indexed: number; remaining: number; modelMissing: boolean }>;
  photoIndexSearch(o: { text: string[]; labels: string[]; after?: number; before?: number; album?: string; limit?: number }): Promise<{ items: PhoneMedia[] }>;
  photoIndexClear(): Promise<void>;
  addListener(event: "shareReceived", cb: () => void): Promise<PluginListenerHandle>;
}

export const Phone = MeiSystem as unknown as Plugin;
export const phoneAvailable = isNative;

export async function accessStatus(): Promise<AccessStatus> {
  if (!isNative) return { files: false, gallery: false, calendar: false, contacts: false };
  try {
    return await Phone.accessStatus();
  } catch {
    return { files: false, gallery: false, calendar: false, contacts: false };
  }
}

export function base64ToBlob(data: string, type: string): Blob {
  const bin = atob(data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

const MIME: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  heic: "image/heic",
  txt: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
  json: "application/json",
  mp4: "video/mp4",
  mp3: "audio/mpeg",
  apk: "application/vnd.android.package-archive",
  zip: "application/zip",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xls: "application/vnd.ms-excel",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  epub: "application/epub+zip",
  tsv: "text/tab-separated-values",
};

export function mimeOf(name: string): string {
  return MIME[name.split(".").pop()?.toLowerCase() ?? ""] ?? "application/octet-stream";
}

/** File di HP sebagai objek File, agar bisa diproses seperti lampiran biasa. */
export async function readPhoneFile(path: string, name = path.split("/").pop() ?? "file"): Promise<File> {
  const { data } = await Phone.readFile({ path });
  return new File([base64ToBlob(data, mimeOf(name))], name, { type: mimeOf(name) });
}
