import { useLiveQuery } from "dexie-react-hooks";
import { ArrowUp } from "lucide-react";
import { useEffect, useRef } from "react";
import { db } from "../../../core/db/db";
import { useUi } from "../../../stores/ui";
import { COPY } from "../../persona/microcopy";

// Composer (docs/DESIGN.md 5). Pengiriman pesan dihubungkan di Phase 3.

export function Composer({ text, setText }: { text: string; setText: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  // Tinggi textarea mengikuti isi, maksimal 6 baris.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 6 * 24 + 16)}px`;
  }, [text]);
  const showToast = useUi((s) => s.showToast);
  const providerCount = useLiveQuery(() => db.providers.count(), [], 0);
  const canSend = text.trim().length > 0;

  const send = () => {
    if (!canSend) return;
    if (providerCount === 0) {
      showToast(COPY.noProvider);
      return;
    }
  };

  return (
    <div className="pb-safe shrink-0 bg-bg px-3 pt-2">
      <div className="mb-3.5 flex items-end gap-2.5 rounded-lg border border-line bg-surface py-2.5 pr-2.5 pl-4">
        <textarea
          ref={ref}
          rows={1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={COPY.composerPlaceholder}
          aria-label="Pesan untuk Mei"
          className="max-h-40 min-h-[24px] flex-1 resize-none bg-transparent py-2 text-[15.5px] leading-6 text-fg outline-none placeholder:text-muted"
        />
        <button
          type="button"
          aria-label="Kirim"
          onClick={send}
          disabled={!canSend}
          className="grid size-10 shrink-0 place-items-center rounded-full bg-fg text-on-accent disabled:opacity-30"
        >
          <ArrowUp size={20} strokeWidth={2.2} />
        </button>
      </div>
    </div>
  );
}
