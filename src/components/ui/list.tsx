import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

// Grup dan baris bergaya pengaturan (docs/DESIGN.md 5).

export function Group({ label, children, hint }: { label?: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <section className="mx-4 mb-2.5">
      {label && <h2 className="mx-1 mb-1.5 text-[12px] font-semibold tracking-[0.02em] text-muted uppercase">{label}</h2>}
      <div className="divide-y divide-line overflow-hidden rounded-md border border-line bg-surface">{children}</div>
      {hint && <p className="mx-1 mt-1.5 text-[12px] leading-[1.45] text-muted">{hint}</p>}
    </section>
  );
}

export function Row({
  label,
  sub,
  value,
  chevron = false,
  onClick,
  children,
}: {
  label: ReactNode;
  sub?: ReactNode;
  value?: ReactNode;
  chevron?: boolean;
  onClick?: () => void;
  children?: ReactNode;
}) {
  const content = (
    <>
      <div className="min-w-0 flex-1">
        <div className="text-[14.5px]">{label}</div>
        {sub && <div className="text-[12px] text-muted">{sub}</div>}
      </div>
      {value !== undefined && <span className="max-w-[45%] shrink-0 truncate text-[13.5px] text-muted">{value}</span>}
      {children}
      {chevron && <ChevronRight size={16} className="shrink-0 text-muted" />}
    </>
  );
  const cls = "flex w-full items-center gap-3 px-3.5 py-2.5 text-left";
  return onClick ? (
    <button type="button" onClick={onClick} className={`${cls} active:bg-surface-2`}>
      {content}
    </button>
  ) : (
    <div className={cls}>{content}</div>
  );
}
