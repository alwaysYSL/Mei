import { useEffect, useRef } from "react";
import { pushOverlay } from "../../core/platform/back-button";

/** Mendaftarkan overlay ke tombol back Android selama `open` bernilai true. */
export function useBackToClose(open: boolean, onClose: () => void) {
  const ref = useRef(onClose);
  useEffect(() => {
    ref.current = onClose;
  });
  useEffect(() => {
    if (!open) return;
    return pushOverlay(() => ref.current());
  }, [open]);
}
