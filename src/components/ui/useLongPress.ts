import { useEffect, useRef, type MouseEvent as RMouseEvent, type PointerEvent as RPointerEvent, type TouchEvent as RTouchEvent } from "react";
import { cancelGestures } from "./gesture";
import { haptic } from "../../core/platform/native";

// Tekan lama yang dibatalkan jika jari bergeser lebih dari 8 px (agar menggulir tidak memicunya).
// `fired()` true jika tekanan terakhir adalah tekan lama, untuk menahan klik biasa sesudahnya.

const MOVE_PX = 8;

export function useLongPress(onLongPress: () => void, ms = 480) {
  const timer = useRef<number | null>(null);
  const fired = useRef(false);
  const start = useRef({ x: 0, y: 0 });
  const cb = useRef(onLongPress);
  useEffect(() => {
    cb.current = onLongPress;
  });

  const cancel = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
  };
  const moved = (x: number, y: number) => Math.hypot(x - start.current.x, y - start.current.y) > MOVE_PX;

  return {
    fired: () => fired.current,
    handlers: {
      onPointerDown: (e: RPointerEvent) => {
        fired.current = false;
        start.current = { x: e.clientX, y: e.clientY };
        cancel();
        timer.current = window.setTimeout(() => {
          timer.current = null;
          fired.current = true;
          cancelGestures();
          haptic.press();
          cb.current();
        }, ms);
      },
      onPointerMove: (e: RPointerEvent) => {
        if (moved(e.clientX, e.clientY)) cancel();
      },
      // Pointer event bisa tidak terkirim saat gesture lain memanggil preventDefault.
      onTouchMove: (e: RTouchEvent) => {
        const t = e.touches[0];
        if (t && moved(t.clientX, t.clientY)) cancel();
      },
      onPointerUp: cancel,
      onPointerLeave: cancel,
      onPointerCancel: cancel,
      onContextMenu: (e: RMouseEvent) => e.preventDefault(),
    },
  };
}
