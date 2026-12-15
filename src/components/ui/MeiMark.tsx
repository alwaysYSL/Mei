// Tanda Mei: lingkaran bergaris tebal dengan titik penuh di tengah (docs/DESIGN.md 5).

export function MeiMark({ size = 44, active = false, className = "" }: { size?: number; active?: boolean; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 52 52" className={className} aria-hidden="true">
      <circle cx="26" cy="26" r="23" fill="none" stroke="currentColor" strokeWidth="3" />
      <circle cx="26" cy="26" r="10" fill="currentColor" className={active ? "mei-pulse" : undefined} />
    </svg>
  );
}
