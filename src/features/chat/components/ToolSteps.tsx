import { ChevronDown, Globe, LoaderCircle, Search, TriangleAlert } from "lucide-react";
import { useState } from "react";
import type { ToolStep } from "../../../core/db/types";
import { domainOf } from "../../tools/domain";
import { stepTitle } from "../../tools/registry";

// Langkah alat di atas jawaban (docs/BLUEPRINT.md 15.D, mockup v1.2 nomor 3 dan 14).
// Selama riset berjalan, setiap langkah tampil satu baris. Begitu jawaban mulai muncul, semuanya
// terlipat menjadi satu baris ringkasan yang bisa dibuka lagi.

/** Dua huruf dari domain, sebagai pengganti favicon (tanpa memuat apa pun dari situs itu). */
export function Initials({ url, className = "" }: { url: string; className?: string }) {
  const d = domainOf(url).split(".")[0] ?? "";
  return (
    <span className={`inline-grid size-[18px] shrink-0 place-items-center rounded-[5px] bg-surface-2 text-[8.5px] font-bold text-muted uppercase ${className}`}>
      {d.slice(0, 2)}
    </span>
  );
}

function StepRow({ step }: { step: ToolStep }) {
  const [open, setOpen] = useState(false);
  const { verb, object } = stepTitle(step);
  const Icon = step.name === "web_search" ? Search : Globe;
  const hasResults = step.name === "web_search" && !!step.results?.length;
  return (
    <div>
      <button
        type="button"
        disabled={!hasResults}
        onClick={() => setOpen(!open)}
        className={`flex w-full items-center gap-2 py-[3px] text-left text-[13px] ${step.status === "running" ? "text-fg" : "text-muted"}`}
      >
        {step.status === "running" ? (
          <LoaderCircle size={14} className="shrink-0 animate-spin" />
        ) : step.status === "error" ? (
          <TriangleAlert size={14} className="shrink-0 text-warn" />
        ) : (
          <Icon size={14} className="shrink-0" />
        )}
        <span className="shrink-0">{verb}</span>
        <span className="min-w-0 truncate font-medium text-fg">{object}</span>
        {step.status !== "running" && step.summary && <span className="shrink-0">· {step.summary}</span>}
        {hasResults && <ChevronDown size={14} className={`ml-auto shrink-0 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />}
      </button>
      {open && step.results && (
        <div className="anim-fade my-1 ml-[7px] flex flex-col gap-2 border-l-2 border-line pl-3">
          {step.results.map((r) => (
            <div key={r.url} className="text-[13px] leading-snug">
              <span className="line-clamp-2">{r.title}</span>
              <span className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-muted">
                <Initials url={r.url} className="size-[14px] text-[7px]" />
                {domainOf(r.url)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ToolSteps({ steps, answering }: { steps: ToolStep[]; answering: boolean }) {
  const [open, setOpen] = useState<boolean | null>(null);
  if (!steps.length) return null;
  const running = steps.some((s) => s.status === "running");
  // Terbuka selama riset berjalan dan jawaban belum muncul; setelah itu terlipat, kecuali dibuka pengguna.
  const expanded = open ?? (running || !answering);
  const pages = steps.filter((s) => s.name === "fetch_page" && s.status === "done");
  const searches = steps.filter((s) => s.name === "web_search");
  const urls = [...new Set([...pages.map((s) => String(s.args.url ?? "")), ...searches.flatMap((s) => (s.results ?? []).map((r) => r.url))])].filter(Boolean);
  const label = pages.length
    ? `Mencari dan membaca ${pages.length} sumber`
    : `Mencari di web · ${searches.reduce((n, s) => n + (s.results?.length ?? 0), 0)} hasil`;

  if (!expanded) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="mb-2 flex w-full items-center gap-2 py-[3px] text-left text-[13px] text-muted">
        <Globe size={14} className="shrink-0" />
        <span className="truncate">{label}</span>
        <span className="flex shrink-0">
          {urls.slice(0, 3).map((u, i) => (
            <Initials key={u} url={u} className={i ? "-ml-1.5 ring-2 ring-bg" : "ring-2 ring-bg"} />
          ))}
        </span>
        <ChevronDown size={14} className="ml-auto shrink-0" />
      </button>
    );
  }
  return (
    <div className="mb-2 flex flex-col">
      {steps.map((s) => (
        <StepRow key={s.id} step={s} />
      ))}
      {!running && answering && (
        <button type="button" onClick={() => setOpen(false)} className="self-start py-1 text-[12.5px] text-muted">
          Tutup langkah
        </button>
      )}
    </div>
  );
}
