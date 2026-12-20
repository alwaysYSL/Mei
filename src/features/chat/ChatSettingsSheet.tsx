import { useState, type ReactNode } from "react";
import { useMatch } from "react-router";
import { Button, Segmented } from "../../components/ui/controls";
import { Sheet } from "../../components/ui/overlay";
import { db } from "../../core/db/db";
import { useConversation } from "../../core/db/repositories/conversations";
import { useModel } from "../../core/db/repositories/providers";
import type { Conversation, Model, Persona } from "../../core/db/types";
import { useUi } from "../../stores/ui";
import { effectiveCapabilities } from "../models/mappers";

// Pengaturan per percakapan (docs/BLUEPRINT.md 4.F). Kosong berarti tidak dikirim.

const LEVEL_LABEL: Record<string, string> = { none: "Mati", minimal: "Minimal", low: "Rendah", medium: "Sedang", high: "Tinggi", xhigh: "Sangat tinggi", max: "Maks" };

export function ChatSettingsSheet() {
  const open = useUi((s) => s.chatSettingsOpen);
  const setOpen = useUi((s) => s.setChatSettings);
  const match = useMatch("/c/:id");
  const conversation = useConversation(match?.params.id);
  const model = useModel(conversation?.modelRef);
  const close = () => setOpen(false);

  return (
    <Sheet open={open && !!conversation} onClose={close} title="Pengaturan chat ini">
      {conversation && <ChatSettingsForm key={conversation.id} conversation={conversation} model={model ?? null} onDone={close} />}
    </Sheet>
  );
}

function ChatSettingsForm({ conversation, model, onDone }: { conversation: Conversation; model: Model | null; onDone: () => void }) {
  const [persona, setPersona] = useState<Persona>(conversation.persona);
  const [effort, setEffort] = useState(conversation.params.reasoningEffort ?? "");
  const [temperature, setTemperature] = useState(conversation.params.temperature?.toString() ?? "");
  const [maxTokens, setMaxTokens] = useState(conversation.params.maxTokens?.toString() ?? "");
  const [instructions, setInstructions] = useState(conversation.customInstructions);

  const levels = model?.reasoningLevels ?? [];
  const reasoning = model ? effectiveCapabilities(model).reasoning : null;
  const temp = temperature.trim() === "" ? undefined : Number(temperature.replace(",", "."));
  const max = maxTokens.trim() === "" ? undefined : Math.round(Number(maxTokens));
  const tempError = temp !== undefined && (!Number.isFinite(temp) || temp < 0 || temp > 2);
  const maxError = max !== undefined && (!Number.isFinite(max) || max < 1);

  const save = async () => {
    if (tempError || maxError) return;
    await db.conversations.update(conversation.id, {
      persona,
      customInstructions: instructions,
      params: { temperature: temp, maxTokens: max, reasoningEffort: effort || undefined },
    });
    onDone();
  };

  const effortOptions = ["", ...levels].map((l) => ({ value: l, label: l ? (LEVEL_LABEL[l] ?? l) : "Bawaan" }));

  return (
    <div className="min-h-0 flex-1 overflow-y-auto pb-1">
      <Label>Persona</Label>
      <Segmented<Persona> full label="Persona" value={persona} onChange={setPersona} options={[{ value: "mei", label: "Mei" }, { value: "neutral", label: "Netral" }]} />

      {levels.length > 0 && (
        <>
          <Label>Berpikir</Label>
          {effortOptions.length <= 4 ? (
            <Segmented<string> full label="Berpikir" value={effort} onChange={setEffort} options={effortOptions} />
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {effortOptions.map((o) => (
                <button
                  key={o.value || "default"}
                  type="button"
                  onClick={() => setEffort(o.value)}
                  className={`rounded-full px-3.5 py-2 text-[13.5px] ${effort === o.value ? "bg-ac-ctrl font-semibold text-on-ac-ctrl" : "bg-surface text-muted"}`}
                >
                  {o.label}
                </button>
              ))}
            </div>
          )}
        </>
      )}

      <Label>Instruksi khusus</Label>
      <textarea
        className="min-h-24 w-full resize-none rounded-[20px] bg-surface px-4 py-3 text-[15px] leading-[1.5] text-fg outline-none placeholder:text-muted focus:ring-1 focus:ring-fg/30"
        placeholder="Untuk chat ini saja…"
        value={instructions}
        onChange={(e) => setInstructions(e.target.value)}
      />

      <div className="mt-3 divide-y divide-line overflow-hidden rounded-[20px] bg-surface">
        <NumberRow label="Temperature" mode="decimal" value={temperature} onChange={setTemperature} error={tempError ? "0 sampai 2" : ""} />
        <NumberRow label="Maks token" mode="numeric" value={maxTokens} onChange={setMaxTokens} error={maxError ? "Angka positif" : ""} />
      </div>
      {max !== undefined && reasoning && (
        <p className="mx-1 mt-2 text-[12.5px] text-warn">Model ini berpikir dulu. Token berpikir ikut dihitung, jadi batas kecil bisa membuat jawaban kosong.</p>
      )}

      <div className="mt-4 flex justify-end gap-2">
        <Button onClick={onDone}>Batal</Button>
        <Button variant="primary" onClick={() => void save()} disabled={tempError || maxError}>Simpan</Button>
      </div>
    </div>
  );
}

function Label({ children }: { children: ReactNode }) {
  return <div className="mx-0.5 mt-4 mb-2 text-[13.5px] text-muted first:mt-0">{children}</div>;
}

function NumberRow({ label, mode, value, onChange, error }: { label: string; mode: "decimal" | "numeric"; value: string; onChange: (v: string) => void; error: string }) {
  return (
    <label className="flex min-h-[56px] items-center gap-3 px-[18px]">
      <span className="flex-1 text-[15.5px] font-medium">
        {label}
        {error && <span className="block text-[12px] font-normal text-danger">{error}</span>}
      </span>
      <input
        className="w-28 bg-transparent text-right text-[15px] text-fg outline-none placeholder:text-muted"
        inputMode={mode}
        placeholder="Bawaan"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
