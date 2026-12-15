import { useMemo, useRef, useState } from "react";
import { Streamdown } from "streamdown/core";
import { code } from "@streamdown/code";
import { createMathPlugin } from "@streamdown/math";
import { probeChat, summarize } from "../lib/chat";
import { preprocessMath } from "../lib/math-preprocess";
import { record } from "../lib/report";
import { useShared } from "../state";
import { RICH_PROMPT, SAMPLE } from "../sample";
import { Button, Field, Json, Section, inputClass } from "../ui";

// Prototipe Streamdown (blueprint 9.A): render jawaban panjang selama streaming
// dan ukur kelancaran frame di WebView.

interface Metrics {
  frames: number;
  slowFrames: number;
  worstFrameMs: number;
  longTasks: number;
  longTaskMs: number;
}

function startMetrics() {
  const m: Metrics = { frames: 0, slowFrames: 0, worstFrameMs: 0, longTasks: 0, longTaskMs: 0 };
  let last = performance.now();
  let raf = 0;
  const tick = (now: number) => {
    const d = now - last;
    last = now;
    m.frames++;
    if (d > 50) m.slowFrames++;
    m.worstFrameMs = Math.max(m.worstFrameMs, Math.round(d));
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  let obs: PerformanceObserver | null = null;
  try {
    obs = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        m.longTasks++;
        m.longTaskMs += Math.round(e.duration);
      }
    });
    obs.observe({ type: "longtask", buffered: false });
  } catch {
    /* longtask tidak didukung */
  }
  return () => {
    cancelAnimationFrame(raf);
    obs?.disconnect();
    return m;
  };
}

export function RenderTab() {
  const s = useShared();
  const [text, setText] = useState("");
  const [animating, setAnimating] = useState(false);
  const [speed, setSpeed] = useState(8);
  const [preprocess, setPreprocess] = useState(true);
  const [currency, setCurrency] = useState(true);
  // Build 1: model memakai $…$ untuk rumus inline, dan tanpa opsi ini rumus tampil mentah.
  const [singleDollar, setSingleDollar] = useState(true);
  const [result, setResult] = useState<unknown>(null);
  const [notes, setNotes] = useState("");
  const pending = useRef("");
  const raf = useRef(0);

  const math = useMemo(() => createMathPlugin({ singleDollarTextMath: singleDollar }), [singleDollar]);
  const shown = preprocessMath(text, { delimiters: preprocess, currency });
  const options = { preprocess, currency, singleDollar };

  // Perbarui teks paling sering sekali per frame (blueprint 8.D).
  const push = (full: string) => {
    pending.current = full;
    if (!raf.current) {
      raf.current = requestAnimationFrame(() => {
        raf.current = 0;
        setText(pending.current);
      });
    }
  };

  const simulate = async () => {
    setText("");
    setAnimating(true);
    const stop = startMetrics();
    const t0 = performance.now();
    for (let i = 0; i < SAMPLE.length; i += speed) {
      push(SAMPLE.slice(0, i + speed));
      await new Promise((r) => setTimeout(r, 16));
    }
    await new Promise((r) => setTimeout(r, 100));
    setAnimating(false);
    const m = stop();
    const out = { source: "contoh", chars: SAMPLE.length, charsPerTick: speed, durationMs: Math.round(performance.now() - t0), ...m, options };
    record("render", "simulasi stream", out);
    setResult(out);
  };

  const fromModel = async () => {
    setText("");
    setAnimating(true);
    const stop = startMetrics();
    const p = await probeChat({
      baseUrl: s.baseUrl,
      apiKey: s.apiKey,
      body: { model: s.model, messages: [{ role: "user", content: RICH_PROMPT }], stream: true },
      onUpdate: (t) => push(t),
    });
    setAnimating(false);
    const m = stop();
    const out = { source: s.model, ...summarize(p), ...m, options };
    record("render", "stream dari model", out);
    setResult(out);
  };

  const saveNotes = () => {
    record("render", "catatan visual", { notes, options });
    setNotes("");
  };

  return (
    <div className="space-y-3">
      <Section title="Renderer" hint="Perhatikan: apakah tabel bisa digeser, code block ber-highlight, rumus tampil, HTML tidak dijalankan, dan tampilan tidak melompat selama streaming.">
        <div className="grid grid-cols-2 gap-2">
          <Field label="Karakter per frame (simulasi)">
            <select className={inputClass} value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
              {[3, 8, 20, 60].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </Field>
          <div className="space-y-1 text-xs">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={preprocess} onChange={(e) => setPreprocess(e.target.checked)} />
              Ubah \( \) dan \[ \]
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={singleDollar} onChange={(e) => setSingleDollar(e.target.checked)} />
              Math dengan $ tunggal
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={currency} onChange={(e) => setCurrency(e.target.checked)} />
              Lindungi $ mata uang
            </label>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button disabled={animating} onClick={simulate}>Simulasi</Button>
          <Button disabled={animating || !s.apiKey} onClick={fromModel}>Dari model</Button>
        </div>
      </Section>

      <Json value={result} />

      <article className="rounded-xl border border-neutral-200 p-3 text-[15px] leading-relaxed dark:border-neutral-800">
        <Streamdown plugins={{ code, math }} isAnimating={animating} mode="streaming">
          {shown}
        </Streamdown>
      </article>

      <Section title="Catatan visual" hint="Tulis apa yang terlihat salah atau bagus. Masuk ke laporan.">
        <textarea className={inputClass} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
        <Button disabled={!notes} onClick={saveNotes}>Simpan catatan</Button>
      </Section>
    </div>
  );
}
