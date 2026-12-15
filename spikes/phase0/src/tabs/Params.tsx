import { useState } from "react";
import { probeChat, summarize, waitForQuota, type ChatProbe } from "../lib/chat";
import { record } from "../lib/report";
import { useShared } from "../state";
import { Button, Json, Section } from "../ui";

// Rangkaian uji parameter dan error (blueprint 13, Phase 0).

interface Case {
  name: string;
  /** Apa yang ingin diketahui dari kasus ini. */
  goal: string;
  body: (m: string, rm: string) => Record<string, unknown>;
  apiKey?: string;
  needsReasoning?: boolean;
}

const COUNT = "Tulis angka 1 sampai 60, dipisah koma, tanpa teks lain.";
const msg = (content: string) => [{ role: "user", content }];

const CASES: Case[] = [
  { name: "baseline", goal: "Field apa saja yang dikirim tanpa parameter tambahan, termasuk usage", body: (m) => ({ model: m, messages: msg("Halo, jawab satu kalimat."), stream: true }) },
  { name: "max_tokens=20", goal: "Apakah max_tokens dihormati (finish = length)", body: (m) => ({ model: m, messages: msg(COUNT), stream: true, max_tokens: 20 }) },
  { name: "max_completion_tokens=20", goal: "Apakah max_completion_tokens dihormati", body: (m) => ({ model: m, messages: msg(COUNT), stream: true, max_completion_tokens: 20 }) },
  { name: "stream_options.include_usage", goal: "Apakah usage hanya muncul dengan stream_options", body: (m) => ({ model: m, messages: msg("Halo, jawab satu kalimat."), stream: true, stream_options: { include_usage: true } }) },
  { name: "stream=false", goal: "Bentuk respons non-streaming", body: (m) => ({ model: m, messages: msg("Halo, jawab satu kalimat."), stream: false }) },
  { name: "reasoning default", goal: "Nama field reasoning di stream", needsReasoning: true, body: (_, rm) => ({ model: rm, messages: msg("Berapa 17 × 23? Jawab angkanya saja."), stream: true }) },
  { name: "reasoning_effort=none", goal: "Apakah reasoning bisa dimatikan (hemat waktu dan token)", needsReasoning: true, body: (_, rm) => ({ model: rm, messages: msg("Berapa 17 × 23? Jawab angkanya saja."), stream: true, reasoning_effort: "none" }) },
  { name: "reasoning_effort=low", goal: "Apakah reasoning_effort diterima", needsReasoning: true, body: (_, rm) => ({ model: rm, messages: msg("Berapa 17 × 23? Jawab angkanya saja."), stream: true, reasoning_effort: "low" }) },
  { name: "reasoning_effort=high", goal: "Bandingkan panjang reasoning dengan low", needsReasoning: true, body: (_, rm) => ({ model: rm, messages: msg("Berapa 17 × 23? Jawab angkanya saja."), stream: true, reasoning_effort: "high" }) },
  { name: "reasoning={effort:low}", goal: "Format alternatif ala OpenRouter", needsReasoning: true, body: (_, rm) => ({ model: rm, messages: msg("Berapa 17 × 23? Jawab angkanya saja."), stream: true, reasoning: { effort: "low" } }) },
  { name: "temperature=5", goal: "Format error untuk parameter tidak valid", body: (m) => ({ model: m, messages: msg("Halo"), stream: true, temperature: 5 }) },
  { name: "model tidak ada", goal: "Format error 404 model", body: () => ({ model: "mei-phase0-model-tidak-ada", messages: msg("Halo"), stream: true }) },
  { name: "key salah", goal: "Format error 401 di WebView", apiKey: "sk-mei-phase0-invalid", body: (m) => ({ model: m, messages: msg("Halo"), stream: true }) },
];

export function ParamsTab() {
  const s = useShared();
  const [rows, setRows] = useState<{ name: string; summary: unknown }[]>([]);
  const [running, setRunning] = useState("");
  const [detail, setDetail] = useState<unknown>(null);

  const run = async (cases: Case[]) => {
    setRows([]);
    for (const c of cases) {
      if (c.needsReasoning && !s.reasoningModel) {
        setRows((r) => [...r, { name: c.name, summary: "dilewati: pilih model reasoning di tab Koneksi" }]);
        continue;
      }
      const body = c.body(s.model, s.reasoningModel);
      let p: ChatProbe | null = null;
      // Tunggu kuota, kirim, dan ulangi sekali jika tetap kena 429.
      for (let attempt = 1; attempt <= 2; attempt++) {
        await waitForQuota((sec) => setRunning(sec ? `${c.name} (menunggu kuota ${sec} dtk)` : c.name));
        p = await probeChat({ baseUrl: s.baseUrl, apiKey: c.apiKey ?? s.apiKey, body });
        if (p.status !== 429) break;
      }
      record("parameter", c.name, { goal: c.goal, request: { ...body, messages: undefined }, result: p });
      setRows((r) => [...r, { name: c.name, summary: summarize(p!) }]);
      setDetail(p);
    }
    setRunning("");
  };

  return (
    <div className="space-y-3">
      <Section
        title="Uji parameter dan error"
        hint={`${CASES.length} request kecil ke model chat (${s.model}) dan model reasoning (${s.reasoningModel || "belum dipilih"}). Semua hasil masuk laporan.`}
      >
        <p className="text-xs text-neutral-500">
          Model gratis Kenari dibatasi 5 request per menit. Aplikasi menunggu otomatis saat kuota habis, jadi satu putaran bisa makan 2–3 menit.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button disabled={!s.apiKey || !!running} onClick={() => run(CASES)}>Jalankan semua</Button>
          <Button disabled={!s.apiKey || !!running} onClick={() => run(CASES.filter((c) => c.needsReasoning || c.name === "stream=false"))}>
            Hanya reasoning + stream=false
          </Button>
        </div>
        {running && <p className="text-xs">Menjalankan: {running}</p>}
      </Section>
      {rows.map((r) => (
        <div key={r.name} className="rounded-lg border border-neutral-200 p-2 text-xs dark:border-neutral-800">
          <div className="font-semibold">{r.name}</div>
          <Json value={r.summary} />
        </div>
      ))}
      {detail !== null && (
        <Section title="Detail request terakhir">
          <Json value={detail} />
        </Section>
      )}
    </div>
  );
}
