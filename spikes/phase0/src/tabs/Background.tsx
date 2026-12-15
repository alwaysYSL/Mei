import { useEffect, useRef, useState } from "react";
import { probeChat, summarize, waitForQuota } from "../lib/chat";
import { allowSleep, App, keepAwake } from "../lib/platform";
import { record } from "../lib/report";
import { useShared } from "../state";
import { Button, Field, Json, Section, inputClass } from "../ui";

// Mengukur apa yang terjadi pada stream saat aplikasi masuk background
// atau layar dikunci (blueprint 4.A dan 4.H).
//
// Build 1 menunjukkan event lifecycle baru tiba saat aplikasi kembali ke depan,
// setelah stream 21 detik selesai, sehingga tidak tercatat. Mulai build 2:
// - setiap event lifecycle langsung masuk laporan, terlepas dari uji yang berjalan;
// - stream dibuat ±2 menit;
// - timer detak 1 detik mendeteksi kapan JavaScript dijeda.

const SCENARIOS = [
  { id: "A", label: "A. Tetap di aplikasi, layar menyala", keepAwake: true },
  { id: "B", label: "B. Pindah ke aplikasi lain ±2 menit, lalu kembali", keepAwake: true },
  { id: "C", label: "C. Kunci layar ±2 menit, tanpa keep-awake", keepAwake: false },
  { id: "D", label: "D. Kunci layar ±2 menit, dengan keep-awake", keepAwake: true },
];

const LENGTHS = [
  { n: 1500, label: "1–1500 (±20 detik)" },
  { n: 10000, label: "1–10000 (±2–3 menit)" },
];

export const RUN_MARKER = "phase0:bg-run";

export function BackgroundTab() {
  const s = useShared();
  const [scenario, setScenario] = useState("B");
  const [length, setLength] = useState(10000);
  const [model, setModel] = useState("nemotron-3-5-lightning:free");
  const [noReasoning, setNoReasoning] = useState(true);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState("");
  const [result, setResult] = useState<unknown>(null);
  const t0 = useRef(0);
  const events = useRef<{ t: number; event: string }[]>([]);

  useEffect(() => {
    const log = (event: string) => {
      const inRun = t0.current ? Math.round(performance.now() - t0.current) : null;
      record("lifecycle", event, { wallClock: new Date().toISOString(), msSinceRunStart: inRun, visibility: document.visibilityState });
      if (inRun !== null) events.current.push({ t: inRun, event });
    };
    const onVis = () => log(`visibility:${document.visibilityState}`);
    document.addEventListener("visibilitychange", onVis);
    const handles = [
      App.addListener("appStateChange", (st) => log(`appState:${st.isActive ? "active" : "inactive"}`)),
      App.addListener("pause", () => log("pause")),
      App.addListener("resume", () => log("resume")),
    ];
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      handles.forEach((h) => h.then((x) => x.remove()));
    };
  }, []);

  const start = async () => {
    const sc = SCENARIOS.find((x) => x.id === scenario)!;
    setRunning(true);
    setResult(null);
    events.current = [];
    await waitForQuota((sec) => setProgress(sec ? `Menunggu kuota ${sec} dtk` : ""));
    t0.current = performance.now();
    localStorage.setItem(RUN_MARKER, JSON.stringify({ scenario: sc.id, length, model, startedAt: new Date().toISOString() }));
    if (sc.keepAwake) await keepAwake();
    else await allowSleep();

    // Detak 1 detik: selisih jauh di atas 1000 ms berarti JavaScript sempat dijeda.
    const beats: number[] = [];
    let lastBeat = performance.now();
    const beat = setInterval(() => {
      const now = performance.now();
      if (now - lastBeat > 3000) beats.push(Math.round(now - lastBeat));
      lastBeat = now;
    }, 1000);

    let lastNumber = 0;
    const body: Record<string, unknown> = {
      model,
      messages: [{ role: "user", content: `Tulis angka dari 1 sampai ${length}, dipisah spasi, tanpa teks lain.` }],
      stream: true,
      max_tokens: length * 4 + 2000,
    };
    if (noReasoning) body.reasoning_effort = "none";

    const p = await probeChat({
      baseUrl: s.baseUrl,
      apiKey: s.apiKey,
      body,
      onUpdate: (text) => {
        const m = text.match(/(\d+)\s*$/);
        if (m) lastNumber = Number(m[1]);
        setProgress(`${text.length} karakter, angka terakhir ${lastNumber}`);
      },
    });

    clearInterval(beat);
    await allowSleep();
    localStorage.removeItem(RUN_MARKER);
    const out = {
      scenario: sc.label,
      keepAwake: sc.keepAwake,
      model,
      reasoningEffortNone: noReasoning,
      target: length,
      lastNumber,
      completed: p.done && !p.exception,
      ringkas: summarize(p),
      reasoningChars: p.reasoningChars,
      maxGapMs: p.maxGapMs,
      gapsOver2s: p.gapsOver2s,
      jsPausesOver3s: beats,
      lifecycle: events.current,
      exception: p.exception,
    };
    record("background", `skenario ${sc.id}`, out);
    t0.current = 0;
    setResult(out);
    setRunning(false);
  };

  const sorted = [...s.models].filter((m) => m.pricing?.free).sort((a, b) => a.id.localeCompare(b.id));

  return (
    <div className="space-y-3">
      <Section
        title="Uji stream di background"
        hint="Mulai, langsung lakukan sesuai skenario, dan kembali setelah ±2 menit. Event pause/resume tercatat di laporan dengan bagian 'lifecycle'. Jika aplikasi ditutup paksa oleh Android, hal itu tercatat saat aplikasi dibuka lagi."
      >
        <Field label="Skenario">
          <select className={inputClass} value={scenario} onChange={(e) => setScenario(e.target.value)} disabled={running}>
            {SCENARIOS.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Panjang">
            <select className={inputClass} value={length} onChange={(e) => setLength(Number(e.target.value))} disabled={running}>
              {LENGTHS.map((l) => (
                <option key={l.n} value={l.n}>
                  {l.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Model (gratis)">
            <select className={inputClass} value={model} onChange={(e) => setModel(e.target.value)} disabled={running}>
              {!sorted.some((m) => m.id === model) && <option value={model}>{model}</option>}
              {sorted.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" checked={noReasoning} onChange={(e) => setNoReasoning(e.target.checked)} disabled={running} />
          Kirim reasoning_effort: "none" (agar model langsung menulis)
        </label>
        <Button disabled={!s.apiKey || running} onClick={start}>
          {running ? "Berjalan…" : "Mulai"}
        </Button>
        {progress && <p className="text-xs text-neutral-500">{progress}</p>}
      </Section>
      <Json value={result} />
    </div>
  );
}
