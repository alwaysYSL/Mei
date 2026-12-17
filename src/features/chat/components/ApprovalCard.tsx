import {
  ArchiveRestore,
  ArrowRight,
  Bell,
  BellOff,
  CalendarClock,
  CalendarPlus,
  CalendarX,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  FilePen,
  FilePlus,
  FolderInput,
  FolderPlus,
  Pencil,
  Share2,
  Trash2,
  Undo2,
  X,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import type { Approval, ApprovalOp, DiffHunk, ToolStep } from "../../../core/db/types";
import { haptic } from "../../../core/platform/native";
import { openFile } from "../../../core/platform/mei-system";
import { mimeOf } from "../../../core/platform/phone";
import { useUi } from "../../../stores/ui";
import { approvalKey, decide, setAlwaysAllowed, useApprovals } from "../../phone/approval";
import { fileBadge, fmtBytes } from "../../phone/format";
import { toRel } from "../../phone/paths";
import { undoStep } from "../../phone/undo";

// Kartu persetujuan (docs/BLUEPRINT.md 15.H, 15.M; mockup v1.3 nomor 5–7, v1.4 nomor 9, 12, 13).
// Kuning selama menunggu: ringkasan (untuk aksi lebih dari 3 item) atau tiga item pertama dengan
// "+N lainnya", perubahan isi file, lalu Setujui/Tolak. Tolak membuka pilihan alasan. Setelah
// dijalankan menjadi kartu "Selesai" dengan tombol Urungkan; file yang ditulis tampil sebagai kartu
// file dengan Buka dan Bagikan.

const ICON: Record<ApprovalOp, LucideIcon> = {
  move: FolderInput,
  rename: Pencil,
  copy: Copy,
  mkdir: FolderPlus,
  delete: Trash2,
  restore: ArchiveRestore,
  write: FilePlus,
  edit: FilePen,
  "event-add": CalendarPlus,
  "event-update": CalendarClock,
  "event-delete": CalendarX,
  "reminder-add": Bell,
  "reminder-cancel": BellOff,
};

const REASONS = ["Terlalu banyak file", "Bukan itu maksud saya", "Waktunya salah", "Sudah saya kerjakan"];

const SHOWN = 3;

function Diff({ hunks }: { hunks: DiffHunk[] }) {
  return (
    <div className="mt-2 flex flex-col gap-1.5">
      {hunks.map((h, i) => (
        <div key={i} className="overflow-hidden rounded-[10px] font-mono text-[11px] leading-[1.55] select-text">
          {h.before.map((l, j) => (
            <div key={`b${j}`} className="px-2.5 py-[3px] whitespace-pre-wrap break-words text-muted">
              {"  "}
              {l}
            </div>
          ))}
          {h.del.map((l, j) => (
            <div key={`d${j}`} className="bg-danger/15 px-2.5 py-[3px] whitespace-pre-wrap break-words text-[#ff9b9e]">
              - {l}
            </div>
          ))}
          {h.add.map((l, j) => (
            <div key={`a${j}`} className="bg-ok/15 px-2.5 py-[3px] whitespace-pre-wrap break-words text-[#7ee08f]">
              + {l}
            </div>
          ))}
          {h.after.map((l, j) => (
            <div key={`f${j}`} className="px-2.5 py-[3px] whitespace-pre-wrap break-words text-muted">
              {"  "}
              {l}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function Pending({ approval: a, k, conversationId }: { approval: Approval; k: string; conversationId: string }) {
  const [checked, setChecked] = useState(() => new Set(a.items.filter((i) => i.checked).map((i) => i.id)));
  // Dengan ringkasan, daftar item tertutup sampai "Lihat N file" diketuk.
  const [list, setList] = useState(!a.summary);
  const [open, setOpen] = useState(false);
  const [always, setAlways] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const Icon = ICON[a.op] ?? Check;
  const many = a.items.length > 1;
  const all = checked.size === a.items.length;
  const shown = open ? a.items : a.items.slice(0, SHOWN);

  const approve = (ids: string[]) => {
    haptic.tap();
    if (always) setAlwaysAllowed(conversationId, true);
    decide(k, { approved: true, ids });
  };
  const reject = (reason?: string) => {
    haptic.tap();
    decide(k, { approved: false, ids: [], reason });
  };
  const btn = "ripple rounded-pill border border-line px-3.5 py-2 text-[13px]";

  return (
    <div className="anim-fade mt-2 rounded-[18px] border border-warn-line bg-warn-bg p-3">
      <div className="flex items-center gap-2 text-[14px] font-semibold">
        <Icon size={16} className="shrink-0" />
        {a.title}
      </div>
      {a.subtitle && !a.summary && <div className="mt-0.5 text-[12.5px] break-words text-muted">{a.subtitle}</div>}
      {a.summary && (
        <div className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-[12px] bg-black/20 px-3 py-2.5 text-[12.5px]">
          {a.summary.map((r) => (
            <div key={r.label} className="contents">
              <span className="text-muted">{r.label}</span>
              <span className="min-w-0 font-medium break-words">{r.value}</span>
            </div>
          ))}
        </div>
      )}
      {a.diff && <Diff hunks={a.diff} />}
      {a.summary && (
        <button type="button" onClick={() => setList(!list)} className="mt-2 flex w-full items-center gap-1.5 border-t border-line pt-[7px] text-left text-[12.5px] text-muted">
          <ChevronDown size={14} className={`transition-transform duration-300 ${list ? "rotate-180" : ""}`} />
          {list ? "Sembunyikan daftar" : `Lihat ${a.items.length} ${a.kind === "files" ? "item" : "acara"}`}
        </button>
      )}
      {list && !a.diff && (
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
      )}
      {!rejecting ? (
        <>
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
            <button type="button" className={btn} onClick={() => setRejecting(true)}>
              Tolak
            </button>
          </div>
          <button type="button" role="switch" aria-checked={always} onClick={() => setAlways(!always)} className="mt-2.5 flex items-center gap-2 text-[12.5px] text-muted">
            <span className={`relative h-5 w-8 shrink-0 rounded-pill transition-colors duration-200 ${always ? "bg-fg" : "bg-surface-2"}`}>
              <span className={`absolute top-[3px] left-[3px] size-[14px] rounded-full transition-transform duration-200 ${always ? "translate-x-3 bg-on-accent" : "bg-muted"}`} />
            </span>
            Selalu izinkan di chat ini
          </button>
        </>
      ) : (
        <div className="anim-fade mt-2.5">
          <div className="text-[12.5px] text-muted">Kenapa ditolak? Membantu Mei memberi usulan yang lebih pas.</div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {REASONS.map((r) => (
              <button key={r} type="button" onClick={() => reject(r)} className="ripple rounded-pill border border-line bg-surface px-[11px] py-[7px] text-[12.5px]">
                {r}
              </button>
            ))}
          </div>
          <div className="mt-2 flex gap-1.5">
            <button type="button" className={btn} onClick={() => reject()}>
              Tolak tanpa alasan
            </button>
            <button type="button" className={`${btn} border-transparent text-muted`} onClick={() => setRejecting(false)}>
              Batal
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function useUndo(messageId: string, stepId: string) {
  const showToast = useUi((s) => s.showToast);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    haptic.tap();
    setBusy(true);
    const failed = await undoStep(messageId, stepId).catch(() => -1);
    setBusy(false);
    showToast(failed === 0 ? "Diurungkan" : failed > 0 ? `Diurungkan, ${failed} gagal` : "Gagal mengurungkan");
  };
  return { busy, run };
}

const pill = "ripple flex items-center gap-1.5 rounded-pill border border-line px-2.5 py-1.5 text-[12px] disabled:opacity-50";

/** File hasil write_file/edit_file (mockup v1.4 nomor 12). */
function WrittenFile({ approval: a, messageId, stepId, canUndo }: { approval: Approval; messageId: string; stepId: string; canUndo: boolean }) {
  const f = a.file!;
  const showToast = useUi((s) => s.showToast);
  const undo = useUndo(messageId, stepId);
  const b = fileBadge(f.name);
  const fail = (e: unknown) => showToast(String((e as Error)?.message ?? e));
  return (
    <div className={`anim-fade mt-2 flex items-center gap-2.5 rounded-[16px] border border-line bg-surface px-3 py-2.5 ${a.undone ? "opacity-60" : ""}`}>
      <span className="grid h-[42px] w-9 shrink-0 place-items-center rounded-[7px] text-[8.5px] font-extrabold text-white" style={{ background: b.color }}>
        {b.label}
      </span>
      <div className="min-w-0 flex-1">
        <div className={`truncate text-[13.5px] font-semibold ${a.undone ? "line-through" : ""}`}>{f.name}</div>
        <div className="flex items-center gap-1 text-[11.5px] text-muted">
          {fmtBytes(f.size)} ·
          {a.undone ? (
            <span>Diurungkan</span>
          ) : (
            <span className="flex items-center gap-1 text-ok">
              <Check size={12} strokeWidth={3} /> {a.result}
            </span>
          )}
        </div>
        <div className="truncate font-mono text-[10.5px] text-muted">{toRel(f.path)}</div>
        {!a.undone && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button type="button" className={`${pill} border-transparent bg-fg font-semibold text-on-accent`} onClick={() => void openFile(f.path, mimeOf(f.name)).catch(fail)}>
              <ExternalLink size={13} /> Buka
            </button>
            <button
              type="button"
              aria-label="Bagikan"
              className={pill}
              onClick={() =>
                void import("@capacitor/share")
                  .then(({ Share }) => Share.share({ files: [`file://${f.path}`], title: f.name }))
                  .catch((e) => !/cancel/i.test(String((e as Error)?.message)) && fail(e))
              }
            >
              <Share2 size={13} />
            </button>
            {canUndo && !!a.undo?.length && (
              <button type="button" disabled={undo.busy} className={pill} onClick={() => void undo.run()}>
                <Undo2 size={13} /> Urungkan
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Done({ approval: a, messageId, stepId, canUndo }: { approval: Approval; messageId: string; stepId: string; canUndo: boolean }) {
  const undo = useUndo(messageId, stepId);
  const Icon = ICON[a.op] ?? Check;
  const ok = a.result && a.result !== "Gagal";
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
        <button type="button" disabled={undo.busy} onClick={() => void undo.run()} className="ripple flex shrink-0 items-center gap-1.5 rounded-pill border border-line px-3 py-1.5 text-[12.5px] disabled:opacity-50">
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
        <div className="font-semibold">
          {label}
          {a.reason && <span className="font-normal text-muted"> · {a.reason}</span>}
        </div>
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
        if (a.file && a.result !== "Gagal") return <WrittenFile key={s.id} approval={a} messageId={messageId} stepId={s.id} canUndo={!streaming} />;
        return <Done key={s.id} approval={a} messageId={messageId} stepId={s.id} canUndo={!streaming} />;
      })}
    </div>
  );
}
