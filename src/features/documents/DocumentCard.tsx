import { Check, Download, Eye, LoaderCircle, Share2, SquareArrowOutUpRight, X } from "lucide-react";
import { lazy, Suspense, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CodeBlock, CodeBlockCopyButton, type CustomRendererProps } from "streamdown/core";
import { HtmlCodeBlock } from "../preview/HtmlCodeBlock";
import { useBackToClose } from "../../components/ui/useBackToClose";
import { db } from "../../core/db/db";
import { saveToDocuments, shareFile } from "../../core/platform/native";
import { useUi } from "../../stores/ui";
import { openAttachment } from "../attachments/open";
import { DocContext } from "./DocContext";
import { docKind, KIND_LABEL, parseDocMeta, revisionName, type DocKind } from "./meta";
import { wordCount } from "./parse";

const DocPaper = lazy(() => import("./DocPaper"));

// Kartu dokumen buatan Mei (docs/BLUEPRINT.md 15.J, mockup v1.2 nomor 7–9). Didaftarkan sebagai
// custom renderer untuk blok ```dokumen. File baru dibuat saat pertama kali disimpan, dibagikan,
// atau dibuka. Untuk edit DOCX, lampiran dengan nama `dasar` menjadi template sehingga format asli
// dipertahankan; file asli tidak pernah ditimpa.

const ICON: Record<DocKind, { label: string; bg: string }> = {
  docx: { label: "DOCX", bg: "bg-[#2b579a]" },
  pdf: { label: "PDF", bg: "bg-[#c43e3e]" },
  md: { label: "MD", bg: "bg-[#555]" },
  txt: { label: "TXT", bg: "bg-[#555]" },
};

const WORDS_PER_PAGE = 350;

function preview(md: string): { title: string; lines: string } {
  const lines = md.split("\n").map((l) => l.trim()).filter(Boolean);
  const title = (lines[0] ?? "").replace(/^#+\s*/, "").replace(/[*_`]/g, "");
  const rest = lines
    .slice(1, 5)
    .map((l) => l.replace(/^#+\s*|^[-*]\s+|[*_`|]/g, ""))
    .join(" · ");
  return { title, lines: rest };
}

async function findBase(conversationId: string | undefined, base: string | null): Promise<Blob | null> {
  if (!conversationId || !base) return null;
  const all = await db.attachments.where("conversationId").equals(conversationId).toArray();
  const hit = all
    .filter((a) => a.name.toLowerCase() === base.toLowerCase() && /\.docx$/i.test(a.name))
    .sort((a, b) => b.createdAt - a.createdAt)[0];
  return hit?.blob ?? null;
}

export function DocumentCard(props: CustomRendererProps) {
  const info = useMemo(() => parseDocMeta(props.meta), [props.meta]);
  // Pengaman: kode (HTML, game, skrip) yang keliru ditaruh di blok dokumen tampil sebagai code block,
  // lengkap dengan tombol Pratinjau untuk HTML.
  if (info.codeLanguage === "html") return <HtmlCodeBlock {...props} language="html" />;
  if (info.codeLanguage) {
    return (
      <CodeBlock code={props.code} language={info.codeLanguage} isIncomplete={props.isIncomplete} lineNumbers={false}>
        <CodeBlockCopyButton />
      </CodeBlock>
    );
  }
  return <DocumentCardInner {...props} />;
}

function DocumentCardInner({ code, meta, isIncomplete }: CustomRendererProps) {
  const ctx = useContext(DocContext);
  const showToast = useUi((s) => s.showToast);
  const info = useMemo(() => parseDocMeta(meta), [meta]);
  const name = revisionName(info.name, info.base);
  const kind = docKind(name);
  const words = wordCount(code);
  const pages = Math.max(1, Math.ceil(words / WORDS_PER_PAGE));
  const peek = preview(code);
  const [busy, setBusy] = useState<"" | "save" | "share" | "open">("");
  // Tombol simpan: "Menyimpan…", lalu "Tersimpan" selama 2 detik (mockup v1.2 nomor 20).
  const [saved, setSaved] = useState(false);
  const savedTimer = useRef<number | null>(null);
  useEffect(() => () => void (savedTimer.current && window.clearTimeout(savedTimer.current)), []);
  const [file, setFile] = useState<{ blob: Blob; mime: string; based: boolean } | null>(null);
  const [viewing, setViewing] = useState(false);

  const make = async () => {
    if (file) return file;
    const base = kind === "docx" ? await findBase(ctx?.conversationId, info.base) : null;
    const { buildDocument } = await import("./build");
    const built = { ...(await buildDocument({ name, content: code, base })), based: !!base };
    setFile(built);
    return built;
  };
  const act = async (what: "save" | "share" | "open") => {
    setBusy(what);
    try {
      const f = await make();
      if (what === "save") {
        showToast(`Tersimpan di ${await saveToDocuments(name, f.blob)}`);
        setSaved(true);
        if (savedTimer.current) window.clearTimeout(savedTimer.current);
        savedTimer.current = window.setTimeout(() => setSaved(false), 2000);
      }
      else if (what === "share") await shareFile(name, f.blob);
      else await openAttachment({ id: `${name.length}${words}`, name, mimeType: f.mime, blob: f.blob });
    } catch (e) {
      showToast(`Gagal: ${String((e as Error)?.message ?? e)}`);
    } finally {
      setBusy("");
    }
  };

  const icon = ICON[kind];
  return (
    <div className="mei-embed my-2.5 overflow-hidden rounded-[18px] border border-line bg-surface">
      <div className="flex items-center gap-3 px-3.5 pt-3 pb-2.5">
        <span className={`grid h-[50px] w-[42px] shrink-0 place-items-center rounded-[8px] text-[10px] font-extrabold tracking-[0.04em] text-white ${icon.bg}`}>{icon.label}</span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14.5px] font-semibold">{name}</div>
          <div className="text-[12px] text-muted">
            {isIncomplete ? `Menulis… ${words.toLocaleString("id-ID")} kata` : `${KIND_LABEL[kind]} · ${kind === "docx" || kind === "pdf" ? `±${pages} halaman · ` : ""}${words.toLocaleString("id-ID")} kata`}
            {info.base && !isIncomplete && " · file asli tidak diubah"}
          </div>
          {info.base && kind === "docx" && (
            <span className="mt-1.5 inline-flex max-w-full items-center gap-1 rounded-pill bg-ok/10 py-[3px] pr-2.5 pl-2 text-[11.5px] text-ok">
              <Check size={12} className="shrink-0" />
              <span className="truncate">Mengikuti format {info.base}</span>
            </span>
          )}
        </div>
      </div>
      {info.changes.length > 0 ? (
        <div className="mx-3.5 text-[13px] leading-[1.5]">
          <div className="mb-1 text-[11.5px] font-semibold tracking-[0.06em] text-muted uppercase">Yang diubah</div>
          <ul className="ml-4 list-disc">
            {info.changes.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="relative mx-3.5 max-h-[88px] overflow-hidden rounded-[12px] bg-surface-2 px-3 py-2.5 text-[12.5px] leading-[1.5] text-muted">
          <b className="text-[13px] text-fg">{peek.title}</b>
          {peek.lines && <div className="line-clamp-2">{peek.lines}</div>}
        </div>
      )}
      <div className="flex gap-1.5 px-3.5 py-3">
        <button
          type="button"
          disabled={isIncomplete}
          onClick={() => setViewing(true)}
          className="ripple flex items-center gap-1.5 rounded-pill bg-ac-card px-3 py-2 text-[13px] font-semibold text-on-ac-card disabled:opacity-40"
        >
          <Eye size={15} /> Lihat
        </button>
        <SaveButton busy={busy === "save"} saved={saved} disabled={isIncomplete || (!!busy && busy !== "save")} onClick={() => void act("save")} />
        <button
          type="button"
          aria-label="Bagikan"
          disabled={isIncomplete || !!busy}
          onClick={() => void act("share")}
          className="ripple grid size-9 place-items-center rounded-full border border-line disabled:opacity-40"
        >
          {busy === "share" ? <LoaderCircle size={15} className="animate-spin" /> : <Share2 size={15} />}
        </button>
        <button
          type="button"
          aria-label="Buka"
          disabled={isIncomplete || !!busy}
          onClick={() => void act("open")}
          className="ripple grid size-9 place-items-center rounded-full border border-line disabled:opacity-40"
        >
          {busy === "open" ? <LoaderCircle size={15} className="animate-spin" /> : <SquareArrowOutUpRight size={15} />}
        </button>
      </div>
      {viewing && (
        <DocumentViewer
          name={name}
          kind={kind}
          content={code}
          pages={pages}
          saving={busy === "save"}
          saved={saved}
          onClose={() => setViewing(false)}
          onSave={() => void act("save")}
          onOpen={() => void act("open")}
        />
      )}
    </div>
  );
}

/** Tampilan dokumen di dalam Mei (mockup v1.2 nomor 9). Tidak tertutup status bar. */
function DocumentViewer({
  name,
  kind,
  content,
  pages,
  saving,
  saved,
  onClose,
  onSave,
  onOpen,
}: {
  name: string;
  kind: DocKind;
  content: string;
  pages: number;
  saving: boolean;
  saved: boolean;
  onClose: () => void;
  onSave: () => void;
  onOpen: () => void;
}) {
  useBackToClose(true, onClose);
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={name} className="anim-fade pt-safe pb-safe fixed inset-0 z-70 flex flex-col bg-bg text-fg">
      <div className="flex h-14 shrink-0 items-center gap-1 px-2">
        <button type="button" aria-label="Tutup" onClick={onClose} className="ripple grid size-10 place-items-center rounded-xl">
          <X size={22} />
        </button>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="truncate text-[15px] font-semibold">{name}</div>
          <div className="text-[11.5px] text-muted">{kind === "docx" || kind === "pdf" ? `±${pages} halaman` : KIND_LABEL[kind]}</div>
        </div>
      </div>
      <div className="mx-3 min-h-0 flex-1 overflow-y-auto rounded-[6px] bg-white px-6 py-7 text-[#1a1a1a]">
        {kind === "txt" ? (
          <pre className="font-mono text-[12.5px] whitespace-pre-wrap">{content}</pre>
        ) : (
          <Suspense fallback={<p className="text-[13px] text-[#737373]">Menyiapkan tampilan…</p>}>
            <DocPaper content={content} />
          </Suspense>
        )}
      </div>
      <div className="flex shrink-0 gap-1.5 p-3">
        <SaveButton wide busy={saving} saved={saved} onClick={onSave} />
        <button type="button" onClick={onOpen} className="ripple flex flex-1 items-center justify-center gap-1.5 rounded-pill border border-line py-2.5 text-[13.5px]">
          <SquareArrowOutUpRight size={15} /> {kind === "docx" ? "Buka di Word" : kind === "pdf" ? "Buka PDF" : "Buka"}
        </button>
      </div>
    </div>,
    document.body,
  );
}

function SaveButton({ busy, saved, disabled = false, wide = false, onClick }: { busy: boolean; saved: boolean; disabled?: boolean; wide?: boolean; onClick: () => void }) {
  const tone = saved ? "border-transparent bg-ok/15 font-semibold text-ok" : wide ? "border-transparent bg-ac-card font-semibold text-on-ac-card" : "border-line";
  return (
    <button
      type="button"
      disabled={disabled || busy}
      onClick={onClick}
      aria-live="polite"
      className={`ripple flex items-center justify-center gap-1.5 rounded-pill border transition-colors duration-200 disabled:opacity-70 ${wide ? "flex-1 py-2.5 text-[13.5px]" : "px-3 py-2 text-[13px]"} ${tone}`}
    >
      {busy ? <LoaderCircle size={15} className="animate-spin" /> : saved ? <Check size={15} /> : <Download size={15} />}
      {busy ? "Menyimpan…" : saved ? "Tersimpan" : "Simpan ke HP"}
    </button>
  );
}
