import type { CSSProperties } from "react";
import "./mei-mark.css";

// Tanda Mei sebagai identitas yang hidup (docs/DESIGN.md 9).
// Bentuk tetap sama di semua fase: cincin bergaris tebal dan titik penuh di tengah.
// Gerakannya berbeda per fase. Semua animasi mati jika Android meminta gerakan dikurangi.
//
// Aturan performa: hanya transform, opacity, dan garis SVG kecil yang beranimasi. Tidak ada
// filter (blur, drop-shadow, hue-rotate) karena itu digambar ulang setiap frame di ponsel.

export type MeiState =
  /** Diam total. Untuk tempat yang berulang (pesan lama, sidebar). */
  | "static"
  /** Menunggu: titik tengah bernapas pelan. */
  | "idle"
  /** Pengguna sedang mengetik: cincin menebal, gelombang memancar keluar seperti sonar. */
  | "listening"
  /** Model berpikir: cincin menjadi lingkaran cair yang berputar pelan, titik berdenyut pelan. */
  | "thinking"
  /** Teks mengalir: titik berdenyut, cincin berdenyut redup-terang. */
  | "streaming"
  /** Menunggu kuota: titik kecil berekor mengorbit cincin. */
  | "waiting"
  /** Gagal: goyang sekali, cincin sempat merah. */
  | "error"
  /** Selama intro pembuka: hanya titik, cincinnya datang dari animasi tali (IntroOverlay). */
  | "intro";

// Dua bentuk lingkaran cair (jari-jari 23 ± ~2, tiga lekukan) dengan susunan perintah yang sama
// agar bisa berubah bentuk mulus. Dibuat dari 16 titik dengan kurva Catmull-Rom.
// Bentuk kedua ada di keyframes mm-liquid (mei-mark.css); keduanya harus tetap sama susunannya.
const LIQUID_A =
  "M49.50 26.00C50.00 28.98 50.11 32.68 49.07 35.56C48.03 38.43 45.67 41.40 43.24 43.24C40.82 45.08 37.41 45.98 34.53 46.60C31.66 47.23 28.82 47.07 26.00 47.00C23.18 46.92 20.44 46.88 17.64 46.18C14.84 45.48 11.60 44.58 9.22 42.78C6.83 40.98 4.47 38.18 3.35 35.38C2.23 32.58 2.14 28.98 2.50 26.00C2.85 23.02 4.20 20.13 5.49 17.50C6.78 14.88 8.33 12.45 10.26 10.26C12.18 8.06 14.40 5.71 17.03 4.34C19.65 2.96 23.04 1.93 26.00 2.00C28.96 2.08 32.25 3.31 34.80 4.76C37.34 6.21 39.40 8.56 41.28 10.72C43.17 12.87 44.72 15.13 46.09 17.68C47.46 20.23 49.01 23.02 49.50 26.00Z";

export function MeiMark({ size = 44, state = "static", className = "" }: { size?: number; state?: MeiState; className?: string }) {
  // Garis sedikit lebih tebal di ukuran kecil agar tetap terbaca.
  const stroke = size <= 20 ? 4 : 3;
  const style = { width: size, height: size, "--mm-stroke": String(stroke) } as CSSProperties;

  return (
    <span className={`mei-mark ${className}`} data-state={state} style={style} aria-hidden="true">
      <svg width={size} height={size} viewBox="0 0 52 52">
        <circle className="mm-wave" cx="26" cy="26" r="23" />
        <circle className="mm-ring" cx="26" cy="26" r="23" />
        {/* Lingkaran cair hanya digambar saat berpikir, agar fase lain tidak membayar biayanya. */}
        {state === "thinking" && <path className="mm-liquid" d={LIQUID_A} />}
        <circle className="mm-arc" cx="26" cy="26" r="23" pathLength="100" />
        <g className="mm-orbit">
          <circle cx="26" cy="3" r="3" />
        </g>
        <circle className="mm-core" cx="26" cy="26" r="10" />
      </svg>
    </span>
  );
}
