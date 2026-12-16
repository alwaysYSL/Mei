import { useLayoutEffect, useRef } from "react";
import { useUi } from "../stores/ui";

// Intro pembuka (docs/DESIGN.md 9). Splash sistem Android hanya berupa warna polos; animasi
// identitas dibuat di sini agar sama di semua versi Android.
//
// Alur "tali": cincin tergambar di tengah layar dan titiknya muncul. Lalu cincin itu lepas menjadi
// tali yang meluncur sepanjang kurva dan melilit titik Mei di layar sambutan (yang selama intro
// tampil tanpa cincin). Begitu tali selesai melilit, overlay dilepas dan tanda di layar sambutan
// dipasang dengan cincinnya pada frame yang sama. Di layar selain sambutan, cincin cukup ditarik
// habis lalu memudar.
//
// Tata letak bisa bergeser setelah posisi target dibaca, misalnya saat Android memasang inset
// status bar/navigation bar ke WebView beberapa saat setelah aplikasi dibuka (ukuran layar web
// berubah, layar sambutan ikut bergeser). Selama tali meluncur, perubahan ukuran diamati
// (ResizeObserver, tanpa membaca posisi di setiap frame) dan seluruh tali digeser mengikuti target
// lewat transform, sehingga tali tetap mendarat tepat di titik Mei.
//
// Performa: seluruh tali adalah satu path SVG. Yang beranimasi hanya stroke-dashoffset tali,
// transform titik, dan opacity latar (Web Animations API, tanpa loop JS per frame). Posisi target
// dibaca sekali setelah tata letak stabil, bukan di setiap frame.

/** Sama dengan ukuran tanda di layar sambutan agar tali tepat menjadi cincinnya. */
const SIZE = 44;
const R = (23 / 52) * SIZE;
const STROKE = (3 / 52) * SIZE;
const DOT = (10 / 52) * SIZE;
const CIRC = 2 * Math.PI * R;

const DRAW_MS = 650;
const POP_DELAY = 300;
const POP_MS = 420;
const HOLD_MS = 120;
const TRAVEL_MS = 780;
const RETRACT_MS = 420;
/** Batas menunggu tata letak stabil (font, inset status bar, data pengaturan). */
const STABLE_CAP_MS = 600;

const EASE_DRAW = "cubic-bezier(0.4, 0, 0.2, 1)";
const EASE_TRAVEL = "cubic-bezier(0.65, 0, 0.35, 1)";
/** Lama geseran tali saat target berpindah. */
const FOLLOW_MS = 180;

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const nextFrame = () => new Promise<number>((r) => requestAnimationFrame(r));
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Lingkaran penuh mulai dari titik paling atas, searah jarum jam. */
const ringFromTop = (x: number, y: number) =>
  `M${x} ${y - R}A${R} ${R} 0 1 1 ${x} ${y + R}A${R} ${R} 0 1 1 ${x} ${y - R}`;

/**
 * Tali utuh: cincin tengah (dari atas, searah jarum jam) → kurva → cincin target (dari bawah,
 * berlawanan jarum jam). Di kedua sambungan arah garisnya sama (ke kanan), jadi tidak ada patahan.
 */
function ropePath(cx: number, cy: number, tx: number, ty: number) {
  const p0y = cy - R;
  const p3y = ty + R;
  const k = Math.max(48, Math.min(96, Math.abs(p0y - p3y) * 0.55));
  const curve = `C${cx + k} ${p0y} ${tx - k} ${p3y} ${tx} ${p3y}`;
  const target = `A${R} ${R} 0 1 0 ${tx} ${ty - R}A${R} ${R} 0 1 0 ${tx} ${p3y}`;
  return ringFromTop(cx, cy) + curve + target;
}

/** Tunggu posisi tanda di layar sambutan berhenti bergeser (dua bacaan berturut-turut sama). */
async function stableTarget(): Promise<DOMRect | null> {
  const start = performance.now();
  await Promise.race([document.fonts?.ready, sleep(STABLE_CAP_MS)]);
  let last: DOMRect | null = null;
  while (performance.now() - start < STABLE_CAP_MS) {
    await nextFrame();
    const el = document.querySelector<HTMLElement>("[data-mei-target] .mei-mark");
    if (!el) {
      last = null;
      continue;
    }
    const r = el.getBoundingClientRect();
    if (last && Math.abs(r.x - last.x) < 0.5 && Math.abs(r.y - last.y) < 0.5 && r.width === last.width) return r;
    last = r;
  }
  return last;
}

export function IntroOverlay() {
  const setIntro = useUi((s) => s.setIntro);
  const root = useRef<HTMLDivElement>(null);
  const bg = useRef<HTMLDivElement>(null);
  const rope = useRef<SVGPathElement>(null);
  const dot = useRef<SVGCircleElement>(null);
  const group = useRef<SVGGElement>(null);

  useLayoutEffect(() => {
    const r = root.current;
    const b = bg.current;
    const p = rope.current;
    const d = dot.current;
    const g = group.current;
    if (reduced() || !r || !b || !p || !d || !g) {
      setIntro("done");
      return;
    }
    let cancelled = false;
    let observer: ResizeObserver | null = null;
    let followRaf = 0;
    const anims: Animation[] = [];
    const play = (el: Element, frames: Keyframe[], opts: KeyframeAnimationOptions) => {
      const a = el.animate(frames, { fill: "both", ...opts });
      anims.push(a);
      return a.finished;
    };

    let box = r.getBoundingClientRect();
    let cx = box.width / 2;
    let cy = box.height / 2;
    p.setAttribute("d", ringFromTop(cx, cy));
    p.style.strokeDasharray = `${CIRC} 100000`;
    d.setAttribute("cx", String(cx));
    d.setAttribute("cy", String(cy));

    const draw = Promise.all([
      play(p, [{ strokeDashoffset: CIRC }, { strokeDashoffset: 0 }], { duration: DRAW_MS, easing: EASE_DRAW }),
      play(d, [{ transform: "scale(0)" }, { transform: "scale(1.12)", offset: 0.7 }, { transform: "scale(1)" }], {
        duration: POP_MS,
        delay: POP_DELAY,
        easing: EASE_DRAW,
      }),
    ]);

    // Sebelum tali meluncur: jika layar berubah ukuran, cincin tengah dipusatkan ulang.
    const recenter = () => {
      box = r.getBoundingClientRect();
      cx = box.width / 2;
      cy = box.height / 2;
      p.setAttribute("d", ringFromTop(cx, cy));
      d.setAttribute("cx", String(cx));
      d.setAttribute("cy", String(cy));
    };
    window.addEventListener("resize", recenter);

    const run = async () => {
      const [, to] = await Promise.all([draw, stableTarget()]);
      await sleep(HOLD_MS);
      if (cancelled) return;
      window.removeEventListener("resize", recenter);

      const shrink = { duration: 260, easing: "cubic-bezier(0.3, 0, 0.8, 0.15)" };
      if (to) {
        const tx = to.left - box.left + to.width / 2;
        const ty = to.top - box.top + to.height / 2;
        p.setAttribute("d", ropePath(cx, cy, tx, ty));
        const curveLen = p.getTotalLength() - 2 * CIRC;

        // Ikuti target jika tata letak bergeser selama tali meluncur.
        const el = document.querySelector<HTMLElement>("[data-mei-target] .mei-mark");
        let movedAt = 0;
        const follow = () => {
          followRaf = 0;
          if (!el?.isConnected) return;
          const now = el.getBoundingClientRect();
          const bx = r.getBoundingClientRect();
          const dx = now.left - bx.left + now.width / 2 - tx;
          const dy = now.top - bx.top + now.height / 2 - ty;
          const next = `translate(${dx}px, ${dy}px)`;
          if (g.style.transform === next || (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && !g.style.transform)) return;
          g.style.transition = `transform ${FOLLOW_MS}ms cubic-bezier(0.2, 0, 0, 1)`;
          g.style.transform = next;
          movedAt = performance.now();
        };
        const schedule = () => {
          followRaf ||= requestAnimationFrame(follow);
        };
        observer = new ResizeObserver(schedule);
        observer.observe(r);
        const main = el?.closest("main");
        if (main) observer.observe(main);
        // Isi kolom sambutan (sapaan yang baru terisi bisa mengubah tingginya dan menggeser target).
        for (const child of Array.from(el?.parentElement?.parentElement?.children ?? [])) observer.observe(child);
        // Satu kali di awal: menangkap geseran yang terjadi antara pengukuran dan sekarang.
        schedule();

        play(d, [{ transform: "scale(1)" }, { transform: "scale(0)" }], shrink);
        play(b, [{ opacity: 1 }, { opacity: 0 }], { duration: TRAVEL_MS * 0.8, easing: EASE_DRAW });
        await play(p, [{ strokeDashoffset: 0 }, { strokeDashoffset: -(CIRC + curveLen) }], {
          duration: TRAVEL_MS,
          easing: EASE_TRAVEL,
        });
        // Pemeriksaan terakhir, lalu tunggu geseran yang masih berjalan agar serah terima pas.
        follow();
        const left = FOLLOW_MS - (performance.now() - movedAt);
        if (movedAt && left > 0) await sleep(left);
      } else {
        play(d, [{ transform: "scale(1)" }, { transform: "scale(0)" }], shrink);
        play(b, [{ opacity: 1 }, { opacity: 0 }], { duration: RETRACT_MS, easing: EASE_DRAW });
        await play(p, [{ strokeDashoffset: 0 }, { strokeDashoffset: -CIRC }], {
          duration: RETRACT_MS,
          easing: EASE_TRAVEL,
        });
      }
      // Overlay dilepas dan tanda di layar sambutan mendapat cincinnya dalam satu render.
      if (!cancelled) setIntro("done");
    };
    run().catch(() => {
      // Animasi dibatalkan (komponen dilepas); tidak ada yang perlu dilakukan.
      if (!cancelled) setIntro("done");
    });

    return () => {
      cancelled = true;
      window.removeEventListener("resize", recenter);
      observer?.disconnect();
      if (followRaf) cancelAnimationFrame(followRaf);
      for (const a of anims) a.cancel();
    };
  }, [setIntro]);

  return (
    <div ref={root} className="pointer-events-none fixed inset-0 z-80 text-fg" aria-hidden="true">
      <div ref={bg} className="absolute inset-0 bg-bg" />
      <svg className="absolute inset-0 h-full w-full overflow-visible">
        <g ref={group}>
        <path
          ref={rope}
          fill="none"
          stroke="currentColor"
          strokeWidth={STROKE}
          strokeLinecap="round"
          strokeDashoffset={CIRC}
        />
        <circle ref={dot} r={DOT} fill="currentColor" style={{ transformBox: "fill-box", transformOrigin: "center", transform: "scale(0)" }} />
        </g>
      </svg>
    </div>
  );
}
