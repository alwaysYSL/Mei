import { Bell, Brain, Calendar, Check, ChevronDown, CircleDot, FileCode, GitBranch, GitCommitHorizontal, GitMerge, GitPullRequest, Play, FilePen, Eye, FileText, Folder, FolderCog, Globe, HardDrive, History, Image, LoaderCircle, Search, Trash2, TriangleAlert, User, type LucideIcon } from "lucide-react";
import { createElement, useState, type ReactNode } from "react";
import type { Message, ToolStep } from "../../../core/db/types";
import { MeiMark } from "../../../components/ui/MeiMark";
import { domainOf } from "../../tools/domain";
import { stepTitle } from "../../tools/registry";
import { KIND_LABEL } from "../../tools/phone-tools";
import { fmtBytes } from "../../phone/format";
import { SiteIcon } from "../../sources/SiteIcon";
import { markStateFor } from "../mark-state";
import { WaitingLine } from "./WaitingLine";

// Blok Aktivitas (v1.7, docs/BLUEPRINT.md 15.R; mockup alur nomor 1, 3, 6, 7, 9). Berpikir, catatan
// kerja Mei, dan langkah alat dalam satu garis waktu. Terbuka selama Mei bekerja dan terlipat sendiri
// begitu jawaban mulai muncul, menjadi satu baris ("Bekerja 5 dtk · 1 langkah"). Jawaban akhir dan
// kartu persetujuan ada di luar blok ini.

const isWeb = (name: string) => name === "web_search" || name === "fetch_page";

function iconFor(name: string): LucideIcon {
  if (name.startsWith("gh_")) {
    const GH: Record<string, LucideIcon> = {
      gh_read: FileCode,
      gh_search: Search,
      gh_edit: FilePen,
      gh_write: FilePen,
      gh_delete: Trash2,
      gh_commit: GitCommitHorizontal,
      gh_pr: GitPullRequest,
      gh_merge: GitMerge,
      gh_issues: CircleDot,
      gh_issue_create: CircleDot,
      gh_comment: CircleDot,
      gh_ci: Play,
    };
    return GH[name] ?? GitBranch;
  }
  if (name === "web_search") return Search;
  if (name === "fetch_page") return Globe;
  if (name === "read_file") return FileText;
  if (name === "find_files" || name === "list_folder") return Folder;
  if (name === "analyze_storage") return HardDrive;
  if (name === "search_photos") return Image;
  if (name === "view_photos") return Eye;
  if (name.endsWith("_event") || name.endsWith("_events") || name === "list_events") return Calendar;
  if (name === "list_trash" || name === "restore_from_trash") return Trash2;
  if (name === "list_actions") return History;
  if (name === "remember" || name === "forget" || name === "recall") return Brain;
  if (name === "write_file" || name === "edit_file") return FilePen;
  if (name.endsWith("_reminder") || name === "list_reminders") return Bell;
  if (name === "search_contacts" || name.endsWith("_contact")) return User;
  return FolderCog;
}

function StepIcon({ name, size, className }: { name: string; size: number; className?: string }) {
  return createElement(iconFor(name), { size, className });
}

/** Judul langkah untuk garis waktu: kata kerja dan objeknya. */
function titleOf(step: ToolStep): { verb: string; object: string } {
  if (step.name === "fetch_page") return { verb: "Membaca", object: domainOf(String(step.args.url ?? "")) };
  if (step.name === "find_files" && typeof step.args.kind === "string" && KIND_LABEL[step.args.kind]) {
    const q = String(step.args.query ?? "").trim();
    return { verb: "Mencari", object: `file ${KIND_LABEL[step.args.kind]}${q ? ` "${q}"` : ""}` };
  }
  return stepTitle(step);
}

function Detail({ step }: { step: ToolStep }) {
  if (step.name === "web_search" && step.results?.length) {
    return (
      <div className="mt-0.5 mb-1.5 ml-[22px] flex flex-col gap-2 rounded-[12px] border border-line bg-surface px-2.5 py-2">
        {step.results.map((r) => (
          <div key={r.url} className="text-[12.5px] leading-snug">
            <span className="line-clamp-2">{r.title}</span>
            <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted">
              <SiteIcon url={r.url} size={14} />
              {domainOf(r.url)}
            </span>
          </div>
        ))}
      </div>
    );
  }
  const out = step.output;
  if (out?.type === "files" && out.files.length) {
    const shown = out.files.slice(0, 5);
    return (
      <div className="mt-0.5 mb-1.5 ml-[22px] rounded-[12px] border border-line bg-surface px-2.5 py-1.5 text-[12px]">
        {shown.map((f) => (
          <div key={f.path} className="flex justify-between gap-2 border-t border-line py-[3px] first:border-t-0">
            <span className="min-w-0 truncate">{f.dir ? `${f.name}/` : f.name}</span>
            {!f.dir && <span className="shrink-0 text-muted">{fmtBytes(f.size)}</span>}
          </div>
        ))}
        <div className="pt-1 text-[11px] text-muted">
          {out.total > out.files.length
            ? `${out.files.length} contoh dikirim ke Mei · total dihitung dari ${out.total.toLocaleString("id-ID")} file`
            : out.files.length > shown.length
              ? `+${out.files.length - shown.length} lainnya`
              : `${out.files.length} item`}
        </div>
      </div>
    );
  }
  return null;
}

const hasDetail = (s: ToolStep) => (s.name === "web_search" && !!s.results?.length) || (s.output?.type === "files" && s.output.files.length > 0);

function StepRow({ step }: { step: ToolStep }) {
  const [open, setOpen] = useState(false);
  const { verb, object } = titleOf(step);
  const can = step.status !== "running" && hasDetail(step);
  const err = step.status === "error";
  const pending = step.approval?.status === "pending";
  return (
    <div>
      <button
        type="button"
        disabled={!can}
        onClick={() => setOpen(!open)}
        aria-expanded={can ? open : undefined}
        className={`flex min-h-[28px] w-full items-center gap-2 text-left text-[13px] ${err ? "text-warn" : step.status === "running" ? "text-fg" : "text-muted"}`}
      >
        {step.status === "running" && !pending ? (
          <LoaderCircle size={14} className="shrink-0 animate-spin" />
        ) : err ? (
          <TriangleAlert size={14} className="shrink-0" />
        ) : step.name === "fetch_page" ? (
          <SiteIcon url={String(step.args.url ?? "")} size={14} />
        ) : (
          <StepIcon name={step.name} size={14} className="shrink-0" />
        )}
        <span className="shrink-0">{verb}</span>
        {object && <span className={`min-w-0 truncate font-medium ${err ? "" : "text-fg"}`}>{object}</span>}
        {pending ? (
          <span className="shrink-0">· menunggu</span>
        ) : step.status === "running" ? (
          step.progress && <span className="min-w-0 truncate">· {step.progress}</span>
        ) : (
          step.summary && <span className="shrink-0 truncate">· {step.summary}</span>
        )}
        {can && <ChevronDown size={14} className={`mr-0.5 ml-auto shrink-0 text-muted transition-transform duration-300 ${open ? "rotate-180" : ""}`} />}
      </button>
      {can && (
        <div className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[var(--ease-standard)] ${open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
          <div className="overflow-hidden">
            <Detail step={step} />
          </div>
        </div>
      )}
    </div>
  );
}

function ReasoningRow({ reasoning, secs, model }: { reasoning: string; secs: number | null; model: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-h-[28px] w-full items-center gap-2 text-left text-[13px] text-muted">
        <Brain size={14} className="shrink-0" />
        <span>{secs ? `Berpikir ${secs} dtk` : "Berpikir"}</span>
        <ChevronDown size={14} className={`mr-0.5 ml-auto shrink-0 transition-transform duration-300 ${open ? "rotate-180" : ""}`} />
      </button>
      <div className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[var(--ease-standard)] ${open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
        <div className="overflow-hidden">
          <ReasoningText reasoning={reasoning} model={model} className="mb-1.5 ml-[22px]" />
        </div>
      </div>
    </div>
  );
}

function ReasoningText({ reasoning, model, className = "" }: { reasoning: string; model: string; className?: string }) {
  return (
    <div className={className}>
      <div className="mb-1 text-[11.5px] text-muted">
        Model <span className="font-medium text-fg">{model}</span>
      </div>
      <p className="text-[13px] leading-[1.55] whitespace-pre-wrap text-muted">{reasoning}</p>
    </div>
  );
}

/** Lama satu blok kerja dalam detik. Blok pertama dihitung dari pesan dibuat. */
function durationOf(steps: ToolStep[], from: number | null, until: number | null, now: number): number {
  const start = from ?? Math.min(...steps.map((s) => s.startedAt));
  const end = until ?? Math.max(...steps.map((s) => s.endedAt ?? now));
  return Math.max(1, Math.round((end - start) / 1000));
}

function doneLabel(steps: ToolStep[], secs: number | null, dur: number, limit: boolean): string {
  if (!steps.length) return secs ? `Berpikir ${secs} dtk` : "Mei";
  if (steps.every((s) => isWeb(s.name))) {
    const pages = steps.filter((s) => s.name === "fetch_page" && s.status === "done").length;
    const results = steps.filter((s) => s.name === "web_search").reduce((n, s) => n + (s.results?.length ?? 0), 0);
    return pages ? `Membaca ${pages} sumber · ${dur} dtk` : `Mencari di web · ${results} hasil · ${dur} dtk`;
  }
  const rounds = new Set(steps.map((s, i) => s.round ?? `s${i}`)).size;
  return limit ? `Bekerja ${dur} dtk · ${rounds} putaran` : `Bekerja ${dur} dtk · ${steps.length} langkah`;
}

export interface ActivityProps {
  message: Message;
  steps: ToolStep[];
  /** Blok pertama: membawa tanda Mei dan isi berpikir. */
  first: boolean;
  reasoning: string;
  /** Lama berpikir dalam detik (null = belum diketahui). */
  secs: number | null;
  model: string;
  /** Mei sedang bekerja di blok ini (belum ada jawaban sesudahnya). */
  live: boolean;
  /** Blok terakhir yang sudah selesai: lamanya dihitung sampai jawaban selesai ditulis. */
  last: boolean;
  /** Blok terakhir dari pekerjaan yang berhenti di batas (v1.7). */
  stopped: "limit" | "no_answer" | null;
  address: string;
  now: number;
  hasText: boolean;
}

export function Activity({ message: m, steps, first, last, reasoning, secs, model, live, stopped, address, now, hasText }: ActivityProps) {
  const [userOpen, setUserOpen] = useState<boolean | null>(null);
  const canOpen = steps.length > 0 || (first && !!reasoning);
  // Terbuka otomatis selama alat bekerja; terlipat sendiri begitu jawaban muncul.
  const open = canOpen && (userOpen ?? (live && steps.length > 0));
  const dur = steps.length ? durationOf(steps, first ? m.createdAt : null, last && m.status !== "streaming" ? m.updatedAt : null, now) : 0;
  const running = live && steps.some((s) => s.status === "running");
  const icon: ReactNode = first ? <MeiMark size={18} state={markStateFor(m, hasText)} /> : <StepIcon name={steps[0]?.name ?? ""} size={15} />;
  const rounds = new Set(steps.map((s, i) => s.round ?? `s${i}`)).size;

  return (
    <div className={first ? "" : "mt-1"}>
      <button
        type="button"
        disabled={!canOpen}
        onClick={() => setUserOpen(!open)}
        aria-expanded={canOpen ? open : undefined}
        className={`flex h-[30px] w-full items-center gap-2 text-left text-[13px] ${open || live ? "text-fg" : "text-muted"}`}
      >
        <span className="grid w-[18px] shrink-0 place-items-center">{icon}</span>
        {live ? (
          <WaitingLine seed={m.id} startedAt={first ? m.createdAt : (steps[0]?.startedAt ?? m.createdAt)} steps={steps} address={address} reasoning={!!reasoning && !running} />
        ) : (
          <span className="min-w-0 truncate">{doneLabel(steps, secs, dur, stopped === "limit")}</span>
        )}
        {canOpen && <ChevronDown size={14} className={`mr-0.5 ml-auto shrink-0 text-muted transition-transform duration-300 ${open ? "rotate-180" : ""}`} />}
      </button>
      {canOpen && (
        <div className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[var(--ease-standard)] ${open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
          <div className="overflow-hidden">
            <div className="mt-0.5 mb-2 ml-[7px] border-l-2 border-line pl-[15px]">
              {!steps.length ? (
                <ReasoningText reasoning={reasoning} model={model} className="py-0.5" />
              ) : (
                <>
                  {first && reasoning && <ReasoningRow reasoning={reasoning} secs={secs} model={model} />}
                  {steps.map((s) => (
                    <div key={s.id}>
                      {s.narration && <p className="py-1 text-[13.5px] leading-[1.5] text-fg/80">{s.narration}</p>}
                      <StepRow step={s} />
                    </div>
                  ))}
                  {!live &&
                    (stopped ? (
                      <div className="flex min-h-[28px] items-center gap-2 text-[13px] text-warn">
                        <TriangleAlert size={14} className="shrink-0" />
                        {stopped === "limit" ? `Berhenti di batas · ${rounds} putaran` : "Berhenti sebelum menjawab"}
                      </div>
                    ) : (
                      <div className="flex min-h-[28px] items-center gap-2 text-[13px] text-muted">
                        <Check size={14} className="shrink-0 text-ok" />
                        {rounds > 1 ? `Selesai · ${rounds} putaran` : "Selesai"}
                      </div>
                    ))}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
