import { ChevronDown, ChevronUp } from "lucide-react";
import { useContext, type ReactNode } from "react";
import type { CustomRendererProps } from "streamdown/core";
import type { Source } from "../../core/db/types";
import { openExternal } from "../../core/platform/native";
import { SiteIcons } from "../sources/SiteIcon";
import { CardSourcesContext } from "./card-sources";
import { parseCard, type CardPart, type CardSpec } from "./cards";

// Kartu visual (v1.7, docs/BLUEPRINT.md 15.R; mockup alur nomor 2, 10, 11, 13). Digambar dengan CSS
// dan SVG kecil, tanpa library grafik. Blok ```kartu dari Mei digambar setelah bloknya lengkap;
// selama mengalir tampil kerangka. Jika formatnya tidak bisa dibaca, isinya tampil sebagai teks.

function Line({ points }: { points: { label: string; value: number }[] }) {
  const W = 300;
  const H = 70;
  const vals = points.map((p) => p.value);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const xy = points.map((p, i) => [(i / (points.length - 1)) * W, 6 + (1 - (p.value - min) / span) * (H - 12)] as const);
  const last = xy[xy.length - 1];
  // Maksimal 5 label sumbu, tersebar rata.
  const marks = points.length <= 5 ? points.map((_, i) => i) : [0, 1, 2, 3, 4].map((k) => Math.round((k * (points.length - 1)) / 4));
  return (
    <div className="mt-1">
      <div className="relative h-[70px]">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block h-full w-full overflow-visible" aria-hidden>
          <line x1="0" y1={H - 0.5} x2={W} y2={H - 0.5} stroke="var(--line)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          <polyline fill="none" stroke="var(--ac-chart)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" points={xy.map(([x, y]) => `${x},${y}`).join(" ")} />
        </svg>
        <span className="absolute size-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-ac-chart" style={{ left: `${(last[0] / W) * 100}%`, top: last[1] }} aria-hidden />
      </div>
      <div className="mt-1 flex justify-between text-[10.5px] text-muted">
        {marks.map((i) => (
          <span key={i}>{points[i].label}</span>
        ))}
      </div>
    </div>
  );
}

function Part({ p }: { p: CardPart }) {
  switch (p.t) {
    case "angka":
      return (
        <div className="mt-0.5">
          <div className="text-[24px] leading-tight font-bold tracking-[-0.01em]">{p.value}</div>
          {p.note && (
            <div className={`mt-0.5 flex items-center gap-1 text-[12.5px] ${p.trend === "up" ? "text-ok" : p.trend === "down" ? "text-danger" : "text-muted"}`}>
              {p.trend === "up" && <ChevronUp size={14} />}
              {p.trend === "down" && <ChevronDown size={14} />}
              {p.note}
            </div>
          )}
        </div>
      );
    case "garis":
      return <Line points={p.points} />;
    case "bagian":
      return <div className="mt-3 border-t border-line pt-3 text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">{p.title}</div>;
    case "batang": {
      const max = Math.max(...p.rows.map((r) => Math.abs(r.value))) || 1;
      return (
        <div className="mt-1.5">
          {p.rows.map((r) => (
            <div key={r.label} className="grid grid-cols-[minmax(52px,30%)_1fr_auto] items-center gap-2.5 py-[3px] text-[12.5px]">
              <span className="truncate">{r.label}</span>
              <span className="h-1.5 overflow-hidden rounded-[3px] bg-surface-2">
                <i className="block h-full rounded-[3px] bg-ac-chart" style={{ width: `${Math.max(2, (Math.abs(r.value) / max) * 100)}%` }} />
              </span>
              <span className="text-right text-muted tabular-nums">{r.display}</span>
            </div>
          ))}
        </div>
      );
    }
    case "perbandingan":
      return (
        <div className="-mx-1 mt-1.5 overflow-x-auto px-1">
          <table className="w-full border-collapse text-[12.5px]">
            <thead>
              <tr>
                <th className="w-[22%] pb-2" />
                {p.cols.map((c, i) => (
                  <th key={c} className="px-1.5 pb-2 text-left align-bottom font-semibold">
                    {c}
                    {p.pick === i && <span className="mt-1 block w-fit rounded-[6px] bg-ac-chart px-1.5 py-px text-[9.5px] tracking-[0.06em] text-on-ac-chart uppercase">Pilihan</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {p.rows.map((r) => (
                <tr key={r.label} className="border-t border-line">
                  <td className="py-[7px] pr-1.5 text-muted">{r.label}</td>
                  {p.cols.map((c, i) => (
                    <td key={c} className={`px-1.5 py-[7px] ${r.best === i ? "font-semibold text-ok" : ""}`}>
                      {r.cells[i] ?? ""}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "waktu":
      return (
        <div className="mt-2">
          {p.items.map((e, i) => (
            <div key={`${e.date}-${i}`} className="grid grid-cols-[auto_14px_1fr] gap-2 text-[12.5px]">
              <span className="min-w-[48px] pt-px text-right text-muted">{e.date}</span>
              <span className="relative">
                <span className="absolute top-[6px] left-[3px] size-2 rounded-full bg-ac-chart" />
                {i < p.items.length - 1 && <span className="absolute top-4 -bottom-1.5 left-[6.5px] w-px bg-line" />}
              </span>
              <span className="pb-2.5 leading-[1.45]">{e.text}</span>
            </div>
          ))}
        </div>
      );
    case "daftar":
      return (
        <div className="mt-1.5">
          {p.items.map((it, i) => (
            <div key={`${it.label}-${i}`} className="flex justify-between gap-3 border-t border-line py-[5px] text-[12.5px] first:border-t-0">
              <span className="min-w-0 truncate text-muted">{it.label}</span>
              <span className="min-w-0 text-right font-medium">{it.value}</span>
            </div>
          ))}
        </div>
      );
  }
}

function Foot({ numbers }: { numbers: number[] }) {
  const sources = useContext(CardSourcesContext) ?? [];
  const used = numbers.map((n) => sources.find((s) => s.n === n)).filter((s): s is Source => !!s);
  if (!numbers.length) return null;
  return (
    <div className="mt-3 flex items-center gap-1.5 border-t border-line pt-2 text-[11.5px] text-muted">
      {used.length > 0 && <SiteIcons urls={used.map((s) => s.url)} size={16} />}
      <span>Sumber</span>
      {numbers.map((n, i) => {
        const s = sources.find((x) => x.n === n);
        return (
          <button key={n} type="button" disabled={!s} onClick={() => s && void openExternal(s.url)} className="tabular-nums">
            {n}
            {i < numbers.length - 1 ? "," : ""}
          </button>
        );
      })}
    </div>
  );
}

export function VisualCard({ spec, caption, footer }: { spec: CardSpec; caption?: ReactNode; footer?: ReactNode }) {
  return (
    <div className="mei-embed anim-fade mt-2.5 mb-1 rounded-[18px] border border-line bg-surface p-3.5 text-fg">
      {(caption || spec.title) && <div className="flex items-center gap-1.5 text-[12px] text-muted">{caption ?? spec.title}</div>}
      {spec.parts.map((p, i) => (
        <Part key={i} p={p} />
      ))}
      <Foot numbers={spec.sources} />
      {footer}
    </div>
  );
}

/** Renderer blok ```kartu di jawaban. */
export function CardBlock({ code, isIncomplete }: CustomRendererProps) {
  if (isIncomplete) {
    return (
      <div className="mei-embed mt-2.5 mb-1 rounded-[18px] border border-line bg-surface p-3.5" aria-label="Menyiapkan kartu">
        <div className="h-2.5 w-1/3 rounded bg-surface-2" />
        <div className="mt-3 h-5 w-1/2 rounded bg-surface-2" />
        <div className="mt-3 h-2.5 w-full rounded bg-surface-2" />
        <div className="mt-2 h-2.5 w-4/5 rounded bg-surface-2" />
      </div>
    );
  }
  const spec = parseCard(code);
  if (!spec) {
    // Format tidak terbaca: tetap tampilkan isinya, tanpa sintaks kunci.
    const lines = code.split("\n").map((l) => l.replace(/^\s*[a-zA-Z]+\s*:\s*/, "").replace(/\s*\|\s*/g, " · ").trim()).filter(Boolean);
    return (
      <div className="mei-embed mt-2.5 mb-1 rounded-[18px] border border-line bg-surface p-3.5 text-[13.5px] leading-[1.5]">
        {lines.map((l, i) => (
          <div key={i}>{l}</div>
        ))}
      </div>
    );
  }
  return <VisualCard spec={spec} />;
}
