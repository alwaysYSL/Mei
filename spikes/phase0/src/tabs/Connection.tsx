import { useState } from "react";
import { joinUrl, probeChat, summarize, type ChatProbe } from "../lib/chat";
import { nativeGet, secure, type Outcome } from "../lib/platform";
import { record } from "../lib/report";
import { update, useShared, type KenariModel } from "../state";
import { Button, Field, Json, Section, inputClass } from "../ui";

const KEY_NAME = "provider:kenari:apiKey";

export function ConnectionTab() {
  const s = useShared();
  const [busy, setBusy] = useState("");
  const [result, setResult] = useState<unknown>(null);
  const [live, setLive] = useState("");

  const run = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(label);
    try {
      setResult(await fn());
    } finally {
      setBusy("");
    }
  };

  const fetchModels = () =>
    run("models-fetch", async () => {
      const t0 = performance.now();
      try {
        const res = await fetch(joinUrl(s.baseUrl, "/models"), {
          headers: s.apiKey ? { Authorization: `Bearer ${s.apiKey}` } : {},
        });
        const json = (await res.json()) as { data?: KenariModel[] };
        const models = json.data ?? [];
        update({ models });
        const out = {
          ok: res.ok,
          status: res.status,
          ms: Math.round(performance.now() - t0),
          count: models.length,
          free: models.filter((m) => m.pricing?.free).length,
          reasoning: models.filter((m) => m.reasoning).length,
          vision: models.filter((m) => m.modalities?.input?.includes("image")).length,
          withSunset: models.filter((m) => m.sunset_at).map((m) => `${m.id} → ${m.sunset_at}`),
          sampleKeys: models[0] ? Object.keys(models[0]) : [],
        };
        record("koneksi", "GET /models via fetch()", out);
        return out;
      } catch (e) {
        const out = { ok: false, ms: Math.round(performance.now() - t0), exception: String(e) };
        record("koneksi", "GET /models via fetch()", out);
        return out;
      }
    });

  const fetchModelsNative = () =>
    run("models-native", async () => {
      const out: Outcome<{ status: number; data: unknown }> = await nativeGet(joinUrl(s.baseUrl, "/models"));
      const summary = {
        ok: out.ok,
        ms: out.ms,
        status: out.value?.status,
        count: (out.value?.data as { data?: unknown[] } | undefined)?.data?.length,
        error: out.error,
      };
      record("koneksi", "GET /models via CapacitorHttp", summary);
      return summary;
    });

  const streamTest = () =>
    run("stream", async () => {
      setLive("");
      const p: ChatProbe = await probeChat({
        baseUrl: s.baseUrl,
        apiKey: s.apiKey,
        body: {
          model: s.model,
          messages: [{ role: "user", content: "Sebutkan 5 nama buah tropis, satu per baris." }],
          stream: true,
        },
        onUpdate: (t) => setLive(t),
      });
      record("koneksi", `streaming ${s.model}`, p);
      return { ringkas: summarize(p), detail: p };
    });

  const saveKey = () =>
    run("save-key", async () => {
      const out = await secure.set(KEY_NAME, s.apiKey);
      record("secure-storage", "simpan API key", { ok: out.ok, ms: out.ms, error: out.error, length: s.apiKey.length });
      return out;
    });

  const loadKey = () =>
    run("load-key", async () => {
      const out = await secure.get(KEY_NAME);
      if (out.ok && out.value) update({ apiKey: out.value });
      const summary = { ok: out.ok, ms: out.ms, error: out.error, length: out.value?.length ?? 0 };
      record("secure-storage", "muat API key", summary);
      return summary;
    });

  const sorted = [...s.models].sort((a, b) => Number(!!b.pricing?.free) - Number(!!a.pricing?.free) || a.id.localeCompare(b.id));

  return (
    <div className="space-y-3">
      <Section title="Gateway">
        <Field label="Base URL">
          <input className={inputClass} value={s.baseUrl} onChange={(e) => update({ baseUrl: e.target.value })} />
        </Field>
        <Field label="API key (hanya di memori, kecuali disimpan ke secure storage)">
          <input
            className={inputClass}
            type="password"
            autoComplete="off"
            value={s.apiKey}
            onChange={(e) => update({ apiKey: e.target.value })}
          />
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button disabled={!s.apiKey || !!busy} onClick={saveKey}>Simpan key</Button>
          <Button disabled={!!busy} onClick={loadKey}>Muat key</Button>
        </div>
      </Section>

      <Section title="1. Daftar model dan CORS" hint="fetch() menguji CORS. CapacitorHttp melewati CORS. Jika fetch gagal tetapi CapacitorHttp berhasil, penyebabnya CORS.">
        <div className="flex flex-wrap gap-2">
          <Button disabled={!!busy} onClick={fetchModels}>GET /models (fetch)</Button>
          <Button disabled={!!busy} onClick={fetchModelsNative}>GET /models (CapacitorHttp)</Button>
        </div>
      </Section>

      <Section title="2. Streaming">
        <Field label={`Model chat (${s.models.length} model dimuat)`}>
          <select className={inputClass} value={s.model} onChange={(e) => update({ model: e.target.value })}>
            {!s.models.some((m) => m.id === s.model) && <option value={s.model}>{s.model}</option>}
            {sorted.map((m) => (
              <option key={m.id} value={m.id}>
                {m.pricing?.free ? "🆓 " : ""}
                {m.id}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Model reasoning (untuk tab Parameter)">
          <select className={inputClass} value={s.reasoningModel} onChange={(e) => update({ reasoningModel: e.target.value })}>
            <option value="">— pilih —</option>
            {sorted
              .filter((m) => m.reasoning)
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {m.pricing?.free ? "🆓 " : ""}
                  {m.id} [{m.supported_reasoning_levels?.join("/") ?? "?"}]
                </option>
              ))}
          </select>
        </Field>
        <Button disabled={!s.apiKey || !!busy} onClick={streamTest}>Uji streaming</Button>
        {live && <p className="whitespace-pre-wrap rounded-lg bg-neutral-100 p-2 text-sm dark:bg-neutral-900">{live}</p>}
      </Section>

      {busy && <p className="text-xs text-neutral-500">Menjalankan {busy}…</p>}
      <Json value={result} />
    </div>
  );
}
