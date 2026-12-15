import { useState, type ReactNode } from "react";
import { useMatch } from "react-router";
import { inputClass } from "../../components/ui/classes";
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

  return (
    <div className="-mx-1 min-h-0 flex-1 space-y-4 overflow-y-auto px-1">
      <Line label="Persona">
        <Segmented<Persona> label="Persona" value={persona} onChange={setPersona} options={[{ value: "mei", label: "Mei" }, { value: "neutral", label: "Netral" }]} />
      </Line>

      {levels.length > 0 && (
        <div>
          <div className="mb-1.5 text-[14.5px]">Reasoning</div>
          <div className="flex flex-wrap gap-1.5">
            {["", ...levels].map((l) => (
              <button
                key={l || "default"}
                type="button"
                onClick={() => setEffort(l)}
                className={`rounded-pill border px-3 py-1.5 text-[13px] ${effort === l ? "border-fg bg-fg text-on-accent" : "border-line bg-surface text-muted"}`}
              >
                {l ? (LEVEL_LABEL[l] ?? l) : "Default"}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[12px] text-muted">Lebih rendah berarti lebih cepat dan hemat token.</p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="mb-1 block text-[14.5px]">Temperature</span>
          <input className={inputClass} inputMode="decimal" placeholder="Default" value={temperature} onChange={(e) => setTemperature(e.target.value)} />
          {tempError && <span className="mt-1 block text-[12px] text-danger">0 sampai 2</span>}
        </label>
        <label className="block">
          <span className="mb-1 block text-[14.5px]">Maks token</span>
          <input className={inputClass} inputMode="numeric" placeholder="Default" value={maxTokens} onChange={(e) => setMaxTokens(e.target.value)} />
          {maxError && <span className="mt-1 block text-[12px] text-danger">Angka positif</span>}
        </label>
      </div>
      {max !== undefined && reasoning && (
        <p className="-mt-2 text-[12px] text-warn">Model ini berpikir dulu. Token berpikir ikut dihitung, jadi batas kecil bisa membuat jawaban kosong.</p>
      )}

      <label className="block">
        <span className="mb-1 block text-[14.5px]">Instruksi khusus</span>
        <textarea className={`${inputClass} min-h-24 resize-none`} placeholder="Contoh: jawab singkat dan pakai contoh kode Python." value={instructions} onChange={(e) => setInstructions(e.target.value)} />
      </label>

      <div className="flex justify-end gap-2 pb-1">
        <Button onClick={onDone}>Batal</Button>
        <Button variant="primary" onClick={() => void save()} disabled={tempError || maxError}>Simpan</Button>
      </div>
    </div>
  );
}

function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[14.5px]">{label}</span>
      {children}
    </div>
  );
}
