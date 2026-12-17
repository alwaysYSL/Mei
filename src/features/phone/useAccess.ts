import { useCallback, useEffect, useState } from "react";
import { accessStatus, type AccessStatus } from "../../core/platform/phone";

// Status izin Android untuk akses HP. Dibaca ulang saat pengguna kembali ke aplikasi, misalnya
// setelah menyalakan "Akses semua file" di layar sistem.

export function useAccess(): { access: AccessStatus | null; refresh: () => Promise<AccessStatus> } {
  const [access, setAccess] = useState<AccessStatus | null>(null);
  const refresh = useCallback(async () => {
    const a = await accessStatus();
    setAccess(a);
    return a;
  }, []);
  useEffect(() => {
    // Status izin datang dari sistem luar (Android), lalu disimpan di state.
    let alive = true;
    void accessStatus().then((a) => alive && setAccess(a));
    const onVisible = () => {
      if (document.visibilityState === "visible") void accessStatus().then((a) => alive && setAccess(a));
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  return { access, refresh };
}
