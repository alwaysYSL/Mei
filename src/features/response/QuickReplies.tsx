import { useContext } from "react";
import type { CustomRendererProps } from "streamdown/core";
import { haptic } from "../../core/platform/native";
import { useUi } from "../../stores/ui";
import { BusyError, sendMessage } from "../chat/chat.service";
import { DocContext } from "../documents/DocContext";
import { parseChoices } from "./choices";

// Pilihan jawaban cepat (docs/BLUEPRINT.md 15.M; mockup v1.4 nomor 6 dan 14). Blok ```pilihan dari
// model tampil sebagai tombol; diketuk = teksnya dikirim sebagai pesan pengguna. Hanya aktif di
// jawaban terakhir, saat Mei tidak sedang menjawab.

export function QuickReplies({ code, isIncomplete }: CustomRendererProps) {
  const ctx = useContext(DocContext);
  const showToast = useUi((s) => s.showToast);
  const choices = parseChoices(code);
  if (isIncomplete || !choices.length || !ctx?.canReply) return null;
  return (
    <div className="mt-2.5 flex flex-wrap gap-1.5 select-none">
      {choices.map((c) => (
        <button
          key={c}
          type="button"
          onClick={() => {
            haptic.tap();
            void sendMessage(ctx.conversationId, c).catch((e) => showToast(e instanceof BusyError ? e.message : String((e as Error)?.message ?? e)));
          }}
          className="ripple anim-fade rounded-pill border border-line bg-surface px-[13px] py-2 text-left text-[13px] leading-snug"
        >
          {c}
        </button>
      ))}
    </div>
  );
}
