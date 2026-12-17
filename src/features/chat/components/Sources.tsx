import { ChevronDown, ExternalLink } from "lucide-react";
import { useState } from "react";
import type { Source } from "../../../core/db/types";
import { openExternal } from "../../../core/platform/native";
import { domainOf } from "../../tools/domain";
import { Initials } from "./ToolSteps";

// Sumber di bawah jawaban (docs/BLUEPRINT.md 15.E, mockup v1.2 nomor 14 dan 15): satu baris chip,
// "+N" untuk membuka daftar lengkap, "Tutup" untuk melipat lagi.

const SHOWN = 2;

export function Sources({ sources }: { sources: Source[] }) {
  const [open, setOpen] = useState(false);
  if (!sources.length) return null;
  const rest = sources.length - SHOWN;
  if (open) {
    return (
      <div className="anim-fade mt-3">
        <div className="flex items-center">
          <span className="text-[12.5px] text-muted">{sources.length} sumber</span>
          <button type="button" onClick={() => setOpen(false)} className="ripple ml-auto flex items-center gap-1 rounded-pill border border-line px-2.5 py-1 text-[12px] text-muted">
            Tutup <ChevronDown size={13} className="rotate-180" />
          </button>
        </div>
        <div className="mt-2 overflow-hidden rounded-[14px] border border-line">
          {sources.map((s) => (
            <button
              key={s.n}
              type="button"
              onClick={() => void openExternal(s.url)}
              className="ripple flex w-full items-center gap-2.5 border-t border-line px-3 py-2.5 text-left first:border-t-0"
            >
              <span className="grid size-[18px] shrink-0 place-items-center rounded-[6px] bg-surface-2 text-[10.5px] font-bold">{s.n}</span>
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block truncate text-[13px]">{s.title}</span>
                <span className="block truncate text-[11.5px] text-muted">{domainOf(s.url)}</span>
              </span>
              <ExternalLink size={14} className="shrink-0 text-muted" />
            </button>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className="mt-3 flex items-center gap-1.5 overflow-hidden">
      {sources.slice(0, SHOWN).map((s) => (
        <button
          key={s.n}
          type="button"
          onClick={() => void openExternal(s.url)}
          className="ripple flex min-w-0 shrink items-center gap-1.5 rounded-pill border border-line bg-surface py-[5px] pr-2.5 pl-1.5 text-[12px]"
        >
          <Initials url={s.url} />
          <span className="truncate">{domainOf(s.url)}</span>
          <span className="shrink-0 text-[10.5px] font-bold text-muted">{s.n}</span>
        </button>
      ))}
      {rest > 0 ? (
        <button type="button" onClick={() => setOpen(true)} className="ripple ml-auto flex shrink-0 items-center gap-1 rounded-pill border border-line px-2.5 py-[5px] text-[12px] text-muted">
          +{rest} <ChevronDown size={13} />
        </button>
      ) : (
        sources.length > 1 && (
          <button type="button" onClick={() => setOpen(true)} aria-label="Lihat semua sumber" className="ripple ml-auto grid size-7 shrink-0 place-items-center rounded-full border border-line text-muted">
            <ChevronDown size={13} />
          </button>
        )
      )}
    </div>
  );
}
