import { ArrowUp, Check, ChevronLeft, ChevronUp, Lock, Mic, Trash2 } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { VoiceState } from "./useVoice";

// Tampilan dikte di composer (mockup v1.4 nomor 2 dan 3). Yang beranimasi hanya transform dan
// opacity (docs/DESIGN.md 8).

function useElapsed(startedAt: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor((now - (startedAt || now)) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

const BARS = [0.45, 0.8, 1, 0.6, 0.9, 0.5, 0.7];

function Wave({ level }: { level: number }) {
  return (
    <span className="flex h-[18px] items-center gap-[2px]" aria-hidden="true">
      {BARS.map((b, i) => (
        <i
          key={i}
          className="block h-[18px] w-[3px] origin-center rounded-[2px] bg-fg/85 transition-transform duration-100"
          style={{ transform: `scaleY(${Math.max(0.18, Math.min(1, level * b * 1.3 + 0.12))})` }}
        />
      ))}
    </span>
  );
}

const Dot = () => <span className="size-[9px] shrink-0 animate-pulse rounded-full bg-danger shadow-[0_0_0_4px_rgb(229_72_77/0.18)]" />;

/** Teks yang sedang didengar: draf lama, teks pasti, lalu teks sementara yang lebih redup. */
export function VoiceTranscript({ base, state }: { base: string; state: VoiceState }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [state.committed, state.partial]);
  const fixed = [base.trimEnd(), state.committed].filter(Boolean).join(" ");
  return (
    <div ref={box} aria-live="polite" className="mx-2 my-2 max-h-36 min-h-6 overflow-y-auto text-[15.5px] leading-6 whitespace-pre-wrap">
      {fixed || state.partial ? (
        <>
          <span className="text-fg">{fixed}</span>
          {state.partial && <span className="text-muted">{fixed ? " " : ""}{state.partial}</span>}
        </>
      ) : (
        <span className="text-muted">Mendengarkan…</span>
      )}
    </div>
  );
}

export function HoldBar({ state }: { state: VoiceState }) {
  const time = useElapsed(state.startedAt);
  const pull = Math.min(state.dx, 90);
  return (
    <div className="flex h-10 min-w-0 flex-1 items-center gap-2.5 pl-1.5 text-[13.5px]">
      <Dot />
      <span className="tabular-nums">{time}</span>
      <Wave level={state.level} />
      <span
        className="mr-7 ml-auto flex shrink-0 items-center gap-1 text-[13px] whitespace-nowrap text-muted transition-opacity"
        style={{ transform: `translateX(${-pull * 0.6}px)`, opacity: 1 - pull / 120 }}
      >
        <ChevronLeft size={14} /> Geser untuk batal
      </span>
    </div>
  );
}

/** Mic besar di bawah jari dan gembok di atasnya. Tidak menerima sentuhan: tombol aslinya di bawah. */
export function HoldMic({ state }: { state: VoiceState }) {
  const up = Math.min(state.dy, 70);
  const left = Math.min(state.dx, 90);
  return (
    <>
      <div
        className="anim-fade pointer-events-none absolute right-[6px] bottom-[84px] flex h-[92px] w-11 flex-col items-center justify-between rounded-pill border border-line bg-surface py-3 text-muted"
        style={{ transform: `translateY(${-up * 0.35}px)`, opacity: 0.75 + up / 280 }}
      >
        <Lock size={16} className={up > 50 ? "text-fg" : ""} />
        <ChevronUp size={16} />
      </div>
      <div
        className="anim-pop pointer-events-none absolute right-[-8px] bottom-[-8px] grid size-[72px] place-items-center rounded-full bg-ac-send text-on-ac-send shadow-[0_0_0_10px_rgb(237_237_237/0.08),0_0_0_22px_rgb(237_237_237/0.04)]"
        style={{ transform: `translate(${-left * 0.5}px, ${-up * 0.5}px)` }}
      >
        <Mic size={28} strokeWidth={2} />
      </div>
    </>
  );
}

export function LockedBar({ state, onCancel, onDone, onSend }: { state: VoiceState; onCancel: () => void; onDone: () => void; onSend: () => void }) {
  const time = useElapsed(state.startedAt);
  return (
    <div className="anim-fade flex h-10 items-center gap-2">
      <button type="button" aria-label="Batal" onClick={onCancel} className="ripple grid size-9 shrink-0 place-items-center rounded-full text-muted">
        <Trash2 size={19} />
      </button>
      <Dot />
      <span className="text-[13.5px] tabular-nums">{time}</span>
      <span className="min-w-0 truncate text-[13px] text-muted">Mendengarkan…</span>
      <span className="flex-1" />
      <button type="button" onClick={onDone} className="ripple flex h-9 shrink-0 items-center gap-1.5 rounded-pill border border-line px-3.5 text-[13px]">
        <Check size={15} /> Selesai
      </button>
      <button type="button" aria-label="Kirim" onClick={onSend} className="press grid size-10 shrink-0 place-items-center rounded-full bg-ac-send text-on-ac-send">
        <ArrowUp size={20} strokeWidth={2.2} />
      </button>
    </div>
  );
}
