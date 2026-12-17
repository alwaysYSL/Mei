import { useLiveQuery } from "dexie-react-hooks";
import { ArrowUp, Camera, FileText, Globe, Image as ImageIcon, Mic, Pencil, Plus, Square, WifiOff, X } from "lucide-react";
import { isNative } from "../../../core/platform";
import { useVoice } from "../../voice/useVoice";
import { HoldBar, HoldMic, LockedBar, VoiceTranscript } from "../../voice/VoiceUi";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { Button, IconButton } from "../../../components/ui/controls";
import { Dialog, Sheet } from "../../../components/ui/overlay";
import { useBackToClose } from "../../../components/ui/useBackToClose";
import { db } from "../../../core/db/db";
import { useConversation } from "../../../core/db/repositories/conversations";
import { useModel } from "../../../core/db/repositories/providers";
import { useSettings } from "../../../core/db/repositories/settings";
import { haptic } from "../../../core/platform/native";
import { useOnline } from "../../../core/platform/online";
import { useLive } from "../../../stores/live";
import { useUi } from "../../../stores/ui";
import { AttachmentTray } from "../../attachments/AttachmentTray";
import { attachFiles } from "../../attachments/attach";
import { DOCUMENT_ACCEPT, MAX_ATTACHMENTS, type PendingAttachment } from "../../attachments/process";
import { effectiveCapabilities, isFree } from "../../models/mappers";
import { readSecret } from "../../../core/platform/secrets";
import { searchKeyName } from "../../tools/search";
import { COPY } from "../../persona/microcopy";
import { ensureNotificationPermission } from "../background";
import { BusyError, editMessage, NoModelError, sendMessage, stopConversation } from "../chat.service";

// Composer (docs/DESIGN.md 5). Saat Mei menjawab, tombol kirim berubah menjadi tombol stop.
// Mode edit: teks pesan lama dimuat ke sini; mengirim membuat cabang baru (edit prompt). Lampiran
// pesan asli ikut ke versi editan.
// Lampiran (docs/BLUEPRINT.md 15.B): tombol + membuka Galeri, Kamera, dan File. File diproses di HP
// (gambar dikompres, dokumen dibaca) sebelum bisa dikirim.
// Tata letak B (disepakati 17 Desember 2026): kotak teks selebar penuh, di bawahnya baris tombol
// + · Internet · kirim. Ikon internet meminta Mei mencari di web untuk pesan ini.

const NO_PENDING: PendingAttachment[] = [];

export function Composer({ conversationId }: { conversationId: string | null }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  // Draf disimpan per percakapan di store UI, agar tidak hilang saat pindah layar atau ke pengaturan.
  const draftKey = conversationId ?? "home";
  const text = useUi((s) => s.drafts[draftKey] ?? "");
  const draftText = text;
  const setDraft = useUi((s) => s.setDraft);
  const setText = (v: string) => setDraft(draftKey, v);
  const navigate = useNavigate();
  const showToast = useUi((s) => s.showToast);
  const setModelSheet = useUi((s) => s.setModelSheet);
  // `undefined` selama memuat, agar kirim cepat setelah aplikasi dibuka tidak salah dialihkan.
  const providerCount = useLiveQuery(() => db.providers.count(), []);
  const busy = useLive((s) => (conversationId ? !!s.active[conversationId] : false));
  // Garis kilau di tepi atas composer selama Mei bekerja dan belum menulis (mockup v1.2 nomor 24).
  const working = useLive((s) => {
    const id = conversationId ? s.active[conversationId] : undefined;
    return !!id && !s.messages[id]?.text;
  });
  const [sending, setSending] = useState(false);
  const online = useOnline();
  const editing = useUi((s) => (conversationId && s.editing && s.editing.conversationId === conversationId ? s.editing : null));
  const endEdit = useUi((s) => s.endEdit);
  useBackToClose(!!editing, endEdit);

  const pending = useUi((s) => s.pending[draftKey] ?? NO_PENDING);
  const removePending = useUi((s) => s.removePending);
  const clearPending = useUi((s) => s.clearPending);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [visionAsk, setVisionAsk] = useState(false);
  const gallery = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const conversation = useConversation(conversationId ?? undefined);
  const settings = useSettings();
  const model = useModel((conversationId ? conversation?.modelRef : null) ?? settings?.defaultModelRef ?? null);
  const ready = pending.filter((a) => a.status === "ready");
  const web = useUi((s) => s.web);
  const setWeb = useUi((s) => s.setWeb);
  const toolCapable = !model || effectiveCapabilities(model).tools !== false;
  const webOn = web && toolCapable;

  const toggleWeb = async () => {
    haptic.tap();
    if (web) return setWeb(false);
    if (!toolCapable) return showToast(COPY.webUnsupported);
    if (settings && (await readSecret(searchKeyName(settings.searchProvider))).status !== "ok") {
      showToast(COPY.webNoKey);
      navigate("/settings/tools/web");
      return;
    }
    setWeb(true);
  };
  const processing = pending.some((a) => a.status === "processing");

  // Masuk mode edit: fokus ke composer dengan kursor di akhir teks.
  const editingId = editing?.messageId;
  useEffect(() => {
    const el = ref.current;
    if (!editingId || !el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [editingId]);

  const hasContent = text.trim().length > 0 || (!editing && ready.length > 0);
  const canSend = hasContent && !(processing && !editing) && !busy && !sending && providerCount !== undefined;


  // Tinggi textarea mengikuti isi, maksimal 6 baris.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 6 * 24)}px`;
    el.classList.toggle("composer-overflow", el.scrollHeight > el.clientHeight + 1);
  }, [text]);

  const pick = (list: FileList | null) => {
    if (!list?.length) return;
    if (attachFiles(draftKey, Array.from(list)) > 0) showToast(`Maksimal ${MAX_ATTACHMENTS} lampiran per pesan.`);
  };

  const openInput = (input: HTMLInputElement | null) => {
    setPickerOpen(false);
    if (!input) return;
    input.value = "";
    input.click();
  };

  const send = async (opts: { dropImages?: boolean; text?: string } = {}) => {
    // Teks dari dikte dikirim langsung, sebelum state draf sempat diperbarui.
    const text = opts.text ?? draftText;
    if (opts.text === undefined ? !canSend : !opts.text.trim() || busy || sending || providerCount === undefined) return;
    // Model yang diketahui tidak bisa membaca gambar: tanya dulu (docs/BLUEPRINT.md 15.B).
    if (!opts.dropImages && !editing && model && effectiveCapabilities(model).vision === false && ready.some((a) => a.kind === "image")) {
      setVisionAsk(true);
      return;
    }
    const toSend = opts.dropImages ? ready.filter((a) => a.kind !== "image") : ready;
    if (!text.trim() && !toSend.length && !editing) return;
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
      const id = await sendMessage(conversationId, text, toSend, { web: webOn });
      setText("");
      clearPending(draftKey);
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

  // Input suara (docs/BLUEPRINT.md 15.M): kotak kosong = tombol mic; tahan juga saat ada teks.
  const voiceOn = isNative && !busy && !sending;
  const micMode = voiceOn && !hasContent && !editing;
  const voice = useVoice({
    enabled: voiceOn,
    onTap: () => {
      if (canSend) void send();
      else if (micMode) showToast("Tahan untuk bicara");
    },
    onResult: (spoken, sendNow) => {
      const cur = useUi.getState().drafts[draftKey] ?? "";
      const next = cur.trim() ? `${cur.trimEnd()} ${spoken}` : spoken;
      setText(next);
      // Panah saat terkunci: langsung kirim.
      if (sendNow) void send({ text: next });
    },
    onMessage: showToast,
  });
  const listening = voice.state.mode !== "idle";
  const stopPressed = useRef(false);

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
      {webOn && model && isFree(model) && (
        <div className="anim-fade mb-1.5 flex items-center gap-2 px-2 text-[12.5px] text-muted">
          <Globe size={14} />
          {COPY.webFreeModel}
        </div>
      )}
      <div className="relative mb-3.5 rounded-[26px] border border-line bg-surface px-2 pt-1.5 pb-2 transition-colors duration-200 focus-within:border-muted">
        {working && <span className="composer-glow anim-fade" aria-hidden="true" />}
        {!editing && (
          <div className="px-1">
            <AttachmentTray items={pending} contextLength={model?.contextLength ?? null} onRemove={(id) => removePending(draftKey, id)} />
          </div>
        )}
        {/* Jarak vertikal memakai margin, bukan padding textarea: saat isi digulir, teks terpotong rapi
            di dalam kotak, tidak menempel ke garis tepi composer. */}
        <textarea
          ref={ref}
          rows={1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={busy ? COPY.composerStreaming : COPY.composerPlaceholder}
          aria-label="Pesan untuk Mei"
          className={`mx-2 my-2 block max-h-36 min-h-6 w-[calc(100%-16px)] resize-none bg-transparent py-0 text-[15.5px] leading-6 text-fg outline-none placeholder:text-muted ${listening ? "hidden" : ""}`}
        />
        {listening && <VoiceTranscript base={text} state={voice.state} />}
        {listening && voice.state.mode === "locked" && (
          <LockedBar
            state={voice.state}
            onCancel={voice.cancel}
            onDone={() => voice.finish(false)}
            onSend={() => {
              haptic.tap();
              voice.finish(true);
            }}
          />
        )}
        {/* Saat ditahan, baris ini tetap terpasang: tombolnya memegang gestur jari. */}
        <div className={`flex items-center gap-1 ${voice.state.mode === "locked" ? "hidden" : ""}`}>
          {voice.state.mode === "hold" && <HoldBar state={voice.state} />}
          {!editing && !listening && (
            <>
              <IconButton label="Lampirkan" className="size-9 text-muted" onClick={() => setPickerOpen(true)} disabled={pending.length >= MAX_ATTACHMENTS}>
                <Plus size={22} strokeWidth={1.9} />
              </IconButton>
              <button
                type="button"
                aria-pressed={webOn}
                onClick={() => void toggleWeb()}
                className={`ripple flex h-[34px] items-center gap-1.5 rounded-pill border pr-3 pl-2.5 text-[13px] transition-colors duration-200 ${
                  webOn ? "border-transparent bg-fg font-semibold text-on-accent" : `border-line text-muted ${toolCapable ? "" : "opacity-50"}`
                }`}
              >
                <Globe size={16} strokeWidth={1.9} />
                Internet
              </button>
            </>
          )}
          {!listening && <span className="flex-1" />}
          {busy && conversationId ? (
            <button
              key="stop"
              type="button"
              aria-label="Hentikan"
              // Ketukan kirim yang sama tidak boleh menghentikan jawaban: stop hanya jika jari juga
              // ditekan di tombol ini (atau lewat keyboard).
              onPointerDown={() => (stopPressed.current = true)}
              onClick={(e) => {
                if (!stopPressed.current && e.detail !== 0) return;
                stopPressed.current = false;
                haptic.tap();
                void stopConversation(conversationId);
              }}
              className="press anim-pop grid size-10 shrink-0 place-items-center rounded-full bg-fg text-on-accent"
            >
              <Square size={14} fill="currentColor" />
            </button>
          ) : (
            <button
              key="send"
              type="button"
              aria-label={micMode ? "Tahan untuk bicara" : editing ? "Kirim versi baru" : "Kirim"}
              onClick={voiceOn ? undefined : () => void send()}
              {...(voiceOn ? voice.handlers : {})}
              disabled={!canSend && !micMode}
              className={`press grid size-10 shrink-0 touch-none place-items-center rounded-full transition-[opacity,transform] duration-200 select-none disabled:opacity-30 ${
                micMode || listening ? "bg-surface-2 text-fg" : "bg-fg text-on-accent"
              } ${canSend || micMode || listening ? "scale-100" : "scale-90"} ${listening ? "opacity-0" : ""}`}
            >
              {micMode ? <Mic size={20} strokeWidth={2} /> : <ArrowUp size={20} strokeWidth={2.2} />}
            </button>
          )}
        </div>
        {/* Tombol mic membesar di bawah jari selama ditahan, dengan gembok di atasnya (mockup v1.4 nomor 2).
            Tombol aslinya tetap ada (tersembunyi) agar gestur penunjuk tidak terputus. */}
        {voice.state.mode === "hold" && <HoldMic state={voice.state} />}
      </div>

      <input ref={gallery} type="file" accept="image/*" multiple className="hidden" onChange={(e) => pick(e.target.files)} />
      <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => pick(e.target.files)} />
      <input ref={files} type="file" accept={DOCUMENT_ACCEPT} multiple className="hidden" onChange={(e) => pick(e.target.files)} />

      <Sheet open={pickerOpen} onClose={() => setPickerOpen(false)} title="Lampirkan">
        <div className="grid grid-cols-3 gap-2.5 pb-1">
          <PickerOption icon={<ImageIcon size={22} />} label="Galeri" onClick={() => openInput(gallery.current)} />
          <PickerOption icon={<Camera size={22} />} label="Kamera" onClick={() => openInput(camera.current)} />
          <PickerOption icon={<FileText size={22} />} label="File" onClick={() => openInput(files.current)} />
        </div>
        <p className="mt-2.5 text-[12.5px] leading-[1.45] text-muted">
          Gambar, PDF, DOCX, XLSX, PPTX, EPUB, atau file teks. Maksimal {MAX_ATTACHMENTS} lampiran, 20 MB per file. Gambar hanya terbaca oleh model yang mendukung gambar.
        </p>
      </Sheet>

      <Dialog open={visionAsk} onClose={() => setVisionAsk(false)} title="Model ini tidak bisa membaca gambar">
        <p className="mb-4 text-[14px] leading-[1.5] text-muted">
          {model?.name ?? "Model ini"} hanya menerima teks. Pilih model yang mendukung gambar, atau kirim tanpa gambar.
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            onClick={() => {
              setVisionAsk(false);
              void send({ dropImages: true });
            }}
          >
            Kirim tanpa gambar
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              setVisionAsk(false);
              setModelSheet(true);
            }}
          >
            Ganti model
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

function PickerOption({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="ripple flex flex-col items-center gap-2 rounded-md border border-line bg-surface py-4 text-[13.5px] font-medium">
      <span className="grid size-11 place-items-center rounded-full bg-surface-2">{icon}</span>
      {label}
    </button>
  );
}
