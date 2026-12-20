import type { ReactNode } from "react";
import { Search as SearchIcon } from "lucide-react";
import { haptic } from "../../core/platform/native";

// Komponen pengaturan (v1.9, mockup "Pengaturan baru"; docs/DESIGN.md 5). Kartu tanpa garis tepi,
// baris ikon + judul + nilai singkat, judul bagian kecil abu-abu. Penjelasan hanya di catatan di bawah
// kartu, maksimal satu kalimat.

/** Bagian: judul kecil, kartu berisi baris, dan catatan opsional di bawahnya. */
export function Group({ label, children, hint, className = "" }: { label?: string; children: ReactNode; hint?: ReactNode; className?: string }) {
  return (
    <section className={`mx-4 mb-3 ${className}`}>
      {label && <h2 className="mx-1.5 mt-5 mb-2 text-[13.5px] font-medium text-muted">{label}</h2>}
      <div className="divide-y divide-line overflow-hidden rounded-[20px] bg-surface">{children}</div>
      {hint && <p className="mx-1.5 mt-2 text-[12.5px] leading-[1.5] text-muted">{hint}</p>}
    </section>
  );
}

/** Judul bagian tanpa kartu (untuk ubin, kisi, atau kartu angka). */
export function Section({ label, children, hint, className = "" }: { label?: string; children: ReactNode; hint?: ReactNode; className?: string }) {
  return (
    <section className={`mx-4 mb-3 ${className}`}>
      {label && <h2 className="mx-1.5 mt-5 mb-2 text-[13.5px] font-medium text-muted">{label}</h2>}
      {children}
      {hint && <p className="mx-1.5 mt-2 text-[12.5px] leading-[1.5] text-muted">{hint}</p>}
    </section>
  );
}

export function Row({
  icon,
  label,
  sub,
  value,
  onClick,
  danger = false,
  children,
}: {
  /** Ikon 20 px di kiri (lucide, ukuran 20). */
  icon?: ReactNode;
  label: ReactNode;
  /** Nilai atau keterangan singkat di bawah judul. */
  sub?: ReactNode;
  /** Nilai singkat di kanan. */
  value?: ReactNode;
  onClick?: () => void;
  danger?: boolean;
  children?: ReactNode;
}) {
  const content = (
    <>
      {icon && <span className={`grid min-w-[22px] shrink-0 place-items-center ${danger ? "text-danger" : "text-muted"}`}>{icon}</span>}
      <div className="min-w-0 flex-1">
        <div className={`text-[15.5px] leading-snug font-medium ${danger ? "text-danger" : ""}`}>{label}</div>
        {sub && <div className="mt-0.5 text-[13px] leading-snug text-muted">{sub}</div>}
      </div>
      {value !== undefined && <span className="max-w-[45%] shrink-0 truncate text-[14px] text-muted">{value}</span>}
      {children}
    </>
  );
  const cls = "flex min-h-[60px] w-full items-center gap-4 px-[18px] py-2.5 text-left";
  return onClick ? (
    <button type="button" onClick={onClick} className={`${cls} ripple`}>
      {content}
    </button>
  ) : (
    <div className={cls}>{content}</div>
  );
}

/** Pilihan sebagai ubin ikon (tema, persona, penyedia). Ubin terpilih menjadi pil terang. */
export function ChoiceTiles<T extends string | number>({
  value,
  options,
  onChange,
  label,
  tall = false,
}: {
  value: T;
  options: { value: T; label: string; icon: ReactNode }[];
  onChange: (v: T) => void;
  label: string;
  tall?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={`grid gap-2 ${options.length === 2 ? "grid-cols-2" : "grid-cols-3"}`}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => {
              haptic.tap();
              onChange(o.value);
            }}
            className="flex flex-col items-center gap-2.5"
          >
            <span
              className={`grid w-full place-items-center ${tall ? "h-[92px]" : "h-[76px]"} ${
                on ? "rounded-[40px] bg-ac-ctrl text-on-ac-ctrl" : "rounded-[20px] bg-surface text-muted"
              }`}
            >
              {o.icon}
            </span>
            <span className={`text-[14.5px] ${on ? "font-semibold text-fg" : "text-muted"}`}>{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Kartu angka (Data, Ingatan, Sampah). */
export function StatCards({ items }: { items: { value: ReactNode; label: string }[] }) {
  return (
    <div className={`grid gap-2.5 ${items.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
      {items.map((it) => (
        <div key={it.label} className="min-w-0 rounded-[20px] bg-surface px-4 py-3.5">
          <div className="truncate text-[22px] leading-tight font-bold tracking-[-0.01em]">{it.value}</div>
          <div className="mt-0.5 truncate text-[12.5px] text-muted">{it.label}</div>
        </div>
      ))}
    </div>
  );
}

/** Ubin di kisi 2 kolom: ikon dan kontrol di atas, judul dan status di bawah (Akses HP). */
export function StatusTile({ icon, label, sub, control, warn = false }: { icon: ReactNode; label: string; sub: string; control?: ReactNode; warn?: boolean }) {
  return (
    <div className="flex min-h-[104px] flex-col justify-between gap-3.5 rounded-[20px] bg-surface px-3.5 pt-3.5 pb-3">
      <div className="flex h-7 items-center justify-between text-muted">
        {icon}
        {control}
      </div>
      <div>
        <div className="text-[15px] font-semibold">{label}</div>
        <div className={`mt-0.5 truncate text-[12.5px] ${warn ? "text-warn" : "text-muted"}`}>{sub}</div>
      </div>
    </div>
  );
}

/** Bilah kemajuan tipis. */
export function Progress({ value, className = "" }: { value: number; className?: string }) {
  return (
    <div className={`h-1.5 overflow-hidden rounded-[3px] bg-surface-2 ${className}`}>
      <i className="block h-full origin-left rounded-[3px] bg-ac-ctrl transition-transform duration-500" style={{ transform: `scaleX(${Math.max(0, Math.min(1, value))})` }} />
    </div>
  );
}

/** Baris chip pilihan yang bisa digeser ke samping (provider, kategori ingatan). */
export function Chips<T extends string>({
  value,
  options,
  onChange,
  label,
  className = "",
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={`flex gap-2 overflow-x-auto px-4 ${className}`}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => {
              haptic.tap();
              onChange(o.value);
            }}
            className={`shrink-0 rounded-full px-3.5 py-2 text-[14px] whitespace-nowrap ${on ? "bg-ac-ctrl font-semibold text-on-ac-ctrl" : "bg-surface text-muted"}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Kotak cari bulat (Model, sheet pilih model). */
export function SearchField({ value, onChange, placeholder, className = "" }: { value: string; onChange: (v: string) => void; placeholder: string; className?: string }) {
  return (
    <label className={`flex h-12 items-center gap-3 rounded-full bg-surface px-[18px] text-muted ${className}`}>
      <SearchIcon size={18} />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        type="search"
        className="min-w-0 flex-1 bg-transparent text-[15px] text-fg outline-none placeholder:text-muted"
        placeholder={placeholder}
      />
    </label>
  );
}

/** Kartu isian: label kecil di atas, nilai di bawahnya (Provider, Internet). */
export function FieldCard({ label, hint, children, className = "" }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={`mx-4 mb-2.5 ${className}`}>
      <label className="block rounded-[20px] bg-surface px-[18px] pt-2.5 pb-3 focus-within:ring-1 focus-within:ring-fg/30">
        <span className="mb-0.5 block text-[12.5px] text-muted">{label}</span>
        {children}
      </label>
      {hint && <p className="mx-1.5 mt-1.5 text-[12.5px] leading-[1.45] text-muted">{hint}</p>}
    </div>
  );
}
