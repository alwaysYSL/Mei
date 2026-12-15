import type { ButtonHTMLAttributes, ReactNode } from "react";

export function Button({ className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      className={`rounded-lg bg-neutral-800 px-3 py-2 text-sm font-medium text-white active:bg-neutral-600 disabled:opacity-40 dark:bg-neutral-200 dark:text-neutral-900 ${className}`}
      {...props}
    />
  );
}

export function Section({ title, children, hint }: { title: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <section className="space-y-2 rounded-xl border border-neutral-200 p-3 dark:border-neutral-800">
      <h2 className="text-sm font-semibold">{title}</h2>
      {hint && <p className="text-xs text-neutral-500">{hint}</p>}
      {children}
    </section>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1 text-xs">
      <span className="text-neutral-500">{label}</span>
      {children}
    </label>
  );
}

export const inputClass =
  "w-full rounded-lg border border-neutral-300 bg-transparent px-2 py-2 text-sm dark:border-neutral-700";

export function Json({ value }: { value: unknown }) {
  if (value === undefined || value === null) return null;
  return (
    <pre className="max-h-72 overflow-auto rounded-lg bg-neutral-100 p-2 text-[11px] leading-snug dark:bg-neutral-900">
      {JSON.stringify(value, null, 2)}
    </pre>
  );
}
