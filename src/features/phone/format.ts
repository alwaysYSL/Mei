// Format angka dan tanggal untuk kartu akses HP.

export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${Math.round(n / 1024)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toLocaleString("id-ID", { maximumFractionDigits: 1 })} MB`;
  return `${(n / 1024 ** 3).toLocaleString("id-ID", { maximumFractionDigits: 1 })} GB`;
}

export function fmtDate(ms: number): string {
  return new Date(ms).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
}

const time = (ms: number) => new Date(ms).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });

export function fmtDay(ms: number, allDay = false): string {
  return new Date(ms).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", ...(allDay ? { timeZone: "UTC" } : {}) });
}

/** "Kamis, 18 Des · 19.00–20.30" atau "Kamis, 18 Des · sepanjang hari". */
export function fmtEventWhen(e: { start: number; end: number; allDay: boolean }): string {
  const day = new Date(e.start).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "short", ...(e.allDay ? { timeZone: "UTC" } : {}) });
  return e.allDay ? `${day} · sepanjang hari` : `${day} · ${time(e.start)}–${time(e.end)}`;
}

export const fmtTime = time;

/** Waktu lokal yang mudah dibaca model, misalnya "2026-12-18 19:00". */
export function isoLocal(ms: number, allDay = false): string {
  const d = new Date(ms);
  if (allDay) return d.toISOString().slice(0, 10);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Ekstensi untuk lencana file ("PDF"), dan warnanya. */
export function fileBadge(name: string): { label: string; color: string } {
  const ext = (name.includes(".") ? name.split(".").pop()! : "").toLowerCase();
  const color =
    ext === "pdf" ? "#c43e3e"
    : ["doc", "docx"].includes(ext) ? "#2f5fb3"
    : ["xls", "xlsx", "csv"].includes(ext) ? "#2e7d4f"
    : ["ppt", "pptx"].includes(ext) ? "#c2612b"
    : ["jpg", "jpeg", "png", "webp", "gif", "heic"].includes(ext) ? "#7a5cc4"
    : ["mp4", "mkv", "mov", "3gp", "webm"].includes(ext) ? "#6c5ce7"
    : ["mp3", "m4a", "wav", "ogg", "opus"].includes(ext) ? "#b5487a"
    : ext === "apk" ? "#3a7a4a"
    : ["zip", "rar", "7z"].includes(ext) ? "#8a6d3b"
    : "#5f6673";
  return { label: (ext || "file").slice(0, 4).toUpperCase(), color };
}
