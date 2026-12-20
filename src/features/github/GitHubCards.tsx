import { useLiveQuery } from "dexie-react-hooks";
import { ArrowRight, ChevronDown, CircleCheck, CircleDot, CircleX, ExternalLink, GitBranch, GitCommitHorizontal, GitMerge, GitPullRequest, GitPullRequestClosed, GitPullRequestDraft, LoaderCircle, TriangleAlert, Undo2 } from "lucide-react";
import { useContext, useState } from "react";
import { db } from "../../core/db/db";
import type { DiffHunk, GhFileDiff, StepOutput } from "../../core/db/types";
import { haptic, openExternal } from "../../core/platform/native";
import { useUi } from "../../stores/ui";
import { BusyError, sendMessage } from "../chat/chat.service";
import { DocContext } from "../documents/DocContext";
import type { CiSummary } from "./ci";
import { usePrLive } from "./pr-live";
import { discard, getWorkspace, undoDiscard } from "./workspace";

// Kartu GitHub di bawah jawaban (v1.8, mockup v1.8 nomor 4, 7, 9, 10): perubahan tertunda dengan diff,
// PR dengan status CI yang diperbarui sendiri, peringatan branch asal berubah, dan daftar issue.

const pill = "ripple flex items-center gap-1.5 rounded-pill border border-line px-3 py-1.5 text-[12.5px] disabled:opacity-40";
const pri = "border-transparent bg-ac-card font-semibold text-on-ac-card";

function useSend() {
  const ctx = useContext(DocContext);
  const showToast = useUi((s) => s.showToast);
  return {
    // Kartu PR dan workspace selalu menunjukkan keadaan terbaru, jadi tombolnya boleh dipakai dari
    // jawaban lama selama Mei tidak sedang menjawab.
    can: !!ctx?.idle,
    /** Jawaban terakhir: untuk kartu yang tidak diperbarui sendiri (peringatan bentrok). */
    last: !!ctx?.canReply,
    /** `tool`: alat yang wajib dipanggil Mei di giliran pertama, agar tombol selalu berarti aksi nyata. */
    send: (text: string, tool?: string) => {
      if (!ctx) return;
      haptic.tap();
      void sendMessage(ctx.conversationId, text, [], tool ? { tool } : {}).catch((e) => showToast(e instanceof BusyError ? e.message : String((e as Error)?.message ?? e)));
    },
    conversationId: ctx?.conversationId ?? "",
  };
}

const ST: Record<GhFileDiff["status"], { label: string; cls: string }> = {
  modified: { label: "M", cls: "bg-warn/15 text-warn" },
  added: { label: "A", cls: "bg-ok/15 text-ok" },
  deleted: { label: "D", cls: "bg-danger/15 text-danger" },
};

export function StatusBadge({ status }: { status: GhFileDiff["status"] }) {
  const s = ST[status];
  return <span className={`grid size-[18px] shrink-0 place-items-center rounded-[5px] text-[10px] font-extrabold ${s.cls}`}>{s.label}</span>;
}

export function CodeDiff({ hunks }: { hunks: DiffHunk[] }) {
  if (!hunks.length) return <div className="border-t border-line px-3 py-2 text-[11.5px] text-muted">File biner atau tanpa isi teks.</div>;
  return (
    <div className="border-t border-line font-mono text-[10.8px] leading-[1.6] select-text">
      {hunks.map((h, i) => {
        let ln = h.at ?? 0;
        return (
          <div key={i}>
            {h.at !== undefined && <div className="bg-fg/[0.03] px-2.5 py-[3px] text-muted">@@ baris {h.at}</div>}
            {h.before.map((l, j) => (
              <div key={`b${j}`} className="flex px-2.5 text-muted">
                <span className="w-8 shrink-0 text-muted/60">{ln++ || ""}</span>
                <span className="break-all whitespace-pre-wrap">{`  ${l}`}</span>
              </div>
            ))}
            {h.del.map((l, j) => (
              <div key={`d${j}`} className="flex bg-danger/15 px-2.5 text-[#ff9b9e]">
                <span className="w-8 shrink-0 opacity-60">{ln++ || ""}</span>
                <span className="break-all whitespace-pre-wrap">{`- ${l}`}</span>
              </div>
            ))}
            {h.add.map((l, j) => (
              <div key={`a${j}`} className="flex bg-ok/15 px-2.5 text-[#7ee08f]">
                <span className="w-8 shrink-0" />
                <span className="break-all whitespace-pre-wrap">{`+ ${l}`}</span>
              </div>
            ))}
            {h.after.map((l, j) => (
              <div key={`f${j}`} className="flex px-2.5 text-muted">
                <span className="w-8 shrink-0 text-muted/60">{ln++ || ""}</span>
                <span className="break-all whitespace-pre-wrap">{`  ${l}`}</span>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

function FileRow({ f, open, onToggle }: { f: GhFileDiff; open: boolean; onToggle: () => void }) {
  return (
    <div className="border-t border-line">
      <button type="button" onClick={onToggle} className="ripple flex w-full items-center gap-2 px-3 py-2 text-left text-[12.5px]">
        <StatusBadge status={f.status} />
        <span className="min-w-0 flex-1 truncate font-mono text-[11.5px]" dir="rtl">
          <bdi>{f.path}</bdi>
        </span>
        <span className="shrink-0 text-[11.5px] tabular-nums">
          {f.add > 0 && <span className="text-[#7ee08f]">+{f.add}</span>} {f.del > 0 && <span className="text-[#ff9b9e]">−{f.del}</span>}
        </span>
        <ChevronDown size={14} className={`shrink-0 text-muted transition-transform duration-300 ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <CodeDiff hunks={f.hunks} />}
    </div>
  );
}

type WsOut = Extract<StepOutput, { type: "gh-workspace" }>;

export function WorkspaceCard({ out }: { out: WsOut }) {
  const { can, send, conversationId } = useSend();
  const showToast = useUi((s) => s.showToast);
  const [open, setOpen] = useState<Set<string>>(() => new Set(out.files.slice(0, 1).map((f) => f.path)));
  const live = useLiveQuery(() => db.ghWorkspaces.get(conversationId), [conversationId]);
  if (!out.files.length) return null;
  const add = out.files.reduce((n, f) => n + f.add, 0);
  const del = out.files.reduce((n, f) => n + f.del, 0);
  const current = !!live && live.rev === out.rev && Object.keys(live.files).length > 0;
  const discarded = !!live && live.rev === out.rev + 1 && !!live.discarded && live.discarded.rev === out.rev;
  const committed = !!live && !Object.keys(live.files).length && !discarded && live.rev > out.rev;
  const toggle = (p: string) => setOpen((s) => {
    const n = new Set(s);
    if (n.has(p)) n.delete(p);
    else n.add(p);
    return n;
  });
  return (
    <div className={`anim-fade mt-2.5 overflow-hidden rounded-[18px] border border-line bg-surface ${discarded ? "opacity-60" : ""}`}>
      <div className="flex items-center gap-2 px-3 pt-2.5 pb-2 text-[13.5px] font-semibold">
        <GitBranch size={15} className="shrink-0" />
        <span className="shrink-0">Perubahan tertunda</span>
        <span className="min-w-0 truncate text-[12px] font-medium text-muted">· {out.branch ?? out.repo}</span>
        <span className="ml-auto shrink-0 text-[12px] tabular-nums">
          <span className="text-[#7ee08f]">+{add}</span> <span className="text-[#ff9b9e]">−{del}</span>
        </span>
      </div>
      {out.files.map((f) => (
        <FileRow key={f.path} f={f} open={open.has(f.path)} onToggle={() => toggle(f.path)} />
      ))}
      <div className="flex flex-wrap items-center gap-1.5 border-t border-line px-3 py-2.5">
        {current ? (
          <>
            <button type="button" disabled={!can} className={`${pill} ${pri}`} onClick={() => send(live.prNumber ? `Commit ke PR #${live.prNumber}` : "Commit dan buka PR", "gh_commit")}>
              <GitCommitHorizontal size={14} /> {live.prNumber ? `Commit ke PR #${live.prNumber}` : "Commit & buka PR"}
            </button>
            <button
              type="button"
              className={pill}
              onClick={() => {
                haptic.tap();
                void getWorkspace(conversationId).then((ws) => ws && discard(ws).then(() => showToast("Perubahan dibuang")));
              }}
            >
              Buang
            </button>
          </>
        ) : discarded ? (
          <>
            <span className="text-[12.5px] text-muted">Perubahan dibuang</span>
            <button type="button" className={`${pill} ml-auto`} onClick={() => void getWorkspace(conversationId).then((ws) => ws && undoDiscard(ws))}>
              <Undo2 size={13} /> Urungkan
            </button>
          </>
        ) : (
          <span className="text-[12px] text-muted">{committed ? "Sudah di-commit" : "Workspace sudah berubah sejak ini"}</span>
        )}
      </div>
    </div>
  );
}

type PrOut = Extract<StepOutput, { type: "gh-pr" }>;

function dur(a: number | null, b: number | null) {
  if (!a) return "";
  const s = Math.max(1, Math.round(((b ?? Date.now()) - a) / 1000));
  return s < 60 ? `${s} dtk` : `${Math.round(s / 60)} mnt`;
}

const EVENT: Record<string, string> = { push: "push", pull_request: "PR", pull_request_target: "PR", workflow_dispatch: "manual", merge_group: "merge queue" };

function CheckRows({ ci }: { ci: CiSummary }) {
  if (!ci.checks.length) {
    return (
      <div className="flex items-center gap-2 py-0.5 text-[12.5px] text-muted">
        <CircleDot size={13} /> Belum ada CI untuk commit ini
      </div>
    );
  }
  return (
    <>
      {ci.checks.map((c) => {
        const ok = c.status === "completed" && ["success", "neutral", "skipped"].includes(c.conclusion ?? "");
        const bad = c.status === "completed" && !ok;
        return (
          <div key={c.id} className="flex items-center gap-2 py-[3px] text-[12.5px]">
            {ok ? <CircleCheck size={13} className="shrink-0 text-ok" /> : bad ? <CircleX size={13} className="shrink-0 text-danger" /> : <LoaderCircle size={13} className="shrink-0 animate-spin text-warn" />}
            <span className="min-w-0 truncate">
              {c.name}
              {c.event && <span className="text-muted"> · {EVENT[c.event] ?? c.event}</span>}
            </span>
            <span className="ml-auto shrink-0 text-[11.5px] text-muted">
              {ok ? "lulus" : bad ? (c.conclusion === "cancelled" ? "dibatalkan" : c.conclusion === "timed_out" ? "waktu habis" : "gagal") : c.status === "queued" ? "antre" : "berjalan"}
              {c.startedAt ? ` · ${dur(c.startedAt, c.completedAt)}` : ""}
            </span>
          </div>
        );
      })}
    </>
  );
}

/**
 * Kartu PR (mockup v1.8 nomor 7). Status PR dan CI selalu dibaca ulang dari GitHub, sehingga kartu
 * lama pun menunjukkan keadaan sekarang: di-merge, ditutup, bentrok, atau CI commit terakhir.
 * Tombol aksi hanya muncul jika masih bisa dilakukan.
 */
export function PrCard({ out }: { out: PrOut }) {
  const { can, send } = useSend();
  const { pr, ci, error } = usePrLive(out.repo, out.number);
  const state = pr?.state ?? null;
  const open = state === "open";
  const title = pr?.title || out.title;
  const icon =
    state === "merged" ? (
      <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-[#8957e5]/20 text-[#a371f7]">
        <GitMerge size={16} />
      </span>
    ) : state === "closed" ? (
      <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-danger/15 text-danger">
        <GitPullRequestClosed size={16} />
      </span>
    ) : pr?.draft ? (
      <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-surface-2 text-muted">
        <GitPullRequestDraft size={16} />
      </span>
    ) : (
      <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-ok/15 text-ok">
        <GitPullRequest size={16} />
      </span>
    );
  const badge =
    state === "merged" ? (
      <span className="rounded-[6px] bg-[#8957e5]/20 px-1.5 py-px text-[10.5px] font-semibold text-[#a371f7]">Di-merge</span>
    ) : state === "closed" ? (
      <span className="rounded-[6px] bg-danger/15 px-1.5 py-px text-[10.5px] font-semibold text-danger">Ditutup</span>
    ) : pr?.draft ? (
      <span className="rounded-[6px] bg-surface-2 px-1.5 py-px text-[10.5px] font-semibold text-muted">Draft</span>
    ) : null;
  const conflict = open && pr?.mergeable === false;
  const canMerge = open && !pr?.draft && !conflict && pr?.mergeable !== null && (ci?.state === "success" || ci?.state === "none");

  return (
    <div className={`anim-fade mt-2.5 rounded-[18px] border border-line bg-surface p-3 ${state === "closed" ? "opacity-80" : ""}`}>
      <div className="flex items-start gap-2.5">
        {icon}
        <div className="min-w-0 flex-1">
          <div className="text-[14px] leading-snug font-semibold">{title}</div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11.5px] text-muted">
            {badge}
            <span className="font-mono">#{out.number}</span>·<span className="max-w-[150px] truncate font-mono">{out.head}</span>
            <ArrowRight size={11} />
            <span className="font-mono">{out.base}</span>
            {(out.add > 0 || out.del > 0) && (
              <>
                · <span className="text-[#7ee08f]">+{out.add}</span>
                <span className="text-[#ff9b9e]">−{out.del}</span>
              </>
            )}
          </div>
        </div>
      </div>
      <div className="mt-2.5 border-t border-line pt-2">
        {!pr || !ci ? (
          <div className="flex items-center gap-2 py-0.5 text-[12.5px] text-muted">
            {error ? <TriangleAlert size={13} className="text-warn" /> : <LoaderCircle size={13} className="animate-spin" />} {error ? "Status PR belum bisa dibaca" : "Memeriksa status…"}
          </div>
        ) : (
          <>
            {state === "merged" && (
              <div className="flex items-center gap-2 pb-1 text-[12.5px] text-[#a371f7]">
                <GitMerge size={13} /> Sudah digabung ke {out.base}
              </div>
            )}
            {state === "closed" && (
              <div className="flex items-center gap-2 pb-1 text-[12.5px] text-muted">
                <GitPullRequestClosed size={13} /> Ditutup tanpa digabung
              </div>
            )}
            {conflict && (
              <div className="flex items-center gap-2 pb-1 text-[12.5px] text-warn">
                <TriangleAlert size={13} /> Bentrok dengan {out.base}
              </div>
            )}
            {pr.headSha !== out.sha && open && <div className="pb-1 text-[11.5px] text-muted">Ada commit lebih baru di PR ini; status di bawah untuk commit terakhir.</div>}
            <CheckRows ci={ci} />
          </>
        )}
      </div>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        <button type="button" className={pill} onClick={() => void openExternal(out.url)}>
          <ExternalLink size={13} /> Buka di GitHub
        </button>
        {open && conflict && (
          <button type="button" disabled={!can} className={`${pill} ${pri}`} onClick={() => send(`PR #${out.number} bentrok dengan ${out.base}, tolong sesuaikan`)}>
            <GitBranch size={13} /> Minta Mei sesuaikan
          </button>
        )}
        {open && !conflict && ci?.state === "failure" && (
          <button type="button" disabled={!can} className={`${pill} ${pri}`} onClick={() => send(`CI PR #${out.number} gagal, tolong cek penyebabnya`, "gh_ci")}>
            <TriangleAlert size={13} /> Cek kegagalan
          </button>
        )}
        {open && !conflict && ci?.state !== "failure" && (
          <button type="button" disabled={!can || !canMerge} className={pill} onClick={() => send(`Merge PR #${out.number}`, "gh_merge")}>
            <GitMerge size={13} /> {ci?.state === "pending" ? "Merge setelah CI lulus" : "Merge"}
          </button>
        )}
      </div>
    </div>
  );
}

export function ConflictCard({ out }: { out: Extract<StepOutput, { type: "gh-conflict" }> }) {
  const { last: can, send } = useSend();
  return (
    <div className="anim-fade mt-2.5 rounded-[16px] border border-warn-line bg-warn-bg px-3.5 py-3">
      <div className="flex items-center gap-2 text-[14px] font-semibold">
        <TriangleAlert size={16} className="text-warn" /> {out.base} berubah sejak Mei membaca
      </div>
      <p className="mt-1 mb-2.5 text-[13px] leading-[1.5]">
        Ada commit baru di <code>{out.base}</code> yang juga mengubah {out.paths.slice(0, 3).map((p) => p.split("/").pop()).join(", ")}
        {out.paths.length > 3 ? ` dan ${out.paths.length - 3} file lain` : ""}. Kalau di-commit sekarang, PR akan bentrok.
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={!can} className={`${pill} ${pri} px-3.5 py-2 text-[13px]`} onClick={() => send("Baca ulang dan sesuaikan perubahannya", "gh_sync")}>
          Baca ulang & sesuaikan
        </button>
        <button type="button" disabled={!can} className={`${pill} px-3.5 py-2 text-[13px]`} onClick={() => send("Commit tetap, konfliknya saya selesaikan di GitHub", "gh_commit")}>
          Commit tetap
        </button>
      </div>
    </div>
  );
}

function ago(ms: number) {
  const d = Math.max(0, Date.now() - ms);
  const day = Math.floor(d / 86_400_000);
  if (day >= 7) return `${Math.floor(day / 7)} minggu lalu`;
  if (day >= 1) return `${day} hari lalu`;
  const h = Math.floor(d / 3_600_000);
  return h >= 1 ? `${h} jam lalu` : "baru saja";
}

export function IssuesCard({ out }: { out: Extract<StepOutput, { type: "gh-issues" }> }) {
  const [all, setAll] = useState(false);
  const shown = all ? out.items : out.items.slice(0, 5);
  return (
    <div className="anim-fade mt-2.5 overflow-hidden rounded-[16px] border border-line bg-surface">
      {shown.map((i) => (
        <button key={i.number} type="button" onClick={() => void openExternal(i.url)} className="ripple flex w-full items-center gap-2.5 border-t border-line px-3 py-2 text-left first:border-t-0">
          {i.pr ? <GitPullRequest size={14} className="shrink-0 text-ok" /> : <CircleDot size={14} className={`shrink-0 ${i.state === "open" ? "text-ok" : "text-muted"}`} />}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-semibold">{i.title}</span>
            <span className="block truncate text-[11px] text-muted">
              #{i.number} · {ago(i.updatedAt)}
              {i.labels.length ? ` · ${i.labels.slice(0, 2).join(", ")}` : ""}
            </span>
          </span>
        </button>
      ))}
      {out.items.length > 5 && (
        <button type="button" onClick={() => setAll(!all)} className="ripple flex w-full items-center gap-1.5 border-t border-line px-3 py-2 text-[12.5px] text-muted">
          <ChevronDown size={13} className={all ? "rotate-180" : ""} /> {all ? "Sembunyikan" : `${out.items.length - 5} lainnya`}
        </button>
      )}
    </div>
  );
}
