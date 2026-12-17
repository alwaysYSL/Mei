import { FileText, TriangleAlert, X } from "lucide-react";
import { useState } from "react";
import { createPortal } from "react-dom";
import { useBackToClose } from "../../components/ui/useBackToClose";
import type { Attachment } from "../../core/db/types";
import { useUi } from "../../stores/ui";
import { openAttachment } from "./open";
import { docMeta } from "./process";
import { useObjectUrl } from "./useObjectUrl";

// Lampiran di atas gelembung pesan pengguna (docs/BLUEPRINT.md 15.B).
// Gambar: satu gambar tampil lebar, beberapa gambar dalam grid. Dokumen: chip yang membuka file.

export function MessageAttachments({ items }: { items: Attachment[] }) {
  const images = items.filter((a) => a.kind === "image");
  const docs = items.filter((a) => a.kind === "document");
  const [full, setFull] = useState<Attachment | null>(null);
  return (
    <div className="mb-1.5 flex max-w-[82%] flex-col items-end gap-1.5">
      {images.length > 0 && (
        <div className={images.length === 1 ? "" : "grid grid-cols-2 gap-1.5"}>
          {images.map((a) => (
            <Thumb key={a.id} a={a} single={images.length === 1} onOpen={() => setFull(a)} />
          ))}
        </div>
      )}
      {docs.map((a) => (
        <DocCard key={a.id} a={a} />
      ))}
      {full && <FullImage a={full} onClose={() => setFull(null)} />}
    </div>
  );
}

function Thumb({ a, single, onOpen }: { a: Attachment; single: boolean; onOpen: () => void }) {
  const url = useObjectUrl(a.blob);
  const ratio = a.width && a.height ? a.width / a.height : 1;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Lihat ${a.name}`}
      className={`block overflow-hidden rounded-[16px] border border-line bg-surface-2 ${single ? "max-h-[280px] w-[min(240px,62vw)]" : "size-[min(120px,34vw)]"}`}
      style={single ? { aspectRatio: String(Math.min(Math.max(ratio, 0.6), 1.8)) } : undefined}
    >
      {url && <img src={url} alt={a.name} className="size-full object-cover" />}
    </button>
  );
}

function DocCard({ a }: { a: Attachment }) {
  const showToast = useUi((s) => s.showToast);
  return (
    <button
      type="button"
      onClick={() => void openAttachment(a).catch((e) => showToast(String((e as Error)?.message ?? e)))}
      className="ripple flex w-[min(240px,62vw)] items-center gap-2.5 rounded-[14px] border border-line bg-surface px-2.5 py-2 text-left"
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-[9px] bg-surface-2 text-muted">
        {a.noText ? <TriangleAlert size={17} className="text-warn" /> : <FileText size={17} />}
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate text-[13px] font-medium">{a.name}</span>
        <span className={`block truncate text-[11.5px] ${a.noText ? "text-warn" : "text-muted"}`}>
          {a.noText ? "Tidak ada teks terbaca" : docMeta(a)}
        </span>
      </span>
    </button>
  );
}

function FullImage({ a, onClose }: { a: Attachment; onClose: () => void }) {
  useBackToClose(true, onClose);
  const url = useObjectUrl(a.blob);
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={a.name} className="anim-fade pt-safe pb-safe fixed inset-0 z-70 flex flex-col bg-black/95" onClick={onClose}>
      <div className="flex h-14 items-center justify-between px-3 text-white">
        <span className="truncate px-2 text-[13px] opacity-80">{a.name}</span>
        <button type="button" aria-label="Tutup" className="grid size-10 place-items-center rounded-xl">
          <X size={22} />
        </button>
      </div>
      {url && <img src={url} alt={a.name} className="min-h-0 flex-1 object-contain" />}
    </div>,
    document.body,
  );
}
