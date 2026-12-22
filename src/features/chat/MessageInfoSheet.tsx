import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { Sheet } from "../../components/ui/overlay";
import { db } from "../../core/db/db";
import type { Message } from "../../core/db/types";
import { useUi } from "../../stores/ui";

// Info jawaban (docs/BLUEPRINT.md 5): model, provider, waktu, token.

const FINISH: Record<string, string> = { stop: "Selesai", length: "Batas token", content_filter: "Difilter", tool_calls: "Pemanggilan tool" };

export function MessageInfoSheet() {
  const id = useUi((s) => s.infoMessageId);
  const setId = useUi((s) => s.setInfoMessage);
  // Pesan terakhir disimpan agar isi tetap tampil selama animasi keluar.
  const [last, setLast] = useState<Message | null>(null);
  const msg = useLiveQuery(async () => (id ? ((await db.messages.get(id)) ?? null) : null), [id]);
  if (msg && msg !== last) setLast(msg);
  const m = msg ?? last;
  const model = useLiveQuery(async () => (m?.providerId && m.modelId ? ((await db.models.get(`${m.providerId}::${m.modelId}`)) ?? null) : null), [m?.providerId, m?.modelId]);
  const provider = useLiveQuery(async () => (m?.providerId ? ((await db.providers.get(m.providerId)) ?? null) : null), [m?.providerId]);

  const rows: [string, string][] = m
    ? [
        ["Model", model?.name ?? m.modelId ?? "—"],
        ["ID model", m.modelId ?? "—"],
        ["Provider", provider?.name ?? "—"],
        ["Waktu", new Date(m.createdAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })],
        ...(m.reasoningMs ? ([["Berpikir", `${(m.reasoningMs / 1000).toFixed(1)} detik`]] as [string, string][]) : []),
        ...(m.usage?.promptTokens !== undefined ? ([["Token masuk", m.usage.promptTokens.toLocaleString("id-ID")]] as [string, string][]) : []),
        ...(m.usage?.cachedTokens !== undefined && m.usage.promptTokens
          ? ([
              ["Dari cache", `${m.usage.cachedTokens.toLocaleString("id-ID")} (${Math.round((m.usage.cachedTokens / m.usage.promptTokens) * 100)}%)`],
              // Token di luar cache biasanya bagian termahal dari input (v1.9.1).
              ["Tanpa cache", Math.max(0, m.usage.promptTokens - m.usage.cachedTokens).toLocaleString("id-ID")],
            ] as [string, string][])
          : []),
        ...(m.usage?.requests ? ([["Permintaan ke model", String(m.usage.requests)]] as [string, string][]) : []),
        ...(m.usage?.completionTokens !== undefined ? ([["Token keluar", m.usage.completionTokens.toLocaleString("id-ID")]] as [string, string][]) : []),
        ...(m.usage?.reasoningTokens ? ([["Token berpikir", m.usage.reasoningTokens.toLocaleString("id-ID")]] as [string, string][]) : []),
        ...(m.finishReason ? ([["Berhenti karena", FINISH[m.finishReason] ?? m.finishReason]] as [string, string][]) : []),
        ["Panjang", `${m.content.length.toLocaleString("id-ID")} karakter`],
      ]
    : [];

  return (
    <Sheet open={!!id} onClose={() => setId(null)} title="Info jawaban">
      <dl className="mb-1 min-h-0 divide-y divide-line overflow-y-auto rounded-[20px] bg-surface">
        {rows.map(([k, v]) => (
          <div key={k} className="flex min-h-[48px] items-center gap-3 px-[18px] py-2.5 text-[14.5px]">
            <dt className="flex-1 text-muted">{k}</dt>
            <dd className="max-w-[60%] truncate text-right">{v}</dd>
          </div>
        ))}
      </dl>
    </Sheet>
  );
}
