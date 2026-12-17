// Acara berulang (docs/BLUEPRINT.md 15.N; mockup v1.5 nomor 5). Mengubah pilihan dari model menjadi
// RRULE (RFC 5545) untuk CalendarContract, plus teks dan jumlah kejadian untuk kartu persetujuan.

export type Freq = "daily" | "weekly" | "monthly" | "yearly";

export interface RepeatInput {
  freq?: unknown;
  days?: unknown;
  interval?: unknown;
  until?: unknown;
  count?: unknown;
}

const CODES = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
const NAMES_ID = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const ALIASES: Record<string, number> = {
  su: 0, sun: 0, sunday: 0, minggu: 0, ahad: 0,
  mo: 1, mon: 1, monday: 1, senin: 1,
  tu: 2, tue: 2, tuesday: 2, selasa: 2,
  we: 3, wed: 3, wednesday: 3, rabu: 3,
  th: 4, thu: 4, thursday: 4, kamis: 4,
  fr: 5, fri: 5, friday: 5, jumat: 5, "jum'at": 5,
  sa: 6, sat: 6, saturday: 6, sabtu: 6,
};

export interface Repeat {
  rrule: string;
  /** Tanggal mulai yang disesuaikan ke hari pertama yang cocok. */
  start: number;
  label: string;
  /** Rentang ("sampai 31 Mar 2027 · 30 kali") atau "tanpa akhir". */
  range: string;
  occurrences: number | null;
}

const p2 = (n: number) => String(n).padStart(2, "0");
const utcStamp = (d: Date) => `${d.getUTCFullYear()}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}T${p2(d.getUTCHours())}${p2(d.getUTCMinutes())}${p2(d.getUTCSeconds())}Z`;

function joinId(list: string[]): string {
  return list.length <= 1 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} dan ${list[list.length - 1]}`;
}

/** Kejadian dalam rentang, untuk teks "30 kali". Berhenti di 1000. */
function countOccurrences(start: number, freq: Freq, interval: number, days: number[], until: number | null, count: number | null): number | null {
  if (!until && !count) return null;
  if (count) return count;
  let n = 0;
  const d = new Date(start);
  const limit = until!;
  for (let guard = 0; guard < 4000 && d.getTime() <= limit && n < 1000; guard++) {
    if (freq === "weekly" && days.length) {
      if (days.includes(d.getDay())) n++;
      d.setDate(d.getDate() + 1);
      // Minggu berikutnya sesuai interval.
      if (d.getDay() === new Date(start).getDay() && interval > 1) d.setDate(d.getDate() + 7 * (interval - 1));
      continue;
    }
    n++;
    if (freq === "daily") d.setDate(d.getDate() + interval);
    else if (freq === "weekly") d.setDate(d.getDate() + 7 * interval);
    else if (freq === "monthly") d.setMonth(d.getMonth() + interval);
    else d.setFullYear(d.getFullYear() + interval);
  }
  return n;
}

export function buildRepeat(input: RepeatInput | undefined | null, start: number, allDay: boolean): Repeat | null {
  if (!input || typeof input !== "object") return null;
  const freq = (["daily", "weekly", "monthly", "yearly"] as const).find((f) => f === input.freq);
  if (!freq) return null;
  const interval = Math.min(52, Math.max(1, Math.floor(Number(input.interval) || 1)));
  let days = (Array.isArray(input.days) ? input.days : [])
    .map((x) => ALIASES[String(x).toLowerCase().trim()])
    .filter((x): x is number => x !== undefined);
  days = [...new Set(days)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  let s = new Date(start);
  if (freq === "weekly" && days.length && !days.includes(s.getDay())) {
    // DTSTART selalu ikut sebagai kejadian di Android; geser ke hari pertama yang dipilih.
    while (!days.includes(s.getDay())) s = new Date(s.getTime() + 24 * 3600_000);
  }
  const startMs = s.getTime();
  let until: number | null = null;
  if (typeof input.until === "string" && input.until.trim()) {
    const u = /^\d{4}-\d{2}-\d{2}$/.test(input.until.trim()) ? new Date(`${input.until.trim()}T23:59:59`) : new Date(input.until);
    if (!Number.isNaN(u.getTime()) && u.getTime() > startMs) until = u.getTime();
  }
  const count = !until && Number(input.count) > 0 ? Math.min(999, Math.floor(Number(input.count))) : null;
  const parts = [`FREQ=${freq.toUpperCase()}`];
  if (interval > 1) parts.push(`INTERVAL=${interval}`);
  if (freq === "weekly" && days.length) parts.push(`BYDAY=${days.map((d) => CODES[d]).join(",")}`);
  if (until) parts.push(`UNTIL=${utcStamp(new Date(allDay ? Date.UTC(new Date(until).getFullYear(), new Date(until).getMonth(), new Date(until).getDate()) : until))}`);
  if (count) parts.push(`COUNT=${count}`);

  const every = interval > 1 ? `Setiap ${interval} ` : "Setiap ";
  const label =
    freq === "daily"
      ? interval > 1 ? `${every}hari` : "Setiap hari"
      : freq === "weekly"
        ? days.length ? `${interval > 1 ? `${every}minggu, hari ` : "Setiap "}${joinId(days.map((d) => NAMES_ID[d]))}` : `${interval > 1 ? `${every}minggu` : "Setiap"} ${interval > 1 ? "" : NAMES_ID[s.getDay()]}`.trim()
        : freq === "monthly"
          ? `${interval > 1 ? `${every}bulan` : "Setiap bulan"}, tanggal ${s.getDate()}`
          : `${interval > 1 ? `${every}tahun` : "Setiap tahun"}, ${s.toLocaleDateString("id-ID", { day: "numeric", month: "long" })}`;
  const occurrences = countOccurrences(startMs, freq, interval, days, until, count);
  const fmt = (ms: number) => new Date(ms).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
  const range = until ? `sampai ${fmt(until)}${occurrences ? ` · ${occurrences} kali` : ""}` : count ? `${count} kali` : "tanpa akhir";
  return { rrule: parts.join(";"), start: startMs, label, range, occurrences };
}

/** Teks ringkas RRULE yang sudah ada (dari kalender), untuk model. */
export function describeRrule(rrule: string | null | undefined): string {
  if (!rrule) return "";
  const f = rrule.match(/FREQ=(\w+)/)?.[1]?.toLowerCase() ?? "";
  const by = rrule.match(/BYDAY=([\w,]+)/)?.[1];
  return `repeats ${f}${by ? ` on ${by}` : ""}`;
}
