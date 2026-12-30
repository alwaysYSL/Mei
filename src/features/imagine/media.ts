import { Capacitor } from "@capacitor/core";
import type { ImagineKind, ImagineOutput } from "../../core/db/types";
import { isNative } from "../../core/platform";
import { MeiSystem } from "../../core/platform/mei-system";

// File hasil Imagine (docs/BLUEPRINT.md 15.W). Di Android, file diunduh langsung oleh native
// (ImagineMedia.java) ke Pictures/Mei/Imagine/Image|Video, atau ke folder aplikasi jika simpan ke
// galeri dimatikan. Di browser (pengembangan) file tidak diunduh; URL kie.ai dipakai langsung.

interface Native {
  imagineSave(o: { url: string; authorization?: string; name: string; mimeType: string; video: boolean; gallery: boolean }): Promise<{ uri: string; path?: string; size: number; gallery: boolean }>;
  imagineSaveData(o: { data: string; name: string; mimeType: string; video: boolean; gallery: boolean }): Promise<{ uri: string; path?: string; size: number; gallery: boolean }>;
  imagineDelete(o: { uri: string }): Promise<void>;
  imagineShare(o: { uri: string; mimeType: string }): Promise<void>;
}
const N = MeiSystem as unknown as Native;

export function mimeOf(url: string, kind: ImagineKind): string {
  const ext = /\.([a-z0-9]{2,5})(?:[?#]|$)/i.exec(url)?.[1]?.toLowerCase();
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  if (ext === "gif") return "image/gif";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "mp4") return "video/mp4";
  if (ext === "webm") return "video/webm";
  if (ext === "mov") return "video/quicktime";
  return kind === "video" ? "video/mp4" : "image/jpeg";
}

const EXT: Record<string, string> = { "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/jpeg": "jpg", "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov" };

/** "Mei_Imagine_20261230_210412_1.jpg" */
export function fileName(createdAt: number, index: number, mime: string, taskId: string | null): string {
  const d = new Date(createdAt);
  const p = (n: number) => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  const tag = (taskId ?? "").replace(/[^a-z0-9]/gi, "").slice(-6);
  return `Mei_Imagine_${stamp}${tag ? `_${tag}` : ""}_${index + 1}.${EXT[mime] ?? "bin"}`;
}

/** `authorization` hanya untuk file hasil provider yang butuh API key (video Kenari). */
export async function saveOutput(url: string, name: string, mimeType: string, kind: ImagineKind, gallery: boolean, authorization?: string): Promise<Pick<ImagineOutput, "uri" | "path" | "size">> {
  if (!isNative) return { uri: null, path: null, size: null };
  const r = await N.imagineSave({ url, authorization, name, mimeType, video: kind === "video", gallery });
  return { uri: r.uri, path: r.gallery ? (r.path ?? null) : null, size: r.size };
}

/** Gambar dari provider berupa base64 (data URL), bukan link. */
export async function saveOutputData(base64: string, name: string, mimeType: string, kind: ImagineKind, gallery: boolean): Promise<Pick<ImagineOutput, "uri" | "path" | "size">> {
  if (!isNative) return { uri: null, path: null, size: null };
  const r = await N.imagineSaveData({ data: base64, name, mimeType, video: kind === "video", gallery });
  return { uri: r.uri, path: r.gallery ? (r.path ?? null) : null, size: r.size };
}

export async function deleteOutput(o: ImagineOutput): Promise<void> {
  if (isNative && o.uri) await N.imagineDelete({ uri: o.uri }).catch(() => {});
}

export async function shareOutput(o: ImagineOutput): Promise<void> {
  if (isNative && o.uri) return N.imagineShare({ uri: o.uri, mimeType: o.mimeType });
  window.open(o.url, "_blank", "noopener,noreferrer");
}

/** Sumber untuk <img>/<video>: file di HP jika ada, selain itu URL kie.ai (berlaku 14 hari). */
export function displaySrc(o: ImagineOutput | undefined): string | undefined {
  if (!o) return undefined;
  if (o.uri && isNative) return Capacitor.convertFileSrc(o.uri);
  return o.url;
}
