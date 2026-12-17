import { ArchiveRestore, ArrowRight, CalendarClock, CalendarPlus, CalendarX, Check, ChevronDown, Copy, FolderInput, FolderPlus, Pencil, Trash2, Undo2, X, type LucideIcon } from "lucide-react";
import { useState } from "react";
import type { Approval, ApprovalOp, ToolStep } from "../../../core/db/types";
import { haptic } from "../../../core/platform/native";
import { useUi } from "../../../stores/ui";
import { approvalKey, decide, setAlwaysAllowed, useApprovals } from "../../phone/approval";
import { undoStep } from "../../phone/undo";

// Kartu persetujuan (docs/BLUEPRINT.md 15.H; mockup v1.3 nomor 5, 6, 7). Kuning selama menunggu;
// tiga item pertama tampil dan sisanya di balik "+N lainnya". Setelah dijalankan menjadi kartu
// "Selesai" dengan tombol Urungkan.

const ICON: Record<ApprovalOp, LucideIcon> = {
  move: FolderInput,
  rename: Pencil,
  copy: Copy,
  mkdir: FolderPlus,
  delete: Trash2,
  restore: ArchiveRestore,
  "event-add": CalendarPlus,
  "event-update": CalendarClock,
  "event-delete": CalendarX,
};

const SHOWN = 3;

function Pending({ approval: a, k, conversationId }: { approval: Approval; k: string; conversationId: string }) {
  const [checked, setChecked] = useState(() => new Set(a.items.filter((i) => i.checked).map((i) => i.id)));
  const [open, setOpen] = useState(false);
  const [always, setAlways] = useState(false);
  const Icon = ICON[a.op] ?? Check;
  const many = a.items.length > 1;
  const all = checked.size === a.items.length;
  const shown = open ? a.items : a.items.slice(0, SHOWN);

  const approve = (ids: string[]) => {
    haptic.tap();
    if (always) setAlwaysAllowed(conversationId, true);
    decide(k, { approved: true, ids });
  };
  const btn = "ripple rounded-pill border border-line px-3.5 py-2 text-[13px]";

  return (
    <div className="anim-fade mt-2 rounded-[18px] border border-warn-line bg-warn-bg p-3">
      <div className="flex items-center gap-2 text-[14px] font-semibold">
        <Icon size={16} className="shrink-0" />
        {a.title}
      </div>
      {a.subtitle && <div className="mt-0.5 text-[12.5px] text-muted">{a.subtitle}</div>}
      <div className="mt-2">
        {shown.map((it) => {
          const on = checked.has(it.id);
          const toggle = () => {
            const next = new Set(checked);
            if (on) next.delete(it.id);
            else next.add(it.id);
            setChecked(next);
          };
          const body = (
            <>
              {many && (
                <span className={`mt-px grid size-[18px] shrink-0 place-items-center rounded-[5px] ${on ? "bg-fg text-on-accent" : "border-[1.5px] border-muted"}`}>
                  {on && <Check size={12} strokeWidth={3} />}
                </span>
              )}
              <div className="min-w-0">
                <div className={`break-words ${many ? "" : "font-semibold"}`}>
                  {it.label}
                  {it.to && !it.from && (
                    <>
                      <ArrowRight size={13} className="mx-1 inline align-[-2px]" />
                      {it.to}
                    </>
                  )}
                </div>
                {it.from && <div className="font-mono text-[10.5px] break-all text-muted">{it.from}</div>}
                {it.to && it.from && (
                  <div className="flex items-center gap-1 font-mono text-[10.5px] break-all">
                    <ArrowRight size={11} className="shrink-0" /> {it.to}
                  </div>
                )}
              </div>
            </>
          );
          return many ? (
            <button key={it.id} type="button" onClick={toggle} className="flex w-full items-start gap-2.5 border-t border-line py-[7px] text-left text-[12.5px]">
              {body}
            </button>
          ) : (
            <div key={it.id} className="flex items-start gap-2.5 py-1 text-[12.5px]">
              {body}
            </div>
          );
        })}
        {a.items.length > SHOWN && (
          <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center gap-1.5 border-t border-line py-[7px] text-left text-[12.5px] text-muted">
            <ChevronDown size={14} className={`transition-transform duration-300 ${open ? "rotate-180" : ""}`} />
            {open ? "Sembunyikan" : `+${a.items.length - SHOWN} lainnya`}
          </button>
        )}
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          disabled={!checked.size}
          onClick={() => approve([...checked])}
          className={`${btn} border-transparent bg-fg font-semibold text-on-accent disabled:opacity-40`}
        >
          {many ? `Setujui ${checked.size}` : "Setujui"}
        </button>
        {many && !all && (
          <button type="button" className={btn} onClick={() => approve(a.items.map((i) => i.id))}>
            Setujui semua
          </button>
        )}
        <button type="button" className={btn} onClick={() => decide(k, { approved: false, ids: [] })}>
          Tolak
        </button>
      </div>
      <button type="button" role="switch" aria-checked={always} onClick={() => setAlways(!always)} className="mt-2.5 flex items-center gap-2 text-[12.5px] text-muted">
        <span className={`relative h-5 w-8 shrink-0 rounded-pill transition-colors duration-200 ${always ? "bg-fg" : "bg-surface-2"}`}>
          <span className={`absolute top-[3px] left-[3px] size-[14px] rounded-full transition-transform duration-200 ${always ? "translate-x-3 bg-on-accent" : "bg-muted"}`} />
        </span>
        Selalu izinkan di chat ini
      </button>
    </div>
  );
}

function Done({ approval: a, messageId, stepId, canUndo }: { approval: Approval; messageId: string; stepId: string; canUndo: boolean }) {
  const showToast = useUi((s) => s.showToast);
  const [busy, setBusy] = useState(false);
  const Icon = ICON[a.op] ?? Check;
  const ok = a.result && a.result !== "Gagal";
  const undo = async () => {
    haptic.tap();
    setBusy(true);
    const failed = await undoStep(messageId, stepId).catch(() => -1);
    setBusy(false);
    showToast(failed === 0 ? "Diurungkan" : failed > 0 ? `Diurungkan, ${failed} gagal` : "Gagal mengurungkan");
  };
  return (
    <div className={`anim-fade mt-2 flex items-center gap-2.5 rounded-[18px] border border-line bg-surface px-3 py-2.5 text-[13px] ${a.undone ? "opacity-75" : ""}`}>
      <Icon size={16} className="shrink-0" />
      <div className="min-w-0 flex-1">
        {a.undone ? (
          <div className="font-semibold">Diurungkan</div>
        ) : ok ? (
          <div className="flex items-center gap-1.5 font-semibold text-ok">
            <Check size={13} strokeWidth={3} /> {a.result}
          </div>
        ) : (
          <div className="font-semibold text-warn">{a.result ?? "Menjalankan…"}</div>
        )}
        <div className="truncate text-[11.5px] text-muted">{a.undone ? a.result : (a.detail ?? a.title)}</div>
        {!a.undone && !!a.failed?.length && <div className="text-[11.5px] text-warn">{a.failed.length} gagal: {a.failed[0]}</div>}
      </div>
      {canUndo && !a.undone && !!a.undo?.length && (
        <button type="button" disabled={busy} onClick={() => void undo()} className="ripple flex shrink-0 items-center gap-1.5 rounded-pill border border-line px-3 py-1.5 text-[12.5px] disabled:opacity-50">
          <Undo2 size={13} /> Urungkan
        </button>
      )}
    </div>
  );
}

function Rejected({ approval: a, label }: { approval: Approval; label: string }) {
  return (
    <div className="anim-fade mt-2 flex items-center gap-2.5 rounded-[18px] border border-line bg-surface px-3 py-2.5 text-[13px] opacity-75">
      <X size={16} className="shrink-0" />
      <div className="min-w-0">
        <div className="font-semibold">{label}</div>
        <div className="truncate text-[11.5px] text-muted">{a.title}</div>
      </div>
    </div>
  );
}

export function ApprovalCards({ steps, messageId, conversationId, streaming }: { steps: ToolStep[]; messageId: string; conversationId: string; streaming: boolean }) {
  const waiting = useApprovals((s) => s.waiting);
  const list = steps.filter((s) => s.approval);
  if (!list.length) return null;
  return (
    <div className="mb-2">
      {list.map((s) => {
        const a = s.approval!;
        const k = approvalKey(messageId, s.id);
        if (a.status === "pending") {
          // Menunggu tanpa penunggu: jawaban dihentikan atau aplikasi ditutup sebelum diputuskan.
          return waiting[k] ? <Pending key={s.id} approval={a} k={k} conversationId={conversationId} /> : <Rejected key={s.id} approval={a} label="Tidak dijalankan" />;
        }
        if (a.status === "rejected") return <Rejected key={s.id} approval={a} label={a.result === "Dihentikan" ? "Dihentikan" : "Ditolak"} />;
        return <Done key={s.id} approval={a} messageId={messageId} stepId={s.id} canUndo={!streaming} />;
      })}
    </div>
  );
}
