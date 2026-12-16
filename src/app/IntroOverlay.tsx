import { useEffect, useRef, useState } from "react";
import { MeiMark, type MeiState } from "../components/ui/MeiMark";
import { useUi } from "../stores/ui";

// Intro pembuka (docs/DESIGN.md 9). Splash sistem Android hanya berupa warna polos; animasi
// identitas dibuat di sini agar sama di semua versi Android (splash bawaan baru bisa beranimasi
// di Android 12+).
//
// Alur: cincin tergambar di tengah layar → titik muncul → tanda Mei meluncur dan mengecil ke
// posisinya di layar sambutan, sementara latar memudar. Di layar lain, intro cukup memudar.

const SIZE = 72;
const DRAW_MS = 950;
const LAND_MS = 560;

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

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
    const timers: ReturnType<typeof setTimeout>[] = [];
    timers.push(
      setTimeout(() => {
        setState("idle");
        const r = root.current;
        const m = mark.current;
        const target = document.querySelector<HTMLElement>("[data-mei-target]");
        if (!r || !m) return setIntro("done");
        const ease = "var(--ease-enter)";
        r.style.transition = `background-color ${LAND_MS}ms ${ease}, opacity ${LAND_MS}ms ${ease}`;
        r.style.backgroundColor = "transparent";
        if (target) {
          const from = m.getBoundingClientRect();
          const to = target.getBoundingClientRect();
          const scale = to.width / from.width;
          const dx = to.left + to.width / 2 - (from.left + from.width / 2);
          const dy = to.top + to.height / 2 - (from.top + from.height / 2);
          m.style.transition = `transform ${LAND_MS}ms ${ease}`;
          m.style.transform = `translate(${dx}px, ${dy}px) scale(${scale})`;
        } else {
          m.style.transition = `opacity ${LAND_MS}ms ${ease}, transform ${LAND_MS}ms ${ease}`;
          m.style.opacity = "0";
          m.style.transform = "scale(0.85)";
        }
        timers.push(setTimeout(() => setIntro("done"), LAND_MS));
      }, DRAW_MS),
    );
    return () => timers.forEach(clearTimeout);
  }, [setIntro]);

  return (
    <div ref={root} className="pointer-events-none fixed inset-0 z-80 grid place-items-center bg-bg" aria-hidden="true">
      <div ref={mark} className="will-change-transform" style={{ width: SIZE, height: SIZE }}>
        <MeiMark size={SIZE} state={state} />
      </div>
    </div>
  );
}
