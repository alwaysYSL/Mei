import { Bell, Brain, Calendar, ChevronDown, FilePen, Eye, FileText, Folder, FolderCog, Globe, HardDrive, History, Image, LoaderCircle, Search, Trash2, TriangleAlert, User, type LucideIcon } from "lucide-react";
import { createElement, useState } from "react";
import type { ToolStep } from "../../../core/db/types";
import { domainOf } from "../../tools/domain";
import { stepTitle } from "../../tools/registry";

// Langkah alat (docs/BLUEPRINT.md 15.D, mockup v1.2 nomor 16 dan 18). Perilakunya sama dengan baris
// Berpikir: satu baris utama yang tetap di tempat, diketuk untuk membuka atau menutup daftar langkah
// dengan animasi halus. Alat HP (v1.3) memakai baris yang sama dengan ikon dan label sesuai alatnya.

/** Dua huruf dari domain, sebagai pengganti favicon (tanpa memuat apa pun dari situs itu). */
export function Initials({ url, className = "" }: { url: string; className?: string }) {
  const d = domainOf(url).split(".")[0] ?? "";
  return (
    <span className={`inline-grid size-[18px] shrink-0 place-items-center rounded-[5px] bg-surface-2 text-[8.5px] font-bold text-muted uppercase ${className}`}>
      {d.slice(0, 2)}
    </span>
  );
}

const isWeb = (name: string) => name === "web_search" || name === "fetch_page";

function iconFor(name: string): LucideIcon {
  if (name === "web_search") return Search;
  if (name === "fetch_page") return Globe;
  if (name === "read_file") return FileText;
  if (name === "find_files" || name === "list_folder") return Folder;
  if (name === "analyze_storage") return HardDrive;
  if (name === "search_photos") return Image;
  if (name === "view_photos") return Eye;
  if (name.endsWith("_event") || name === "list_events") return Calendar;
  if (name === "list_trash" || name === "restore_from_trash") return Trash2;
  if (name === "list_actions") return History;
  if (name === "remember" || name === "forget" || name === "recall") return Brain;
  if (name === "write_file" || name === "edit_file") return FilePen;
  if (name.endsWith("_reminder") || name === "list_reminders") return Bell;
  if (name === "search_contacts") return User;
  return FolderCog;
}

function StepIcon({ name, size, className }: { name: string; size: number; className?: string }) {
  return createElement(iconFor(name), { size, className });
}

function StepRow({ step }: { step: ToolStep }) {
  const [open, setOpen] = useState(false);
  const { verb, object } = stepTitle(step);
  const hasResults = step.name === "web_search" && !!step.results?.length;
  return (
    <div>
      <button
        type="button"
        disabled={!hasResults}
        onClick={() => setOpen(!open)}
        className={`flex h-[28px] w-full items-center gap-2 text-left text-[13px] ${step.status === "running" ? "text-fg" : "text-muted"}`}
      >
        {step.status === "running" ? (
          <LoaderCircle size={14} className="shrink-0 animate-spin" />
        ) : step.status === "error" ? (
          <TriangleAlert size={14} className="shrink-0 text-warn" />
        ) : (
          <StepIcon name={step.name} size={14} className="shrink-0" />
        )}
        <span className="shrink-0">{verb}</span>
        {object && <span className="min-w-0 truncate font-medium text-fg">{object}</span>}
        {step.status !== "running" && step.summary && <span className="shrink-0">· {step.summary}</span>}
        {step.status === "running" && step.progress && <span className="min-w-0 truncate">· {step.progress}</span>}
        {hasResults && <ChevronDown size={14} className={`mr-0.5 ml-auto shrink-0 transition-transform duration-300 ${open ? "rotate-180" : ""}`} />}
      </button>
      <div className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[var(--ease-standard)] ${open && step.results ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
        <div className="overflow-hidden">
          <div className="my-1 ml-[7px] flex flex-col gap-2 border-l-2 border-line pl-3">
            {step.results?.map((r) => (
              <div key={r.url} className="text-[13px] leading-snug">
                <span className="line-clamp-2">{r.title}</span>
                <span className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-muted">
                  <Initials url={r.url} className="size-[14px] text-[7px]" />
                  {domainOf(r.url)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Label baris utama untuk langkah yang bukan (hanya) internet. */
function mixedLabel(steps: ToolStep[], live: boolean): string {
  const running = steps.find((s) => s.status === "running");
  if (live && running) {
    const { verb, object } = stepTitle(running);
    return running.approval?.status === "pending" ? "Menunggu persetujuanmu…" : `${verb}${object ? ` ${object}` : ""}…`;
  }
  const verbs = [...new Set(steps.map((s) => (isWeb(s.name) ? "Mencari di web" : stepTitle(s).verb)))];
  if (steps.length === 1) return `${verbs[0]}${steps[0].summary ? ` · ${steps[0].summary}` : ""}`;
  const head = verbs.length > 2 ? `${verbs[0]}, ${verbs[1].toLowerCase()}, …` : verbs.map((v, i) => (i ? v.toLowerCase() : v)).join(", ");
  return `${head} · ${steps.length} langkah`;
}

export function ToolSteps({ steps, answering }: { steps: ToolStep[]; answering: boolean }) {
  const [open, setOpen] = useState<boolean | null>(null);
  if (!steps.length) return null;
  const running = steps.some((s) => s.status === "running");
  // Tertutup sampai diketuk: selama riset, kalimat di baris Mei sudah menyebut langkah yang berjalan.
  const expanded = open ?? false;
  const web = steps.every((s) => isWeb(s.name));
  const pages = steps.filter((s) => s.name === "fetch_page" && s.status === "done");
  const searches = steps.filter((s) => s.name === "web_search");
  const urls = web ? [...new Set([...pages.map((s) => String(s.args.url ?? "")), ...searches.flatMap((s) => (s.results ?? []).map((r) => r.url))])].filter(Boolean) : [];
  const results = searches.reduce((n, s) => n + (s.results?.length ?? 0), 0);
  const label = !web
    ? mixedLabel(steps, running && !answering)
    : running && !answering
      ? "Mencari di web…"
      : pages.length
        ? `Mencari dan membaca ${pages.length} sumber`
        : `Mencari di web · ${results} hasil`;

  return (
    <div className="mb-1">
      <button
        type="button"
        onClick={() => setOpen(!expanded)}
        aria-expanded={expanded}
        className={`flex h-[30px] w-full items-center gap-2 text-left text-[13px] ${expanded ? "text-fg" : "text-muted"}`}
      >
        <span className="grid w-[18px] shrink-0 place-items-center">
          {web ? <Globe size={15} /> : <StepIcon name={steps[0].name} size={15} />}
        </span>
        <span className="min-w-0 truncate">{label}</span>
        {!expanded && (
          <span className="flex shrink-0">
            {urls.slice(0, 3).map((u, i) => (
              <Initials key={u} url={u} className={i ? "-ml-1.5 ring-2 ring-bg" : "ring-2 ring-bg"} />
            ))}
          </span>
        )}
        <ChevronDown size={14} className={`mr-0.5 ml-auto shrink-0 transition-transform duration-300 ${expanded ? "rotate-180" : ""}`} />
      </button>
      <div className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[var(--ease-standard)] ${expanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
        <div className="overflow-hidden">
          <div className="mt-0.5 mb-1.5 ml-[7px] border-l-2 border-line pl-[17px]">
            {steps.map((s) => (
              <StepRow key={s.id} step={s} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
