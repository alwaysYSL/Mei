import { isNative } from "../../core/platform";
import { Phone, readPhoneFile } from "../../core/platform/phone";
import { useUi } from "../../stores/ui";
import { attachFiles } from "../attachments/attach";
import { MAX_ATTACHMENTS } from "../attachments/process";

// "Bagikan ke Mei" (docs/BLUEPRINT.md 15.G; mockup v1.3 nomor 9 dan 10). File dan teks dari aplikasi
// lain masuk ke composer layar utama sebagai lampiran dan draf; pengguna yang memutuskan mengirim.
// Salinan file di cache Mei dihapus setelah dibaca.

async function intake(onReady: () => void) {
  const { items } = await Phone.takeShared();
  if (!items.length) return;
  const ui = useUi.getState();
  const files: File[] = [];
  const texts: string[] = [];
  for (const it of items) {
    if (it.kind === "text") {
      texts.push(it.subject && !it.text.includes(it.subject) ? `${it.subject}\n${it.text}` : it.text);
      continue;
    }
    try {
      files.push(await readPhoneFile(it.path, it.name));
    } catch {
      ui.showToast(`${it.name} tidak bisa dibaca`);
    }
    void Phone.fileOp({ op: "delete", from: it.path }).catch(() => {});
  }
  if (texts.length) {
    const prev = ui.drafts.home?.trim();
    ui.setDraft("home", [prev, ...texts].filter(Boolean).join("\n\n"));
  }
  const over = files.length ? attachFiles("home", files) : 0;
  if (over) ui.showToast(`Maksimal ${MAX_ATTACHMENTS} lampiran per pesan.`);
  ui.setShared(files.length ? (files.length === 1 ? "file" : "files") : "text");
  onReady();
}

/** Memeriksa kiriman saat aplikasi dibuka dan setiap kali ada kiriman baru. Mengembalikan pelepas listener. */
export function installShareIntake(onReady: () => void): () => void {
  if (!isNative) return () => {};
  const run = () => void intake(onReady).catch(() => {});
  run();
  const handle = Phone.addListener("shareReceived", run);
  return () => void handle.then((h) => h.remove());
}
