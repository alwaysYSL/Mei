import { useLiveQuery } from "dexie-react-hooks";
import { Brain, Undo2 } from "lucide-react";
import { useState } from "react";
import { db } from "../../../core/db/db";
import type { StepOutput, ToolStep } from "../../../core/db/types";
import { haptic } from "../../../core/platform/native";
import { useUi } from "../../../stores/ui";
import { undoMemory } from "../../tools/memory-tools";

// Chip "Diingat" di bawah jawaban (docs/BLUEPRINT.md 15.M; mockup v1.4 nomor 5). Urungkan
// membatalkan perubahan ingatan dari jawaban itu.

type MemoryOut = Extract<StepOutput, { type: "memory" }>;

const LABEL: Record<MemoryOut["op"], string> = { saved: "Diingat", updated: "Diperbarui", forgotten: "Dilupakan" };

function Chip({ out }: { out: MemoryOut }) {
  const showToast = useUi((s) => s.showToast);
  const [busy, setBusy] = useState(false);
  // Status sekarang dibaca dari database, jadi chip tahu apakah perubahannya sudah diurungkan.
  const current = useLiveQuery(() => db.memories.get(out.id), [out.id], null);
  if (current === null) return null;
  const undone = out.op === "forgotten" ? !!current : out.op === "saved" ? !current : current?.text !== out.text;
  return (
    <div className={`anim-fade mt-2.5 flex h-8 max-w-full items-center gap-2 self-start rounded-pill border border-line bg-surface pr-1.5 pl-2.5 text-[12.5px] ${undone ? "opacity-60" : ""}`}>
      <Brain size={14} className="shrink-0" />
      <span className="shrink-0 text-muted">{undone ? "Diurungkan:" : `${LABEL[out.op]}:`}</span>
      <b className={`min-w-0 truncate font-semibold ${out.op === "forgotten" || undone ? "line-through decoration-1" : ""}`}>{out.text}</b>
      {!undone && (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            haptic.tap();
            setBusy(true);
            void undoMemory(out)
              .then(() => showToast("Diurungkan"))
              .catch(() => showToast("Gagal mengurungkan"))
              .finally(() => setBusy(false));
          }}
          className="ripple flex shrink-0 items-center gap-1 rounded-pill bg-surface-2 px-2.5 py-1 text-fg disabled:opacity-50"
        >
          <Undo2 size={13} /> Urungkan
        </button>
      )}
    </div>
  );
}

export function MemoryChips({ steps }: { steps: ToolStep[] }) {
  const outs = steps.map((s) => s.output).filter((o): o is MemoryOut => o?.type === "memory");
  return (
    <div className="flex flex-col">
      {outs.map((o, i) => (
        <Chip key={`${o.id}-${i}`} out={o} />
      ))}
    </div>
  );
}
