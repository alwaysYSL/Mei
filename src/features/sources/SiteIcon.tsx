import { useEffect, useState } from "react";
import { domainOf } from "../tools/domain";
import { faviconFor, knownFavicon } from "../tools/favicons";

// Ikon situs bulat (v1.7, mockup alur nomor 5, 11, 12). Ikon asli diunduh dari situsnya; selama
// belum ada atau gagal, tampil dua huruf domain dengan warna tetap per domain.

function hue(domain: string): number {
  let h = 0;
  for (const c of domain) h = (h * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(h) % 360;
}

export function SiteIcon({ url, size = 22, ring = false, className = "" }: { url: string; size?: number; ring?: boolean; className?: string }) {
  const [src, setSrc] = useState<string | null | undefined>(() => knownFavicon(url));
  useEffect(() => {
    let alive = true;
    void faviconFor(url).then((d) => alive && setSrc(d));
    return () => {
      alive = false;
    };
  }, [url]);
  const domain = domainOf(url);
  const style = { width: size, height: size };
  const ringCls = ring ? "ring-2 ring-bg" : "";
  if (src) {
    return (
      <span className={`inline-grid shrink-0 place-items-center overflow-hidden rounded-full bg-white ${ringCls} ${className}`} style={style}>
        <img src={src} alt="" className="size-[78%] object-contain" onError={() => setSrc(null)} />
      </span>
    );
  }
  return (
    <span
      className={`inline-grid shrink-0 place-items-center rounded-full font-extrabold text-white uppercase ${ringCls} ${className}`}
      style={{ ...style, background: `hsl(${hue(domain)} 42% 40%)`, fontSize: Math.round(size * 0.4) }}
      aria-hidden
    >
      {(domain.split(".")[0] ?? "").slice(0, 2)}
    </span>
  );
}

/** Beberapa ikon situs yang saling menumpuk. */
export function SiteIcons({ urls, size = 22, max = 3 }: { urls: string[]; size?: number; max?: number }) {
  const list = [...new Set(urls.map(domainOf))].slice(0, max).map((d) => urls.find((u) => domainOf(u) === d)!);
  return (
    <span className="inline-flex items-center">
      {list.map((u, i) => (
        <SiteIcon key={u} url={u} size={size} ring className={i ? (size > 18 ? "-ml-[7px]" : "-ml-[5px]") : ""} />
      ))}
    </span>
  );
}
