import "./mei-mark.css";

// Tanda Mei sebagai identitas yang hidup (docs/DESIGN.md 5 dan 9).
// Bentuk tetap sama di semua fase: cincin bergaris tebal dan titik penuh di tengah.
// Gerakannya berbeda per fase. Semua animasi mati jika Android meminta gerakan dikurangi.

export type MeiState =
  /** Diam total. Untuk tempat yang berulang (setiap pesan, sidebar). */
  | "static"
  /** Menunggu: titik tengah "bernapas" pelan. */
  | "idle"
  /** Pengguna sedang mengetik: cincin menebal, titik membesar sedikit. */
  | "listening"
  /** Model berpikir sebelum menjawab: potongan cincin berputar. */
  | "thinking"
  /** Teks sedang mengalir: titik berdenyut. */
  | "streaming"
  /** Menunggu kuota: satu titik kecil mengorbit cincin. */
  | "waiting"
  /** Gagal: goyang singkat sekali, cincin sempat berwarna merah. */
  | "error"
  /** Aplikasi dibuka: cincin tergambar melingkar, lalu titik muncul. */
  | "intro";

export function MeiMark({ size = 44, state = "static", className = "" }: { size?: number; state?: MeiState; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 52 52"
      className={`mei-mark ${className}`}
      data-state={state}
      aria-hidden="true"
      // Garis sedikit lebih tebal di ukuran kecil agar tetap terbaca.
      style={{ ["--mm-stroke" as string]: size <= 20 ? "4" : "3" }}
    >
      <circle className="mm-ring" cx="26" cy="26" r="23" />
      <circle className="mm-arc" cx="26" cy="26" r="23" pathLength="100" />
      <g className="mm-orbit">
        <circle cx="26" cy="3" r="3" />
      </g>
      <circle className="mm-core" cx="26" cy="26" r="10" />
    </svg>
  );
}
