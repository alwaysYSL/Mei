import type { CSSProperties } from "react";
import "./mei-mark.css";

// Tanda Mei sebagai identitas yang hidup (docs/DESIGN.md 9).
// Bentuk tetap sama di semua fase: cincin bergaris tebal dan titik penuh di tengah.
// Gerakannya berbeda per fase. Semua animasi mati jika Android meminta gerakan dikurangi.

export type MeiState =
  /** Diam total. Untuk tempat yang berulang (pesan lama, sidebar). */
  | "static"
  /** Menunggu: titik tengah bernapas pelan. */
  | "idle"
  /** Pengguna sedang mengetik: cincin menebal, gelombang memancar keluar seperti sonar. */
  | "listening"
  /** Model berpikir: cincin berubah menjadi spektrum warna yang berputar. */
  | "thinking"
  /** Teks mengalir: titik berdenyut, cincin berpendar. */
  | "streaming"
  /** Menunggu kuota: titik kecil berekor mengorbit cincin. */
  | "waiting"
  /** Gagal: goyang sekali, cincin sempat merah. */
  | "error"
  /** Aplikasi dibuka: cincin tergambar dengan kilau spektrum, lalu titik muncul. */
  | "intro";

export function MeiMark({ size = 44, state = "static", className = "" }: { size?: number; state?: MeiState; className?: string }) {
  // Garis sedikit lebih tebal di ukuran kecil agar tetap terbaca.
  const stroke = size <= 20 ? 4 : 3;
  // Lapisan spektrum berupa cincin CSS (conic-gradient) yang dipotong tepat di posisi garis SVG.
  // Satuan dalam persen dari jari-jari kotak (26 unit viewBox).
  const inner = ((23 - stroke / 2) / 26) * 100;
  const outer = ((23 + stroke / 2) / 26) * 100;
  const style = {
    width: size,
    height: size,
    "--mm-stroke": String(stroke),
    "--mm-inner": `${inner}%`,
    "--mm-outer": `${outer}%`,
  } as CSSProperties;

  return (
    <span className={`mei-mark ${className}`} data-state={state} style={style} aria-hidden="true">
      <svg width={size} height={size} viewBox="0 0 52 52">
        <circle className="mm-wave" cx="26" cy="26" r="23" />
        <circle className="mm-ring" cx="26" cy="26" r="23" />
        <circle className="mm-arc" cx="26" cy="26" r="23" pathLength="100" />
        <g className="mm-orbit">
          <circle cx="26" cy="3" r="3" />
        </g>
        <circle className="mm-core" cx="26" cy="26" r="10" />
      </svg>
      <span className="mm-spectrum" />
    </span>
  );
}
