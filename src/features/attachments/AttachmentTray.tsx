import { FileText, LoaderCircle, TriangleAlert, X } from "lucide-react";
import { estimateTokens } from "../../core/context/context-builder";
import { docMeta, type PendingAttachment } from "./process";
import { useObjectUrl } from "./useObjectUrl";

// Baris lampiran yang dipilih, di atas kotak teks composer (docs/BLUEPRINT.md 15.B).


export function AttachmentTray({
  items,
  contextLength,
  onRemove,
}: {
  items: PendingAttachment[];
  /** Batas context model, untuk peringatan dokumen panjang. */
  contextLength: number | null;
  onRemove: (id: string) => void;
}) {
  if (!items.length) return null;
  return (
    <div className="-mx-1 mb-1 flex gap-3 overflow-x-auto px-1 pt-2 pb-1.5">
      {items.map((a) => (a.kind === "image" && a.status !== "error" ? <ImageChip key={a.id} a={a} onRemove={onRemove} /> : <DocChip key={a.id} a={a} contextLength={contextLength} onRemove={onRemove} />))}
    </div>
  );
}

function RemoveButton({ id, name, onRemove }: { id: string; name: string; onRemove: (id: string) => void }) {
  return (
    <button
      type="button"
      aria-label={`Hapus ${name}`}
      onClick={() => onRemove(id)}
      className="absolute -top-1.5 -right-1.5 grid size-6 place-items-center rounded-full border border-line bg-sheet text-fg shadow"
    >
      <X size={13} />
    </button>
  );
}

function ImageChip({ a, onRemove }: { a: PendingAttachment; onRemove: (id: string) => void }) {
  const url = useObjectUrl(a.blob);
  return (
    <div className="anim-pop relative size-14 shrink-0">
      <div className="size-14 overflow-hidden rounded-[12px] border border-line bg-surface-2">
        {url && <img src={url} alt={a.name} className="size-full object-cover" />}
        {a.status === "processing" && (
          <div className="absolute inset-0 grid place-items-center rounded-[12px] bg-black/35">
            <LoaderCircle size={18} className="animate-spin text-white" />
          </div>
        )}
      </div>
      <RemoveButton id={a.id} name={a.name} onRemove={onRemove} />
    </div>
  );
}

function DocChip({ a, contextLength, onRemove }: { a: PendingAttachment; contextLength: number | null; onRemove: (id: string) => void }) {
  const tokens = a.extractedText ? estimateTokens(a.extractedText) : 0;
  const long = contextLength && tokens > contextLength * 0.5;
  const warn = a.status === "error" || a.noText || long;
  const sub =
    a.status === "processing"
      ? "Membaca…"
      : a.status === "error"
        ? a.error
        : a.noText
          ? "Tidak ada teks terbaca (hasil scan?)"
          : long
            ? `Panjang: ±${Math.round(tokens / 1000)} rb token, mungkin dipotong`
            : docMeta(a);
  return (
    <div className={`anim-pop relative flex h-14 w-[190px] shrink-0 items-center gap-2.5 rounded-[12px] border bg-surface-2 px-2.5 ${a.status === "error" ? "border-danger/60" : "border-line"}`}>
      <span className="grid size-9 shrink-0 place-items-center rounded-[9px] bg-surface text-muted">
        {a.status === "processing" ? <LoaderCircle size={17} className="animate-spin" /> : warn ? <TriangleAlert size={17} className="text-warn" /> : <FileText size={17} />}
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate text-[13px] font-medium">{a.name}</span>
        <span className={`block truncate text-[11.5px] ${warn ? "text-warn" : "text-muted"}`}>{sub}</span>
      </span>
      <RemoveButton id={a.id} name={a.name} onRemove={onRemove} />
    </div>
  );
}
