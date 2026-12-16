// Efek ripple ala Material untuk elemen ber-kelas `ripple`. Satu listener global,
// jadi komponen cukup menambahkan kelas. Tidak aktif jika gerakan dikurangi (lewat CSS).

export function installRipple(): () => void {
  const onDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const el = (e.target as Element | null)?.closest<HTMLElement>(".ripple");
    if (!el || (el as HTMLButtonElement).disabled) return;
    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const r = Math.hypot(Math.max(x, rect.width - x), Math.max(y, rect.height - y));
    const ink = document.createElement("span");
    ink.className = "ripple-ink";
    ink.style.width = ink.style.height = `${r * 2}px`;
    ink.style.left = `${x - r}px`;
    ink.style.top = `${y - r}px`;
    el.appendChild(ink);

    const release = () => {
      ink.classList.add("ripple-out");
      setTimeout(() => ink.remove(), 320);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
    };
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
  };
  document.addEventListener("pointerdown", onDown, { passive: true });
  return () => document.removeEventListener("pointerdown", onDown);
}
