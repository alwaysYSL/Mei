import { useEffect, useState } from "react";
import type { ToolStep } from "../../../core/db/types";
import { domainOf } from "../../tools/domain";
import { stepTitle } from "../../tools/registry";

// Status saat Mei belum menulis apa pun (keputusan 17 Desember 2026, mockup v1.2 nomor 22):
// kalimat berkilau di baris "Mei", berganti pelan sesuai persona Mei yang tenang dan sedikit jenaka.
// Jika alat sedang berjalan, kalimatnya menyebut apa yang dikerjakan. Garis kilau pasangannya ada
// di tepi atas composer.

const ROTATE_MS = 2600;
const SHOW_SECONDS_AFTER = 3;

const PHRASES = [
  "Menyeduh ide…",
  "Merapikan pikiran…",
  "Menimbang kata…",
  "Membuka catatan…",
  "Menyusun jawaban…",
  "Mengasah kalimat…",
  "Menata poin-poin…",
  "Menyalakan lampu ide…",
  "Memilah yang penting…",
  "Mencari kata yang pas…",
  "Merangkai jawaban…",
  "Mencatat dengan rapi…",
];
const LONG = ["Hampir siap…", "Sedikit lagi…", "Masih saya susun…", "Ini butuh sedikit waktu…"];

/** Urutan acak yang stabil per pesan, agar setiap jawaban terasa berbeda. */
function shuffled(seed: string, list: string[]): string[] {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) | 0;
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    h = (h * 1103515245 + 12345) | 0;
    const j = Math.abs(h) % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function toolPhrase(step: ToolStep): string {
  if (step.approval?.status === "pending") return "Menunggu persetujuanmu…";
  if (step.progress) return `${step.progress}…`;
  if (step.name === "propose_plan" && step.approval) return "Menjalankan rencana…";
  if (step.name === "web_search") return `Mencari "${String(step.args.query ?? "").slice(0, 40)}"…`;
  if (step.name === "fetch_page") return `Membaca ${domainOf(String(step.args.url ?? ""))}…`;
  const { verb, object } = stepTitle(step);
  return `${verb}${object ? ` ${object.slice(0, 40)}` : ""}…`;
}

export function WaitingLine({ seed, startedAt, steps, address, reasoning }: { seed: string; startedAt: number; steps?: ToolStep[]; address: string; reasoning: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);
  const secs = Math.max(0, Math.floor((now - startedAt) / 1000));
  const running = steps?.find((s) => s.status === "running");

  const who = address.trim();
  const base = shuffled(seed, who ? [`Sebentar, ${who}…`, ...PHRASES] : PHRASES);
  const tick = Math.floor((now - startedAt) / ROTATE_MS);
  const text = running ? toolPhrase(running) : reasoning ? "Sedang berpikir…" : secs >= 12 ? LONG[tick % LONG.length] : base[tick % base.length];

  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <span key={text} className="anim-fade min-w-0 truncate">
        <span className="mei-shimmer font-medium">{text}</span>
      </span>
      {secs >= SHOW_SECONDS_AFTER && <span className="shrink-0 text-muted tabular-nums">· {secs} dtk</span>}
    </span>
  );
}
