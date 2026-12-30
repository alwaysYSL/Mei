import { ArrowUp, Check, ChevronDown, Copy, LoaderCircle, RefreshCw, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Sheet } from "../../components/ui/overlay";
import { MeiMark } from "../../components/ui/MeiMark";
import { useModel } from "../../core/db/repositories/providers";
import { useSettings } from "../../core/db/repositories/settings";
import { copyText, haptic } from "../../core/platform/native";
import { useUi } from "../../stores/ui";
import { cleanPrompt, writePrompt, type HelperContext, type HelperTurn } from "./prompt-helper";

// Bantu prompt (docs/BLUEPRINT.md 15.W; mockup Imagine nomor 4): permintaan dalam bahasa apa saja
// menjadi prompt Inggris dari model chat yang dipilih. Pengguna bisa meminta perubahan berkali-kali.

export function PromptHelperSheet({ open, onClose, initial, ctx, onUse }: { open: boolean; onClose: () => void; initial: string; ctx: HelperContext; onUse: (prompt: string) => void }) {
  const settings = useSettings();
  const model = useModel(settings?.imagineHelperModel ?? settings?.defaultModelRef ?? null);
  const setModelSheet = useUi((s) => s.setModelSheet);
  const showToast = useUi((s) => s.showToast);
  const [turns, setTurns] = useState<HelperTurn[]>([]);
  const [live, setLive] = useState("");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ask, setAsk] = useState("");
  const abort = useRef<AbortController | null>(null);
  const ctxRef = useRef(ctx);
  useEffect(() => {
    ctxRef.current = ctx;
  });

  const run = async (history: HelperTurn[]) => {
    abort.current?.abort();
    const c = new AbortController();
    abort.current = c;
    setTurns(history);
    setLive("");
    setError(null);
    setRunning(true);
    let text = "";
    try {
      for await (const piece of writePrompt(ctxRef.current, history, c.signal)) {
        text += piece;
        setLive(text);
      }
      const out = cleanPrompt(text);
      if (!out) throw new Error("Model tidak menulis prompt. Coba lagi atau pilih model lain.");
      setTurns([...history, { role: "assistant", content: out }]);
      setLive("");
    } catch (e) {
      if (!c.signal.aborted) setError((e as Error)?.message || "Gagal menulis prompt.");
    } finally {
      if (abort.current === c) setRunning(false);
    }
  };

  // Dibuka dengan isi composer: langsung ditulis ulang.
  const started = useRef(false);
  useEffect(() => {
    if (!open) {
      started.current = false;
      abort.current?.abort();
      return;
    }
    if (started.current) return;
    started.current = true;
    const t = initial.trim();
    if (t) {
      const timer = setTimeout(() => void run([{ role: "user", content: t }]), 0);
      return () => clearTimeout(timer);
    }
    // Dijalankan sekali per pembukaan sheet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const close = () => {
    abort.current?.abort();
    setTurns([]);
    setLive("");
    setError(null);
    setAsk("");
    onClose();
  };

  const latest = [...turns].reverse().find((t) => t.role === "assistant")?.content ?? "";
  const lastUserIdx = turns.map((t) => t.role).lastIndexOf("user");
  const shown = live || latest;
  const firstUser = turns.find((t) => t.role === "user")?.content;

  const submitAsk = () => {
    const q = ask.trim();
    if (!q || running) return;
    setAsk("");
    void run([...turns, { role: "user", content: q }]);
  };

  return (
    <Sheet open={open} onClose={close} tall>
      <div className="mb-3 flex items-center gap-2">
        <h2 className="flex-1 text-[18px] font-semibold">Bantu prompt</h2>
        <button type="button" onClick={() => setModelSheet(true)} className="ripple flex max-w-[55%] items-center gap-1 rounded-pill bg-surface px-3 py-1.5 text-[13px] font-medium">
          <span className="truncate">{model?.name ?? "Pilih model"}</span>
          <ChevronDown size={15} className="shrink-0 text-muted" />
        </button>
      </div>

      <div className="-mx-5 min-h-0 flex-1 overflow-y-auto px-5">
        {firstUser ? (
          <div className="flex flex-col">
            <div className="max-w-[85%] self-end rounded-[24px_24px_6px_24px] bg-user px-4 py-2.5 text-[14.5px] leading-[1.45]">{firstUser}</div>
          </div>
        ) : (
          !running && <p className="pt-2 text-[14px] leading-[1.5] text-muted">Tulis apa yang mau dibuat dalam bahasa apa saja. Mei menuliskannya jadi prompt bahasa Inggris untuk {ctx.family.name}.</p>
        )}

        {(shown || running || error) && (
          <>
            <div className="mt-4 mb-2 flex items-center gap-2 text-[12.5px] text-muted">
              <MeiMark size={16} state={running ? "thinking" : "static"} />
              Mei · untuk {ctx.family.name}
              {ctx.options.aspectRatio ? `, ${ctx.options.aspectRatio}` : ""}
              {ctx.family.kind === "video" ? `, ${ctx.options.duration} dtk` : ""}
            </div>
            {shown && <div className="rounded-[18px] bg-surface px-4 py-3.5 text-[14px] leading-[1.55] whitespace-pre-wrap select-text">{shown}</div>}
            {running && !shown && (
              <div className="flex items-center gap-2 rounded-[18px] bg-surface px-4 py-3.5 text-[14px] text-muted">
                <LoaderCircle size={16} className="animate-spin" /> Menulis prompt…
              </div>
            )}
            {error && <p className="mt-2 text-[13px] text-danger">{error}</p>}
            {latest && !running && turns.length > 2 && lastUserIdx > 0 && <p className="mt-2 text-[12px] text-muted">Perubahan: {turns[lastUserIdx].content}</p>}
          </>
        )}
      </div>

      {latest && !running && (
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={() => {
              haptic.tap();
              onUse(latest);
              close();
            }}
            className="ripple press flex flex-1 items-center justify-center gap-1.5 rounded-pill bg-ac-ctrl py-2.5 text-[14px] font-semibold text-on-ac-ctrl"
          >
            <Check size={16} /> Pakai
          </button>
          <button type="button" onClick={() => void run(turns.slice(0, lastUserIdx + 1))} className="ripple flex flex-1 items-center justify-center gap-1.5 rounded-pill bg-surface py-2.5 text-[14px] font-semibold">
            <RefreshCw size={16} /> Ulangi
          </button>
          <button
            type="button"
            onClick={() => void copyText(latest).then((ok) => ok && showToast("Prompt disalin"))}
            className="ripple flex flex-1 items-center justify-center gap-1.5 rounded-pill bg-surface py-2.5 text-[14px] font-semibold"
          >
            <Copy size={16} /> Salin
          </button>
        </div>
      )}

      <form
        className="mt-3 flex items-center gap-2 rounded-full bg-surface py-1.5 pr-1.5 pl-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!turns.length && ask.trim()) {
            const q = ask.trim();
            setAsk("");
            return void run([{ role: "user", content: q }]);
          }
          submitAsk();
        }}
      >
        <input
          value={ask}
          onChange={(e) => setAsk(e.target.value)}
          placeholder={turns.length ? 'Minta perubahan, misalnya "lebih dramatis"' : "Mau bikin apa?"}
          className="min-w-0 flex-1 bg-transparent text-[14.5px] outline-none placeholder:text-muted"
        />
        {running ? (
          <button type="button" aria-label="Hentikan" onClick={() => abort.current?.abort()} className="grid size-9 shrink-0 place-items-center rounded-full bg-fg text-bg">
            <Square size={14} fill="currentColor" />
          </button>
        ) : (
          <button type="submit" aria-label="Kirim" disabled={!ask.trim()} className="grid size-9 shrink-0 place-items-center rounded-full bg-ac-send text-on-ac-send disabled:opacity-30">
            <ArrowUp size={17} />
          </button>
        )}
      </form>
      <p className="mt-2 text-[12px] leading-[1.45] text-muted">Memakai model chat yang dipilih. Mei tahu model, rasio, dan durasi yang aktif.</p>
    </Sheet>
  );
}
