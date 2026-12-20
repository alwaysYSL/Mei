import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { haptic } from "../../core/platform/native";
import { ENTER, EXIT, moveTrack, startTrack, usePresence, verticalScroller, type Track } from "./gesture";
import { useBackToClose } from "./useBackToClose";

// Overlay: bottom sheet dan dialog, dengan animasi masuk/keluar ala Android.
// Lapisan: sidebar (z-0, di belakang) < layar aplikasi (z-10) < peredup sidebar (z-20)
// < sheet & dialog (z-50) < toast (z-60) < gambar penuh (z-70) < intro (z-80).
// Sheet bisa ditarik ke bawah untuk ditutup (dari handle, judul, atau isi yang sudah di paling atas).

const DISMISS_RATIO = 0.25;
const DISMISS_VELOCITY = 0.5; // px/ms

export function Sheet({
  open,
  onClose,
  title,
  children,
  tall = false,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  tall?: boolean;
}) {
  useBackToClose(open, onClose);
  const mounted = usePresence(open);
  const panel = useRef<HTMLDivElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  // Animasi masuk dan keluar.
  useLayoutEffect(() => {
    const p = panel.current;
    const s = scrim.current;
    if (!mounted || !p || !s) return;
    if (open) {
      p.style.transition = "none";
      p.style.transform = "translateY(100%)";
      s.style.transition = "none";
      s.style.opacity = "0";
      void p.getBoundingClientRect();
      p.style.transition = ENTER;
      s.style.transition = ENTER;
      p.style.transform = "translateY(0)";
      s.style.opacity = "1";
    } else {
      p.style.transition = EXIT;
      s.style.transition = EXIT;
      p.style.transform = "translateY(100%)";
      s.style.opacity = "0";
    }
  }, [open, mounted]);

  // Tarik ke bawah untuk menutup.
  useEffect(() => {
    const p = panel.current;
    const s = scrim.current;
    if (!mounted || !open || !p || !s) return;
    let tr: Track | null = null;
    let dragging = false;
    let scroller: HTMLElement | null = null;

    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      tr = startTrack(e.touches[0]);
      dragging = false;
      scroller = verticalScroller(e.target as Element, p);
    };
    const onMove = (e: TouchEvent) => {
      if (!tr) return;
      moveTrack(tr, e.touches[0]);
      const dy = tr.y - tr.y0;
      if (!dragging) {
        if (tr.axis !== "y") return;
        // Mulai menarik sheet hanya jika arah ke bawah dan isi sudah di paling atas.
        if (dy <= 0 || (scroller && scroller.scrollTop > 0)) {
          tr = null;
          return;
        }
        dragging = true;
        p.style.transition = "none";
        s.style.transition = "none";
      }
      e.preventDefault();
      const off = Math.max(0, dy);
      p.style.transform = `translateY(${off}px)`;
      s.style.opacity = String(Math.max(0, 1 - off / p.offsetHeight));
    };
    const onEnd = () => {
      if (!tr) return;
      const dy = tr.y - tr.y0;
      const vy = tr.vy;
      tr = null;
      if (!dragging) return;
      dragging = false;
      if (dy > p.offsetHeight * DISMISS_RATIO || vy > DISMISS_VELOCITY) {
        haptic.tap();
        closeRef.current();
      } else {
        p.style.transition = ENTER;
        s.style.transition = ENTER;
        p.style.transform = "translateY(0)";
        s.style.opacity = "1";
      }
    };
    p.addEventListener("touchstart", onStart, { passive: true });
    p.addEventListener("touchmove", onMove, { passive: false });
    p.addEventListener("touchend", onEnd);
    p.addEventListener("touchcancel", onEnd);
    return () => {
      p.removeEventListener("touchstart", onStart);
      p.removeEventListener("touchmove", onMove);
      p.removeEventListener("touchend", onEnd);
      p.removeEventListener("touchcancel", onEnd);
    };
  }, [mounted, open]);

  if (!mounted) return null;
  return (
    <>
      <div ref={scrim} className="absolute inset-0 z-50 bg-scrim" onClick={onClose} aria-hidden="true" style={{ opacity: 0 }} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{ transform: "translateY(100%)" }}
        className={`pb-safe absolute inset-x-0 bottom-0 z-50 flex flex-col rounded-t-[28px] bg-sheet pt-2.5 shadow-[0_-8px_30px_rgb(0_0_0/0.18)] will-change-transform ${tall ? "h-[76%]" : "max-h-[85%]"}`}
      >
        <div className="mb-1.5 flex justify-center pt-2.5 pb-2">
          <div className="h-1 w-10 rounded-full bg-fg/25" />
        </div>
        {title && <h2 className="mb-3.5 truncate px-5 text-[18px] font-semibold">{title}</h2>}
        {/* Isi sheet: jarak tepi 20 px untuk semua sheet (v1.9). Baris penuh lebar memakai SheetRow. */}
        <div className="flex min-h-0 flex-1 flex-col px-5 pb-4">{children}</div>
      </div>
    </>
  );
}

/** Baris aksi di sheet: penuh lebar (melewati jarak tepi 20 px), ikon + judul + keterangan. */
export function SheetRow({ icon, label, sub, onClick, danger = false, disabled = false }: { icon?: ReactNode; label: ReactNode; sub?: ReactNode; onClick: () => void; danger?: boolean; disabled?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`ripple -mx-5 flex min-h-14 items-center gap-4 px-5 py-2.5 text-left text-[15.5px] disabled:opacity-40 ${danger ? "text-danger" : ""}`}
    >
      {icon && <span className={`shrink-0 ${danger ? "text-danger" : "text-muted"}`}>{icon}</span>}
      <span className="min-w-0 flex-1">
        {label}
        {sub && <span className="mt-0.5 block text-[12.5px] leading-snug text-muted">{sub}</span>}
      </span>
    </button>
  );
}

/** Dialog kecil di tengah layar untuk input satu baris atau konfirmasi. */
export function Dialog({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useBackToClose(open, onClose);
  const mounted = usePresence(open, 160);
  if (!mounted) return null;
  return (
    <>
      <div
        className={`absolute inset-0 z-50 bg-scrim transition-opacity duration-150 ${open ? "anim-fade opacity-100" : "opacity-0"}`}
        onClick={onClose}
        aria-hidden="true"
      />
      {/* Tepat di tengah area yang terlihat (v1.9). Saat keyboard muncul, area itu mengecil, jadi
          dialog tetap di tengah di atas keyboard. */}
      <div className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center px-7 pb-[env(keyboard-inset-height,0px)]">
        <div
          role="dialog"
          aria-modal="true"
          aria-label={title}
          className={`pointer-events-auto w-full max-w-[380px] rounded-[28px] bg-sheet px-[22px] pt-6 pb-[18px] shadow-xl transition-[opacity,transform] duration-150 ${open ? "anim-pop" : "scale-95 opacity-0"}`}
        >
          <h2 className="mb-2 text-[19px] font-semibold">{title}</h2>
          {children}
        </div>
      </div>
    </>
  );
}
