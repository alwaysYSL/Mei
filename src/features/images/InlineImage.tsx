import { useEffect, useState } from "react";
import { useSettings } from "../../core/db/repositories/settings";
import type { ImageResult } from "../../core/db/types";
import { openExternal } from "../../core/platform/native";
import { ImageCard } from "../response/ImageCard";
import { findImages } from "./search";

// Gambar di posisi penanda di dalam jawaban (docs/BLUEPRINT.md 15.C). Selama dicari, tempatnya
// diisi kotak berdenyut agar teks tidak melompat; jika tidak ada hasil, tidak tampil apa pun.
// Semua elemen <span> agar sah di dalam <p>.

type State = { status: "loading" } | { status: "ok"; image: ImageResult } | { status: "none" };

export function InlineImage({ query, caption }: { query: string; caption: string }) {
  const settings = useSettings();
  const enabled = settings?.inlineImages !== false;
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    findImages(query)
      .then((r) => alive && setState(r[0] ? { status: "ok", image: r[0] } : { status: "none" }))
      .catch(() => alive && setState({ status: "none" }));
    return () => {
      alive = false;
    };
  }, [query, enabled]);

  if (!enabled || state.status === "none") return null;
  if (state.status === "loading") {
    return (
      <span className="my-2.5 block" aria-label={`Mencari gambar: ${caption || query}`}>
        <span className="block aspect-[4/3] w-full animate-pulse rounded-sm bg-surface-2" />
      </span>
    );
  }
  const img = state.image;
  const credit = ["Wikimedia Commons", img.license, img.author].filter(Boolean).join(" · ");
  return (
    <ImageCard
      src={img.thumbnailUrl}
      fullSrc={img.thumbnailUrl}
      alt={caption || img.title}
      ratio={img.width && img.height ? img.width / img.height : undefined}
      credit={
        <span
          role="link"
          tabIndex={0}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            void openExternal(img.sourceUrl);
          }}
          className="underline decoration-[var(--line)] underline-offset-2"
        >
          {credit}
        </span>
      }
    />
  );
}
