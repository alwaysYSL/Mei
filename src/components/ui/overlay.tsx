import type { ReactNode } from "react";
import { useBackToClose } from "./useBackToClose";

export function Scrim({ onClick }: { onClick: () => void }) {
  return <div className="anim-fade absolute inset-0 z-30 bg-scrim" onClick={onClick} aria-hidden="true" />;
}

/** Bottom sheet (docs/DESIGN.md 5: pemilih model, aksi chat). */
export function Sheet({
  open,
  onClose,
  title,
  children,
  tall = false,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  tall?: boolean;
}) {
  useBackToClose(open, onClose);
  if (!open) return null;
  return (
    <>
      <Scrim onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`anim-sheet pb-safe absolute inset-x-0 bottom-0 z-40 flex flex-col rounded-t-sheet bg-sheet px-[18px] pt-2.5 ${tall ? "h-[76%]" : "max-h-[85%]"}`}
      >
        <div className="mx-auto mb-3.5 h-1 w-10 shrink-0 rounded-full bg-fg/25" />
        {title && <h2 className="mb-3 text-[17px] font-semibold">{title}</h2>}
        <div className="flex min-h-0 flex-1 flex-col pb-4">{children}</div>
      </div>
    </>
  );
}

/** Dialog kecil di tengah layar untuk input satu baris atau konfirmasi. */
export function Dialog({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  useBackToClose(open, onClose);
  if (!open) return null;
  return (
    <>
      <Scrim onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label={title} className="anim-fade absolute inset-x-6 top-[28%] z-40 rounded-md border border-line bg-sheet p-5">
        <h2 className="mb-3 text-base font-semibold">{title}</h2>
        {children}
      </div>
    </>
  );
}
