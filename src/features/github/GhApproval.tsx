import { Check, ChevronDown, ExternalLink, TriangleAlert } from "lucide-react";
import { useContext, useState } from "react";
import type { Approval, GhFileDiff } from "../../core/db/types";
import { haptic, openExternal } from "../../core/platform/native";
import { decide } from "../phone/approval";
import { DocContext } from "../documents/DocContext";
import { CodeDiff, StatusBadge } from "./GitHubCards";
import { GithubIcon } from "./GithubIcon";
import { getWorkspace, workspaceDiff } from "./workspace";

// Kartu persetujuan GitHub (v1.8, mockup v1.8 nomor 6): commit + PR, merge, issue, komentar. Bidang
// seperti nama branch, pesan commit, dan judul PR bisa diubah sebelum disetujui. Tidak ada
// "Selalu izinkan" untuk aksi GitHub.

const btn = "ripple rounded-pill border border-line px-3.5 py-2 text-[13px]";

export function GhPending({ approval: a, k }: { approval: Approval; k: string }) {
  const gh = a.gh!;
  const doc = useContext(DocContext);
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries((gh.fields ?? []).map((f) => [f.key, f.value])));
  const [diffs, setDiffs] = useState<GhFileDiff[] | null>(null);
  const [showDiff, setShowDiff] = useState(false);
  const approve = () => {
    haptic.tap();
    const edits = Object.fromEntries(Object.entries(values).map(([key, v]) => [key, v.trim()]));
    decide(k, { approved: true, ids: [], edits });
  };
  const reject = () => {
    haptic.tap();
    decide(k, { approved: false, ids: [] });
  };
  const empty = (gh.fields ?? []).some((f) => (f.key === "message" || f.key === "title" || f.key === "body" || f.key === "branch") && !values[f.key]?.trim());
  const loadDiff = () => {
    setShowDiff(!showDiff);
    if (!diffs && doc?.conversationId) void getWorkspace(doc.conversationId).then((ws) => (ws ? workspaceDiff(ws) : [])).then(setDiffs).catch(() => setDiffs([]));
  };
  return (
    <div className="anim-fade mt-2 rounded-[18px] border border-warn-line bg-warn-bg p-3">
      <div className="flex items-center gap-2 text-[14px] font-semibold">
        <GithubIcon size={16} />
        {a.title}
      </div>
      <div className="mt-0.5 text-[12.5px] break-words text-muted">
        {gh.repo}
        {gh.context ? ` · ${gh.context}` : ""}
      </div>
      {!!gh.fields?.length && (
        <div className="mt-2.5 grid grid-cols-[58px_1fr] items-start gap-x-2.5 gap-y-1.5 text-[12.5px]">
          {gh.fields.map((f) => (
            <div key={f.key} className="contents">
              <label htmlFor={`${k}-${f.key}`} className="pt-[7px] text-muted">
                {f.label}
              </label>
              {f.multiline ? (
                <textarea
                  id={`${k}-${f.key}`}
                  rows={Math.min(5, Math.max(1, values[f.key].split("\n").length))}
                  value={values[f.key]}
                  onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
                  className="min-w-0 resize-none rounded-[9px] border border-line bg-black/20 px-2.5 py-1.5 text-[12.5px] leading-[1.45] outline-none focus:border-fg/40"
                />
              ) : (
                <input
                  id={`${k}-${f.key}`}
                  value={values[f.key]}
                  onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
                  spellCheck={false}
                  autoCapitalize="off"
                  className={`min-w-0 rounded-[9px] border border-line bg-black/20 px-2.5 py-1.5 outline-none focus:border-fg/40 ${f.mono ? "font-mono text-[11.5px]" : "text-[12.5px]"}`}
                />
              )}
            </div>
          ))}
        </div>
      )}
      {!!gh.rows?.length && (
        <div className="mt-2.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-[12px] bg-black/20 px-3 py-2.5 text-[12.5px]">
          {gh.rows.map((r) => (
            <div key={r.label} className="contents">
              <span className="text-muted">{r.label}</span>
              <span className="min-w-0 font-medium break-words">{r.value}</span>
            </div>
          ))}
        </div>
      )}
      {!!gh.files?.length && (
        <div className="mt-2">
          {gh.files.map((f) => (
            <div key={f.path} className="flex items-center gap-2 border-t border-line py-[7px] text-[12px]">
              <StatusBadge status={f.status} />
              <span className="min-w-0 flex-1 truncate font-mono text-[11px]" dir="rtl">
                <bdi>{f.path}</bdi>
              </span>
              <span className="shrink-0 tabular-nums">
                {f.add > 0 && <span className="text-[#7ee08f]">+{f.add}</span>} {f.del > 0 && <span className="text-[#ff9b9e]">−{f.del}</span>}
              </span>
            </div>
          ))}
        </div>
      )}
      {!!gh.warnings?.length && (
        <div className="mt-2 rounded-[10px] bg-danger/15 px-2.5 py-2 text-[12.5px] text-[#ff9b9e]">
          {gh.warnings.map((w) => (
            <div key={w} className="flex gap-1.5">
              <TriangleAlert size={13} className="mt-[3px] shrink-0" /> {w}
            </div>
          ))}
        </div>
      )}
      {showDiff && (
        <div className="mt-2 overflow-hidden rounded-[12px] border border-line bg-surface">
          {diffs === null ? (
            <div className="px-3 py-2 text-[12px] text-muted">Memuat diff…</div>
          ) : (
            diffs.map((d) => (
              <div key={d.path}>
                <div className="flex items-center gap-2 px-3 py-1.5 font-mono text-[11px]">
                  <StatusBadge status={d.status} /> <span className="truncate">{d.path}</span>
                </div>
                <CodeDiff hunks={d.hunks} />
              </div>
            ))
          )}
        </div>
      )}
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <button type="button" disabled={empty} onClick={approve} className={`${btn} border-transparent bg-ac-card font-semibold text-on-ac-card disabled:opacity-40`}>
          Setujui
        </button>
        <button type="button" onClick={reject} className={btn}>
          Tolak
        </button>
        {a.op === "gh-commit" && (
          <button type="button" onClick={loadDiff} className="ripple ml-auto flex items-center gap-1 px-2 py-2 text-[12.5px] text-muted">
            <ChevronDown size={14} className={showDiff ? "rotate-180" : ""} /> {showDiff ? "Tutup diff" : "Lihat diff"}
          </button>
        )}
      </div>
    </div>
  );
}

export function GhDone({ approval: a }: { approval: Approval }) {
  const gh = a.gh!;
  const ok = a.result && a.result !== "Gagal";
  return (
    <div className="anim-fade mt-2 flex items-center gap-2.5 rounded-[18px] border border-line bg-surface px-3 py-2.5 text-[13px]">
      <GithubIcon size={16} />
      <div className="min-w-0 flex-1">
        {ok ? (
          <div className="flex items-center gap-1.5 font-semibold text-ok">
            <Check size={13} strokeWidth={3} /> {a.result}
          </div>
        ) : (
          <div className="font-semibold text-warn">{a.result ?? "Menjalankan…"}</div>
        )}
        <div className="truncate text-[11.5px] text-muted">{a.detail ?? a.title}</div>
        {!!a.failed?.length && <div className="text-[11.5px] break-words text-warn">{a.failed[0]}</div>}
      </div>
      {gh.url && ok && (
        <button type="button" onClick={() => void openExternal(gh.url!)} className="ripple flex shrink-0 items-center gap-1.5 rounded-pill border border-line px-3 py-1.5 text-[12.5px]">
          <ExternalLink size={13} /> Buka
        </button>
      )}
    </div>
  );
}
