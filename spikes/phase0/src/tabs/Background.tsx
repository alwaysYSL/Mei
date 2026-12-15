import { useEffect, useRef, useState } from "react";
import { probeChat, summarize } from "../lib/chat";
import { allowSleep, App, keepAwake } from "../lib/platform";
import { record } from "../lib/report";
import { useShared } from "../state";
import { Button, Field, Json, Section, inputClass } from "../ui";

// Mengukur apa yang terjadi pada stream saat aplikasi masuk background
// atau layar dikunci (blueprint 4.A dan 4.H).

const SCENARIOS = [
  { id: "A", label: "A. Tetap di aplikasi, layar menyala", keepAwake: true },
  { id: "B", label: "B. Pindah ke aplikasi lain ±30 detik, lalu kembali", keepAwake: true },
  { id: "C", label: "C. Kunci layar ±30 detik, tanpa keep-awake", keepAwake: false },
  { id: "D", label: "D. Kunci layar ±30 detik, dengan keep-awake", keepAwake: true },
];

export const RUN_MARKER = "phase0:bg-run";

export function BackgroundTab() {
  const s = useShared();
  const [scenario, setScenario] = useState("A");
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState("");
  const [result, setResult] = useState<unknown>(null);
  const events = useRef<{ t: number; event: string }[]>([]);
  const t0 = useRef(0);

  useEffect(() => {
    const log = (event: string) => {
      if (t0.current) events.current.push({ t: Math.round(performance.now() - t0.current), event });
    };
    const onVis = () => log(`visibility:${document.visibilityState}`);
    document.addEventListener("visibilitychange", onVis);
    const sub = App.addListener("appStateChange", (st) => log(`appState:${st.isActive ? "active" : "inactive"}`));
    const pause = App.addListener("pause", () => log("pause"));
    const resume = App.addListener("resume", () => log("resume"));
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      sub.then((h) => h.remove());
      pause.then((h) => h.remove());
      resume.then((h) => h.remove());
    };
  }, []);

  const start = async () => {
    const sc = SCENARIOS.find((x) => x.id === scenario)!;
    setRunning(true);
    setResult(null);
    events.current = [];
    t0.current = performance.now();
    localStorage.setItem(RUN_MARKER, JSON.stringify({ scenario: sc.id, startedAt: new Date().toISOString(), model: s.model }));
    if (sc.keepAwake) await keepAwake();
    else await allowSleep();

    let lastNumber = 0;
    const p = await probeChat({
      baseUrl: s.baseUrl,
      apiKey: s.apiKey,
      body: {
        model: s.model,
        messages: [{ role: "user", content: "Tulis angka dari 1 sampai 1500, dipisah spasi, tanpa teks lain." }],
        stream: true,
        max_tokens: 8000,
      },
      onUpdate: (text) => {
        const m = text.match(/(\d+)\s*$/);
        if (m) lastNumber = Number(m[1]);
        setProgress(`${text.length} karakter, angka terakhir ${lastNumber}`);
      },
    });

    await allowSleep();
    localStorage.removeItem(RUN_MARKER);
    const out = {
      scenario: sc.label,
      keepAwake: sc.keepAwake,
      model: s.model,
      lastNumber,
      completed: p.done && !p.exception,
      ringkas: summarize(p),
      maxGapMs: p.maxGapMs,
      gapsOver2s: p.gapsOver2s,
      lifecycle: events.current,
      exception: p.exception,
    };
    record("background", `skenario ${sc.id}`, out);
    t0.current = 0;
    setResult(out);
    setRunning(false);
  };

  return (
    <div className="space-y-3">
      <Section
        title="Uji stream di background"
        hint="Model menulis angka 1–1500 (±1–3 menit). Mulai, lalu lakukan sesuai skenario. Jika aplikasi ditutup paksa oleh Android, hal itu tercatat saat aplikasi dibuka lagi."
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
        <Button disabled={!s.apiKey || running} onClick={start}>
          {running ? "Berjalan…" : "Mulai"}
        </Button>
        {progress && <p className="text-xs text-neutral-500">{progress}</p>}
      </Section>
      <Json value={result} />
    </div>
  );
}
