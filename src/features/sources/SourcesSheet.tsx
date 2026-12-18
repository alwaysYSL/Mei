import { Plus } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Sheet } from "../../components/ui/overlay";
import { useLongPress } from "../../components/ui/useLongPress";
import type { FileInfo, Source } from "../../core/db/types";
import { copyText, haptic, openExternal } from "../../core/platform/native";
import { mimeOf, Phone, readPhoneFile } from "../../core/platform/phone";
import { openFile } from "../../core/platform/mei-system";
import { useUi } from "../../stores/ui";
import { attachFiles } from "../attachments/attach";
import { fileBadge, fmtBytes, fmtDate } from "../phone/format";
import { toRel } from "../phone/paths";
import { domainOf } from "../tools/domain";
import { SiteIcon, SiteIcons } from "./SiteIcon";
import { citedNumbers } from "./cited";

// Bottom sheet daftar (v1.7, mockup alur nomor 2 dan 12), dipasang sekali di AppShell:
// - Sumber jawaban: yang dikutip di atas (dengan nomor kutipannya), lalu yang hanya dibaca.
//   Ketuk = buka situs, tekan lama = salin link.
// - Semua file hasil find_files ("Lihat semua file" di kartu ringkasan): ketuk = buka, + = lampirkan.

function split(sources: Source[], text: string) {
  const cited = citedNumbers(text);
  return { cited: sources.filter((s) => cited.has(s.n)), other: sources.filter((s) => !cited.has(s.n)) };
}

/** Ikon situs + "Sumber" di baris aksi jawaban. */
export function SourcesPill({ sources, text }: { sources: Source[]; text: string }) {
  const open = useUi((s) => s.openListSheet);
  const urls = useMemo(() => {
    const { cited, other } = split(sources, text);
    return [...cited, ...other].map((s) => s.url);
  }, [sources, text]);
  if (!sources.length) return null;
  return (
    <button
      type="button"
      onClick={() => {
        haptic.tap();
        open({ kind: "sources", sources, text });
      }}
      className="ripple flex h-9 shrink-0 items-center gap-2 rounded-pill py-1 pr-3 pl-1 text-[13px] text-muted"
      aria-label={`Sumber, ${sources.length}`}
    >
      <SiteIcons urls={urls} size={22} />
      Sumber
    </button>
  );
}

function SourceRow({ s, numbered }: { s: Source; numbered: boolean }) {
  const showToast = useUi((st) => st.showToast);
  const press = useLongPress(() => {
    void copyText(s.url).then((ok) => showToast(ok ? "Link tersalin" : "Gagal menyalin"));
  });
  return (
    <button
      type="button"
      {...press.handlers}
      onClick={() => {
        if (!press.fired()) void openExternal(s.url);
      }}
      className="ripple flex w-full items-start gap-3 border-t border-line py-3 text-left select-none first:border-t-0"
    >
      <SiteIcon url={s.url} size={32} />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-[14px] leading-snug font-semibold">{s.title}</span>
        <span className="mt-0.5 block truncate text-[12px] text-muted">{domainOf(s.url)}</span>
        {s.snippet && <span className="mt-1 line-clamp-2 text-[12.5px] leading-[1.45] text-muted">{s.snippet}</span>}
      </span>
      {numbered && <span className="grid h-[18px] min-w-[18px] shrink-0 place-items-center rounded-[6px] bg-surface-2 px-1 text-[10.5px] font-bold text-muted">{s.n}</span>}
    </button>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-3 first:mt-0">
      <div className="pb-1 text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">{title}</div>
      {children}
    </div>
  );
}

function SourceList({ sources, text }: { sources: Source[]; text: string }) {
  const { cited, other } = split(sources, text);
  return (
    <>
      {cited.length > 0 && (
        <Section title="Dikutip">
          {cited.map((s) => (
            <SourceRow key={s.n} s={s} numbered />
          ))}
        </Section>
      )}
      {other.length > 0 && (
        <Section title={cited.length ? "Juga dibaca" : "Dibaca"}>
          {other.map((s) => (
            <SourceRow key={s.n} s={s} numbered={false} />
          ))}
        </Section>
      )}
    </>
  );
}

const FILE_LIMIT = 300;

function FileList({ query, total, draftKey }: { query: Record<string, unknown>; total: number; draftKey: string }) {
  const showToast = useUi((s) => s.showToast);
  const [files, setFiles] = useState<FileInfo[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    Phone.searchFiles({ ...query, limit: FILE_LIMIT })
      .then((r) => alive && setFiles(r.files.map((f) => ({ path: f.path, name: f.name, size: f.size, modified: f.modified }))))
      .catch((e) => alive && setError(String((e as Error)?.message ?? e)));
    return () => {
      alive = false;
    };
  }, [query]);
  const fail = (e: unknown) => showToast(String((e as Error)?.message ?? e));
  if (error) return <p className="text-[13.5px] text-muted">{error}</p>;
  if (!files) return <p className="text-[13.5px] text-muted">Memuat…</p>;
  return (
    <>
      {files.map((f) => {
        const b = fileBadge(f.name);
        return (
          <div key={f.path} className="flex items-center gap-2.5 border-t border-line first:border-t-0">
            <button type="button" className="ripple flex min-w-0 flex-1 items-center gap-2.5 py-2 text-left" onClick={() => void openFile(f.path, mimeOf(f.name)).catch(fail)}>
              <span className="grid h-8 w-7 shrink-0 place-items-center rounded-[6px] text-[7px] font-extrabold text-white" style={{ background: b.color }}>
                {b.label}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] font-semibold">{f.name}</span>
                <span className="block truncate text-[11px] text-muted">
                  {fmtDate(f.modified)} · {toRel(f.path).split("/").slice(0, -1).join("/") || "penyimpanan utama"}
                </span>
              </span>
              <span className="shrink-0 text-[12px] text-muted tabular-nums">{fmtBytes(f.size)}</span>
            </button>
            <button
              type="button"
              aria-label="Lampirkan"
              className="ripple grid size-9 shrink-0 place-items-center rounded-full text-muted"
              onClick={() => {
                haptic.tap();
                void readPhoneFile(f.path, f.name)
                  .then((file) => showToast(attachFiles(draftKey, [file]) ? "Lampiran sudah penuh" : "Dilampirkan ke pesan berikutnya"))
                  .catch(fail);
              }}
            >
              <Plus size={17} />
            </button>
          </div>
        );
      })}
      {total > files.length && <p className="pt-3 text-[12px] text-muted">{`Menampilkan ${files.length.toLocaleString("id-ID")} dari ${total.toLocaleString("id-ID")} file.`}</p>}
    </>
  );
}

export function ListSheetHost() {
  const sheet = useUi((s) => s.listSheet);
  const open = useUi((s) => s.listSheetOpen);
  const close = useUi((s) => s.closeListSheet);
  const title = !sheet ? "" : sheet.kind === "sources" ? `Sumber · ${sheet.sources.length}` : sheet.title;
  const many = !!sheet && (sheet.kind === "files" || sheet.sources.length > 5);
  return (
    <Sheet open={open && !!sheet} onClose={close} title={title} tall={many}>
      <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
        {sheet?.kind === "sources" && <SourceList sources={sheet.sources} text={sheet.text} />}
        {sheet?.kind === "files" && <FileList key={JSON.stringify(sheet.query)} query={sheet.query} total={sheet.total} draftKey={sheet.draftKey} />}
      </div>
    </Sheet>
  );
}
