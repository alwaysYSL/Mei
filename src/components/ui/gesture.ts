import { useEffect, useState } from "react";

// Utilitas gesture sentuh (sidebar dan sheet yang bisa digeser).
// Memakai TouchEvent dengan listener non-passive, karena di WebView Android
// pointer event dibatalkan begitu browser mulai menggulir.

export const AXIS_LOCK_PX = 8;

export interface Track {
  x0: number;
  y0: number;
  x: number;
  y: number;
  t: number;
  /** Kecepatan dalam px/ms, dihaluskan. */
  vx: number;
  vy: number;
  axis: "x" | "y" | null;
}

export function startTrack(t: Touch): Track {
  return { x0: t.clientX, y0: t.clientY, x: t.clientX, y: t.clientY, t: performance.now(), vx: 0, vy: 0, axis: null };
}

export function moveTrack(tr: Track, t: Touch) {
  const now = performance.now();
  const dt = Math.max(1, now - tr.t);
  const vx = (t.clientX - tr.x) / dt;
  const vy = (t.clientY - tr.y) / dt;
  tr.vx = tr.vx * 0.6 + vx * 0.4;
  tr.vy = tr.vy * 0.6 + vy * 0.4;
  tr.x = t.clientX;
  tr.y = t.clientY;
  tr.t = now;
  if (!tr.axis) {
    const dx = Math.abs(tr.x - tr.x0);
    const dy = Math.abs(tr.y - tr.y0);
    if (dx > AXIS_LOCK_PX || dy > AXIS_LOCK_PX) tr.axis = dx > dy * 1.2 ? "x" : "y";
  }
}

/** Event untuk membatalkan gesture tarik yang sedang berjalan (dipakai saat tekan lama terpicu). */
export const CANCEL_GESTURE = "mei:cancel-gesture";
export function cancelGestures() {
  window.dispatchEvent(new Event(CANCEL_GESTURE));
}

/**
 * True jika titik sentuh berada di elemen yang bisa digeser horizontal (code block, tabel, rumus).
 * Wadah gulir utama layar ditandai `data-vscroll` dan dilewati, karena overflow-y:auto membuat
 * overflow-x ikut "auto" dan satu elemen yang meluber akan mematikan gesture di seluruh layar.
 */
export function inHorizontalScroller(el: Element | null, stop: Element | null): boolean {
  for (let n = el; n && n !== stop; n = n.parentElement) {
    if (n instanceof HTMLInputElement || n instanceof HTMLTextAreaElement) return true;
    if (n instanceof HTMLElement && n.dataset.vscroll !== undefined) continue;
    if (n.scrollWidth > n.clientWidth + 1) {
      const o = getComputedStyle(n).overflowX;
      if (o === "auto" || o === "scroll") return true;
    }
  }
  return false;
}

/** Elemen yang bisa digulir vertikal terdekat dari titik sentuh, di dalam `stop`. */
export function verticalScroller(el: Element | null, stop: Element | null): HTMLElement | null {
  for (let n = el; n && n !== stop; n = n.parentElement) {
    if (n instanceof HTMLElement && n.scrollHeight > n.clientHeight + 1) {
      const o = getComputedStyle(n).overflowY;
      if (o === "auto" || o === "scroll") return n;
    }
  }
  return null;
}

export const ENTER = "transform var(--dur-enter) var(--ease-enter), opacity var(--dur-enter) var(--ease-enter)";
export const EXIT = "transform var(--dur-exit) var(--ease-exit), opacity var(--dur-exit) var(--ease-exit)";
export const EXIT_MS = 220;

/**
 * Menahan komponen tetap terpasang selama animasi keluar.
 * Mengembalikan true selama `open` atau selama `exitMs` setelah ditutup.
 */
export function usePresence(open: boolean, exitMs = EXIT_MS): boolean {
  const [mounted, setMounted] = useState(open);
  const [prev, setPrev] = useState(open);
  if (open !== prev) {
    setPrev(open);
    if (open) setMounted(true);
  }
  useEffect(() => {
    if (open || !mounted) return;
    const t = setTimeout(() => setMounted(false), exitMs);
    return () => clearTimeout(t);
  }, [open, mounted, exitMs]);
  return mounted;
}
