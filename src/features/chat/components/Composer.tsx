import { useLiveQuery } from "dexie-react-hooks";
import { ArrowUp, Pencil, Square, WifiOff, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { db } from "../../../core/db/db";
import { useLive } from "../../../stores/live";
import { useUi } from "../../../stores/ui";
import { haptic } from "../../../core/platform/native";
import { useOnline } from "../../../core/platform/online";
import { COPY } from "../../persona/microcopy";
import { useBackToClose } from "../../../components/ui/useBackToClose";
import { ensureNotificationPermission } from "../background";
import { BusyError, editMessage, NoModelError, sendMessage, stopConversation } from "../chat.service";

// Composer (docs/DESIGN.md 5). Saat Mei menjawab, tombol kirim berubah menjadi tombol stop.
// Mode edit: teks pesan lama dimuat ke sini; mengirim membuat cabang baru (edit prompt).

export function Composer({ conversationId }: { conversationId: string | null }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  // Draf disimpan per percakapan di store UI, agar tidak hilang saat pindah layar atau ke pengaturan.
  const draftKey = conversationId ?? "home";
  const text = useUi((s) => s.drafts[draftKey] ?? "");
  const setDraft = useUi((s) => s.setDraft);
  const setText = (v: string) => setDraft(draftKey, v);
  const navigate = useNavigate();
  const showToast = useUi((s) => s.showToast);
  const setModelSheet = useUi((s) => s.setModelSheet);
  // `undefined` selama memuat, agar kirim cepat setelah aplikasi dibuka tidak salah dialihkan.
  const providerCount = useLiveQuery(() => db.providers.count(), []);
  const busy = useLive((s) => (conversationId ? !!s.active[conversationId] : false));
  const [sending, setSending] = useState(false);
  const online = useOnline();
  const editing = useUi((s) => (conversationId && s.editing && s.editing.conversationId === conversationId ? s.editing : null));
  const endEdit = useUi((s) => s.endEdit);
  useBackToClose(!!editing, endEdit);

  // Masuk mode edit: fokus ke composer dengan kursor di akhir teks.
  const editingId = editing?.messageId;
  useEffect(() => {
    const el = ref.current;
    if (!editingId || !el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [editingId]);
  const canSend = text.trim().length > 0 && !busy && !sending && providerCount !== undefined;

  // Tinggi textarea mengikuti isi, maksimal 6 baris.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 6 * 24)}px`;
    el.classList.toggle("composer-overflow", el.scrollHeight > el.clientHeight + 1);
  }, [text]);

  const send = async () => {
    if (!canSend) return;
    if (providerCount === 0) {
      showToast(COPY.noProvider);
      navigate("/settings/providers/new");
      return;
    }
    setSending(true);
    haptic.tap();
    void ensureNotificationPermission();
    try {
      if (editing && conversationId) {
        await editMessage(conversationId, editing.messageId, text);
        endEdit();
        return;
      }
      const id = await sendMessage(conversationId, text);
      setText("");
      if (id !== conversationId) navigate(`/c/${id}`, { replace: !!conversationId });
    } catch (e) {
      if (e instanceof BusyError) {
        showToast(e.message);
      } else if (e instanceof NoModelError) {
        showToast(COPY.pickModelFirst);
        setModelSheet(true);
      } else {
        showToast(String((e as Error).message ?? e));
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="pb-safe shrink-0 bg-bg px-3 pt-2">
      {!online && (
        <div className="anim-fade mb-1.5 flex items-center gap-2 px-2 text-[12.5px] text-muted" role="status">
          <WifiOff size={14} />
          {COPY.offline}
        </div>
      )}
      {editing && (
        <div className="anim-fade mb-1.5 flex items-center gap-2 px-2 text-[12.5px] text-muted">
          <Pencil size={14} />
          <span className="flex-1">Mengedit pesan</span>
          <button type="button" onClick={endEdit} className="ripple -mr-1 flex items-center gap-1 rounded-pill px-2.5 py-1 font-medium text-fg">
            <X size={14} /> Batal
          </button>
        </div>
      )}
      <div className="mb-3.5 flex items-end gap-2.5 rounded-lg border border-line bg-surface py-2.5 pr-2.5 pl-4 transition-colors duration-200 focus-within:border-muted">
        {/* Jarak vertikal memakai margin, bukan padding textarea: saat isi digulir, teks terpotong rapi
            di dalam kotak, tidak menempel ke garis tepi composer. */}
        <textarea
          ref={ref}
          rows={1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={busy ? COPY.composerStreaming : COPY.composerPlaceholder}
          aria-label="Pesan untuk Mei"
          className="my-2 max-h-36 min-h-6 flex-1 resize-none bg-transparent py-0 text-[15.5px] leading-6 text-fg outline-none placeholder:text-muted"
        />
        {busy && conversationId ? (
          <button
            type="button"
            aria-label="Hentikan"
            onClick={() => {
              haptic.tap();
              void stopConversation(conversationId);
            }}
            className="press anim-pop grid size-10 shrink-0 place-items-center rounded-full bg-fg text-on-accent"
          >
            <Square size={14} fill="currentColor" />
          </button>
        ) : (
          <button
            type="button"
            aria-label={editing ? "Kirim versi baru" : "Kirim"}
            onClick={() => void send()}
            disabled={!canSend}
            className={`press grid size-10 shrink-0 place-items-center rounded-full bg-fg text-on-accent transition-[opacity,transform] duration-200 disabled:opacity-30 ${canSend ? "scale-100" : "scale-90"}`}
          >
            <ArrowUp size={20} strokeWidth={2.2} />
          </button>
        )}
      </div>
    </div>
  );
}
