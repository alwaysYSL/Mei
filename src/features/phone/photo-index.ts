import { useEffect } from "react";
import type { Settings } from "../../core/db/repositories/settings";
import { isNative } from "../../core/platform";
import { accessStatus, Phone } from "../../core/platform/phone";

// Indeks foto v1.6 (docs/BLUEPRINT.md 15.O). Pengindeksan berjalan native (PhotoIndexWorker) saat HP
// diisi daya; di sini hanya pengaturannya diteruskan ke Android: nyala/mati dan folder dikecualikan.

export async function configurePhotoIndex(s: Settings): Promise<void> {
  if (!isNative) return;
  const access = await accessStatus();
  const enabled = s.phoneGallery && access.gallery && s.photoIndex;
  await Phone.photoIndexConfigure({ enabled, excluded: s.excludedFolders }).catch(() => {});
}

/** Dipasang di AppShell: menyelaraskan jadwal setiap pengaturan terkait berubah. */
export function usePhotoIndexSync(s: Settings | null) {
  const key = s ? `${s.phoneGallery}|${s.photoIndex}|${s.excludedFolders.join("\n")}` : "";
  useEffect(() => {
    if (s) void configurePhotoIndex(s);
    // Hanya bergantung pada nilai yang diteruskan ke Android.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}
