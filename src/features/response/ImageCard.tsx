import { ImageOff, X } from "lucide-react";
import { useState } from "react";
import { createPortal } from "react-dom";
import { useBackToClose } from "../../components/ui/useBackToClose";
import { openExternal } from "../../core/platform/native";

// Kartu gambar dari Markdown (docs/BLUEPRINT.md 4.C): domain sumber, lazy loading,
// tanpa referrer, fallback jika gagal, ketuk untuk melihat ukuran penuh.

export function ImageCard({ src, alt }: { src: string; alt: string }) {
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [full, setFull] = useState(false);
  useBackToClose(full, () => setFull(false));
  let domain = "";
  try {
    domain = new URL(src).hostname.replace(/^www\./, "");
  } catch {
    // urlTransform sudah memastikan https.
  }

  if (state === "error") {
    return (
      <button type="button" onClick={() => void openExternal(src)} className="my-2 flex w-full items-center gap-3 rounded-sm border border-line bg-surface px-3 py-3 text-left">
        <ImageOff size={20} className="shrink-0 text-[var(--muted-fg)]" />
        <span className="min-w-0 flex-1 text-[13px] leading-snug">
          <span className="block">Gambar gagal dimuat</span>
          <span className="block truncate text-[var(--muted-fg)]">{domain || src}</span>
        </span>
      </button>
    );
  }

  return (
    <>
      <figure className="my-2.5">
        <button type="button" onClick={() => state === "ok" && setFull(true)} className="block w-full overflow-hidden rounded-sm border border-line bg-surface">
          <img
            src={src}
            alt={alt}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onLoad={() => setState("ok")}
            onError={() => setState("error")}
            className={`max-h-[420px] w-full object-contain transition-opacity duration-300 ${state === "ok" ? "opacity-100" : "min-h-32 opacity-0"}`}
          />
        </button>
        {(alt || domain) && (
          <figcaption className="mt-1 truncate text-[12px] text-[var(--muted-fg)]">
            {alt}
            {alt && domain ? " · " : ""}
            {domain}
          </figcaption>
        )}
      </figure>
      {full &&
        createPortal(
          <div className="anim-fade pt-safe pb-safe fixed inset-0 z-[60] flex flex-col bg-black/95" onClick={() => setFull(false)}>
            <div className="flex h-14 items-center justify-between px-3 text-white">
              <span className="truncate px-2 text-[13px] opacity-80">{domain}</span>
              <button type="button" aria-label="Tutup" className="grid size-10 place-items-center rounded-xl">
                <X size={22} />
              </button>
            </div>
            <img src={src} alt={alt} referrerPolicy="no-referrer" className="min-h-0 flex-1 object-contain" />
          </div>,
          document.body,
        )}
    </>
  );
}
