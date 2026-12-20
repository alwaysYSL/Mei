import { haptic } from "../../core/platform/native";
import type { ButtonHTMLAttributes, ReactNode } from "react";

export function IconButton({ label, className = "", children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`ripple grid size-10 shrink-0 place-items-center rounded-xl text-fg disabled:opacity-40 ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function Button({
  variant = "secondary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "danger" }) {
  const styles = {
    primary: "bg-ac-ctrl text-on-ac-ctrl border-transparent",
    secondary: "bg-surface text-fg border-line",
    danger: "bg-danger text-white border-transparent",
  }[variant];
  return (
    <button
      type="button"
      className={`ripple press rounded-pill border px-4 py-2.5 text-[14px] font-medium disabled:opacity-40 ${styles} ${className}`}
      {...props}
    />
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => {
        haptic.tap();
        onChange(!checked);
      }}
      className={`relative h-[26px] w-[44px] shrink-0 rounded-full ${checked ? "bg-ac-ctrl" : "bg-surface-2"}`}
    >
      <span
        className={`absolute top-[3px] left-[3px] size-5 rounded-full transition-transform duration-200 ease-[var(--ease-standard)] ${checked ? "translate-x-[18px] bg-on-ac-ctrl" : "bg-muted/70"}`}
      />
    </button>
  );
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
  full = false,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
  /** Selebar kartu, pilihan sama lebar. */
  full?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={`flex shrink-0 gap-0.5 rounded-full bg-surface-2 p-[3px] ${full ? "w-full" : ""}`}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={`rounded-full px-3 text-[13px] whitespace-nowrap ${full ? "flex-1 py-2" : "py-1"} ${o.value === value ? "bg-ac-ctrl font-semibold text-on-ac-ctrl" : "font-medium text-muted"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Badge({ children, solid = false }: { children: ReactNode; solid?: boolean }) {
  return (
    <span
      className={`rounded-full px-[7px] py-[2px] text-[10.5px] font-semibold uppercase tracking-[0.03em] ${solid ? "bg-ac-model text-on-ac-model" : "bg-surface-2 text-muted"}`}
    >
      {children}
    </span>
  );
}
