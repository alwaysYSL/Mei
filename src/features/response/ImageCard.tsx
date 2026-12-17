import { ImageIcon, ImageOff, X } from "lucide-react";
import { useState, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useBackToClose } from "../../components/ui/useBackToClose";
import { openExternal } from "../../core/platform/native";
import { isTrustedImage } from "./trusted-images";

// Kartu gambar dari Markdown (docs/BLUEPRINT.md 4.C): domain sumber, lazy loading,
// tanpa referrer, fallback jika gagal, ketuk untuk melihat ukuran penuh.
//
// Gambar hanya dimuat otomatis dari domain tepercaya. Dari domain lain, pengguna mengetuk dulu:
// URL gambar yang ditulis model bisa membawa isi chat ke server lain begitu gambar dimuat
// (pola kebocoran data lewat prompt injection).
//
// Semua elemen memakai <span> agar sah di dalam <p> dan <a>.

export function ImageCard({
  src,
  alt,
  fullSrc,
  credit,
  ratio,
}: {
  src: string;
  alt: string;
  /** Versi besar untuk tampilan penuh (default: `src`). */
  fullSrc?: string;
  /** Baris sumber dan lisensi di bawah keterangan (gambar di dalam jawaban, docs/BLUEPRINT.md 15.C). */
  credit?: ReactNode;
  /** Rasio lebar/tinggi yang sudah diketahui, agar tempatnya disiapkan sebelum gambar dimuat. */
  ratio?: number;
}) {
  const [allowed, setAllowed] = useState(() => isTrustedImage(src));
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [full, setFull] = useState(false);
  useBackToClose(full, () => setFull(false));
  let domain = "";
  try {
    domain = new URL(src).hostname.replace(/^www\./, "");
  } catch {
    // urlTransform sudah memastikan https.
  }

  // Gambar di dalam link: ketukan hanya untuk gambar, link tidak ikut terbuka.
  const stop = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  if (!allowed) {
    return (
      <span className="my-2 block">
        <button
          type="button"
          onClick={(e) => {
            stop(e);
            setAllowed(true);
          }}
          className="ripple flex w-full items-center gap-3 rounded-sm border border-line bg-surface px-3 py-3 text-left"
        >
          <ImageIcon size={20} className="shrink-0 text-[var(--muted-fg)]" />
          <span className="min-w-0 flex-1 text-[13px] leading-snug">
            <span className="block">{alt || "Gambar"}</span>
            <span className="block truncate text-[var(--muted-fg)]">Ketuk untuk memuat dari {domain || "sumber luar"}</span>
          </span>
        </button>
      </span>
    );
  }

  if (state === "error") {
    return (
      <span className="my-2 block">
        <button
          type="button"
          onClick={(e) => {
            stop(e);
            void openExternal(src);
          }}
          className="flex w-full items-center gap-3 rounded-sm border border-line bg-surface px-3 py-3 text-left"
        >
          <ImageOff size={20} className="shrink-0 text-[var(--muted-fg)]" />
          <span className="min-w-0 flex-1 text-[13px] leading-snug">
            <span className="block">Gambar gagal dimuat</span>
            <span className="block truncate text-[var(--muted-fg)]">{domain || src}</span>
          </span>
        </button>
      </span>
    );
  }

  return (
    <>
      <span className="my-2.5 block">
        <button
          type="button"
          onClick={(e) => {
            stop(e);
            if (state === "ok") setFull(true);
          }}
          className="block w-full overflow-hidden rounded-sm border border-line bg-surface"
        >
          <img
            src={src}
            alt={alt}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onLoad={() => setState("ok")}
            onError={() => setState("error")}
            style={ratio ? { aspectRatio: String(ratio) } : undefined}
            className={`max-h-[420px] w-full object-contain transition-opacity duration-300 ${state === "ok" ? "opacity-100" : `${ratio ? "" : "min-h-32"} opacity-0`}`}
          />
        </button>
        {credit ? (
          <>
            {alt && <span className="mt-1 block text-[12.5px] leading-snug">{alt}</span>}
            <span className="mt-0.5 block truncate text-[11.5px] text-[var(--muted-fg)]">{credit}</span>
          </>
        ) : (
          (alt || domain) && (
            <span className="mt-1 block truncate text-[12px] text-[var(--muted-fg)]">
              {alt}
              {alt && domain ? " · " : ""}
              {domain}
            </span>
          )
        )}
      </span>
      {full &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={alt || "Gambar"}
            className="anim-fade pt-safe pb-safe fixed inset-0 z-70 flex flex-col bg-black/95"
            onClick={() => setFull(false)}
          >
            <div className="flex h-14 items-center justify-between px-3 text-white">
              <span className="truncate px-2 text-[13px] opacity-80">{domain}</span>
              <button type="button" aria-label="Tutup" className="grid size-10 place-items-center rounded-xl">
                <X size={22} />
              </button>
            </div>
            <img src={fullSrc ?? src} alt={alt} referrerPolicy="no-referrer" className="min-h-0 flex-1 object-contain" />
          </div>,
          document.body,
        )}
    </>
  );
}
