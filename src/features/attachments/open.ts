import { isNative } from "../../core/platform";
import { openFile } from "../../core/platform/mei-system";

// Membuka lampiran di aplikasi bawaan HP (docs/BLUEPRINT.md 15.B). File ditulis dulu ke cache
// aplikasi, lalu dibuka lewat FileProvider. Di browser, file dibuka di tab baru.

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

const safeName = (name: string) => name.replace(/[\\/:*?"<>|]+/g, "_").slice(-120) || "lampiran";

export async function openAttachment(a: { id: string; name: string; mimeType: string; blob: Blob }): Promise<void> {
  if (!isNative) {
    const url = URL.createObjectURL(a.blob);
    window.open(url, "_blank", "noopener");
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return;
  }
  const { Filesystem, Directory } = await import("@capacitor/filesystem");
  const { uri } = await Filesystem.writeFile({
    path: `lampiran/${a.id.slice(0, 8)}-${safeName(a.name)}`,
    data: await toBase64(a.blob),
    directory: Directory.Cache,
    recursive: true,
  });
  await openFile(uri, a.mimeType || "application/octet-stream");
}
