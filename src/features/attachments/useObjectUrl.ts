import { useEffect, useState } from "react";

/** URL sementara untuk menampilkan Blob; dilepas saat komponen dilepas atau blob berganti. */
export function useObjectUrl(blob: Blob | undefined | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) return;
    const u = URL.createObjectURL(blob);
    // URL dibuat dan dilepas bersama di effect agar aman di StrictMode (effect dijalankan dua kali).
    // eslint-disable-next-line react/set-state-in-effect
    setUrl(u);
    return () => {
      URL.revokeObjectURL(u);
      setUrl(null);
    };
  }, [blob]);
  return url;
}
