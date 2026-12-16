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
    primary: "bg-fg text-on-accent border-transparent",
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
      className={`relative h-[25px] w-[42px] shrink-0 rounded-full border transition-colors ${checked ? "border-fg bg-fg" : "border-line bg-surface-2"}`}
    >
      <span
        className={`absolute top-[2px] size-[19px] rounded-full transition-all duration-200 ease-[var(--ease-standard)] ${checked ? "left-[19px] bg-bg" : "left-[2px] bg-muted"}`}
      />
    </button>
  );
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex shrink-0 gap-0.5 rounded-full bg-surface-2 p-[3px]">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={`rounded-full px-3 py-1 text-[12.5px] transition-colors duration-200 ${o.value === value ? "bg-bg font-semibold text-fg" : "font-medium text-muted"}`}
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
      className={`rounded-full px-[7px] py-[2px] text-[10.5px] font-semibold uppercase tracking-[0.03em] ${solid ? "bg-fg text-bg" : "bg-surface-2 text-muted"}`}
    >
      {children}
    </span>
  );
}
