import { ChevronLeft, ChevronRight } from "lucide-react";
import { switchBranch } from "../../../core/db/repositories/conversations";
import type { Message } from "../../../core/db/types";
import { haptic } from "../../../core/platform/native";

// Navigasi cabang ‹ 2/3 › (docs/DESIGN.md 5) untuk pesan yang punya alternatif dari regenerate
// atau edit prompt. Dinonaktifkan selama Mei menjawab di percakapan ini.

export interface Branch {
  siblings: Message[];
  index: number;
}

export function BranchNav({ conversationId, branch, disabled }: { conversationId: string; branch: Branch; disabled: boolean }) {
  const { siblings, index } = branch;
  if (siblings.length < 2) return null;
  const go = (i: number) => {
    haptic.tap();
    void switchBranch(conversationId, siblings[i].id);
  };
  const btn = "grid size-8 place-items-center rounded-full text-muted enabled:active:bg-surface-2 disabled:opacity-35";
  return (
    <div className="flex items-center text-[12.5px] text-muted tabular-nums" role="group" aria-label="Pilih versi">
      <button type="button" aria-label="Versi sebelumnya" className={btn} disabled={disabled || index === 0} onClick={() => go(index - 1)}>
        <ChevronLeft size={16} />
      </button>
      <span className="min-w-8 text-center">
        {index + 1}/{siblings.length}
      </span>
      <button
        type="button"
        aria-label="Versi berikutnya"
        className={btn}
        disabled={disabled || index === siblings.length - 1}
        onClick={() => go(index + 1)}
      >
        <ChevronRight size={16} />
      </button>
    </div>
  );
}
