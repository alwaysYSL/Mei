import { useEffect, useRef, useState } from "react";
import { MeiMark, type MeiState } from "../components/ui/MeiMark";
import { useUi } from "../stores/ui";

// Intro pembuka (docs/DESIGN.md 9). Splash sistem Android hanya berupa warna polos; animasi
// identitas dibuat di sini agar sama di semua versi Android (splash bawaan baru bisa beranimasi
// di Android 12+).
//
// Alur: cincin tergambar di tengah layar → titik muncul → tanda Mei meluncur dan mengecil ke
// posisinya di layar sambutan, sementara latar memudar. Di layar lain, intro cukup memudar.
//
// Pendaratan digerakkan per frame dan membaca posisi target di setiap frame, karena tata letak
// bisa masih bergeser saat aplikasi baru dibuka (inset status bar, font, data pengaturan).
// Selama meluncur tanda dalam keadaan diam (titik skala 1), sama dengan awal fase idle di
// layar sambutan, sehingga serah terimanya tidak terlihat.

const SIZE = 72;
const DRAW_MS = 1000;
const LAND_MS = 620;

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** Kurva "emphasized decelerate" Material, didekati dengan ease-out quint. */
const ease = (t: number) => 1 - Math.pow(1 - t, 5);

export function IntroOverlay() {
  const setIntro = useUi((s) => s.setIntro);
  const root = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<MeiState>("intro");

  useEffect(() => {
    if (reduced()) {
      setIntro("done");
      return;
    }
    let raf = 0;
    const timer = setTimeout(() => {
      setState("static");
      const r = root.current;
      const m = mark.current;
      if (!r || !m) return setIntro("done");
      const start = performance.now();
      const from = m.getBoundingClientRect();
      const fromX = from.left + from.width / 2;
      const fromY = from.top + from.height / 2;

      const frame = (now: number) => {
        const t = Math.min(1, (now - start) / LAND_MS);
        const k = ease(t);
        const target = document.querySelector<HTMLElement>("[data-mei-target]");
        if (target) {
          const to = target.getBoundingClientRect();
          const dx = (to.left + to.width / 2 - fromX) * k;
          const dy = (to.top + to.height / 2 - fromY) * k;
          const scale = 1 + (to.width / from.width - 1) * k;
          m.style.transform = `translate(${dx}px, ${dy}px) scale(${scale})`;
        } else {
          m.style.opacity = String(1 - k);
          m.style.transform = `scale(${1 - 0.15 * k})`;
        }
        r.style.backgroundColor = `color-mix(in srgb, var(--bg) ${Math.round((1 - k) * 100)}%, transparent)`;
        if (t < 1) raf = requestAnimationFrame(frame);
        else setIntro("done");
      };
      raf = requestAnimationFrame(frame);
    }, DRAW_MS);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(raf);
    };
  }, [setIntro]);

  return (
    <div ref={root} className="pointer-events-none fixed inset-0 z-80 grid place-items-center bg-bg" aria-hidden="true">
      <div ref={mark} className="will-change-transform" style={{ width: SIZE, height: SIZE }}>
        <MeiMark size={SIZE} state={state} />
      </div>
    </div>
  );
}
