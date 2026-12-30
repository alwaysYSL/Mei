import { ArrowUp, ChevronDown, Image as ImageIcon, ImagePlus, LoaderCircle, Video, WandSparkles, X } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { IconButton } from "../../components/ui/controls";
import { haptic } from "../../core/platform/native";
import { useUi } from "../../stores/ui";
import { setKind, useImagineChoice, useImagineDraft } from "./draft";
import { buildInput, estimate, fmtCost, fmtCredits, refLimit, summary } from "./models";
import { probeRefs, refInputs } from "./job-utils";
import { ImagineOptionsSheet } from "./ImagineOptionsSheet";
import { PromptHelperSheet } from "./PromptHelperSheet";
import { submit } from "./runner";

// Composer Imagine (docs/BLUEPRINT.md 15.W): gambar referensi, prompt, pilihan Gambar/Video (ikon
// saja), tambah gambar, Bantu prompt, ringkasan pengaturan, kirim. Perkiraan kredit di atasnya.

export function ImagineComposer({ hasKey, credits, onSent }: { hasKey: boolean | null; credits: number | null; onSent?: () => void }) {
  const navigate = useNavigate();
  const showToast = useUi((s) => s.showToast);
  const d = useImagineDraft();
  const ready = d.refs.filter((r) => r.status === "ready");
  const busy = d.refs.some((r) => r.status === "processing");
  const { kind, family, options } = useImagineChoice(ready.length);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [helperOpen, setHelperOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const limit = refLimit(family, options);
  const est = estimate(family, options, ready.length);

  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 144)}px`;
  }, [d.prompt]);

  const send = async () => {
    // Kunci kie.ai hanya dibutuhkan untuk model kie.ai; model provider memakai API key provider.
    if (!family.provider && !hasKey) return navigate("/settings/tools/imagine");
    const refs = refInputs(ready, !!family.taskRef);
    const first = family.frames ? d.firstFrame : null;
    const last = family.frames && !options.loop ? d.lastFrame : null;
    const prompt = d.prompt;
    try {
      if (family.provider) {
        if (!prompt.trim()) throw new Error("Tulis prompt dulu.");
        if (refs.length > family.maxRefs) throw new Error(family.maxRefs ? `Model ini menerima paling banyak ${family.maxRefs} gambar.` : "Model ini tidak menerima gambar.");
      } else buildInput(family, prompt, options, probeRefs(refs, !!first, !!last));
    } catch (e) {
      return showToast((e as Error).message);
    }
    haptic.tap();
    setSending(true);
    try {
      await submit({
        family: family.id,
        kind,
        action: d.action,
        prompt,
        options,
        parentId: d.parentId,
        estimate: est,
        refs,
        firstFrame: first ? { blob: first.blob } : null,
        lastFrame: last ? { blob: last.blob } : null,
        build: (u) => buildInput(family, prompt, options, { urls: u.refs, task: u.task, firstFrame: u.first, lastFrame: u.last }),
        provider: family.provider ? family : undefined,
      });
      d.reset();
      onSent?.();
    } finally {
      setSending(false);
    }
  };

  const canSend = !sending && !busy && (d.prompt.trim().length > 0 || (kind === "video" && family.id === "grok-video" && ready.length > 0));

  return (
    <div className="pb-safe shrink-0 bg-bg px-3 pt-1">
      <div className="flex items-center justify-between gap-3 px-3 pb-1.5 text-[12px] text-muted">
        <span className="truncate">
          {family.name}
          {family.id === "grok-image" && ready.length === 0 ? " · 2 gambar" : ""}
          {family.provider ? ` · ${family.provider.providerName}` : ""}
        </span>
        <span className="shrink-0">
          {est === null ? (
            "harga belum diketahui"
          ) : (
            <>
              ± <b className="font-semibold text-fg">{fmtCost(est, family.currency)}</b>
            </>
          )}
          {!family.provider && credits !== null && ` · sisa ${fmtCredits(credits)}`}
        </span>
      </div>
      <div className="mb-3.5 rounded-[26px] border border-line bg-surface px-2 pt-2 pb-2 transition-colors duration-200 focus-within:border-muted">
        {d.refs.length > 0 && (
          <div className="flex gap-2 overflow-x-auto px-1 pb-1.5">
            {d.refs.map((r, i) => (
              <div key={r.id} className="relative size-14 shrink-0 overflow-hidden rounded-[14px] bg-surface-2">
                {r.status === "processing" ? (
                  <span className="grid size-full place-items-center text-muted">
                    <LoaderCircle size={18} className="animate-spin" />
                  </span>
                ) : (
                  <img src={r.preview} alt="" className="size-full object-cover" />
                )}
                <span className="absolute bottom-1 left-1 rounded-md bg-black/60 px-1 font-mono text-[10px] text-white">@image{i + 1}</span>
                <button type="button" aria-label="Hapus gambar" onClick={() => d.removeRef(r.id)} className="absolute top-1 right-1 grid size-5 place-items-center rounded-full bg-black/60 text-white">
                  <X size={12} strokeWidth={3} />
                </button>
              </div>
            ))}
          </div>
        )}
        <textarea
          ref={area}
          rows={1}
          value={d.prompt}
          onChange={(e) => d.setPrompt(e.target.value)}
          placeholder={kind === "video" ? "Jelaskan video yang mau dibuat…" : "Jelaskan gambar yang mau dibuat…"}
          className="mx-2 my-1.5 block max-h-36 min-h-6 w-[calc(100%-16px)] resize-none bg-transparent py-0 text-[15.5px] leading-6 text-fg outline-none placeholder:text-muted"
        />
        <div className="flex items-center gap-1.5">
          <div role="radiogroup" aria-label="Jenis" className="flex shrink-0 rounded-full bg-surface-2 p-[3px]">
            {(["image", "video"] as const).map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={kind === k}
                aria-label={k === "image" ? "Gambar" : "Video"}
                title={k === "image" ? "Gambar" : "Video"}
                onClick={() => {
                  haptic.tap();
                  void setKind(k);
                }}
                className={`grid size-[30px] place-items-center rounded-full ${kind === k ? "bg-ac-ctrl text-on-ac-ctrl" : "text-muted"}`}
              >
                {k === "image" ? <ImageIcon size={16} /> : <Video size={16} />}
              </button>
            ))}
          </div>
          <IconButton label="Tambah gambar" className="size-9 text-muted" disabled={d.refs.length >= limit} onClick={() => input.current?.click()}>
            <ImagePlus size={19} />
          </IconButton>
          <IconButton label="Bantu prompt" className="size-9 text-muted" onClick={() => setHelperOpen(true)}>
            <WandSparkles size={19} />
          </IconButton>
          <button type="button" onClick={() => setOptionsOpen(true)} className="ripple flex h-[34px] min-w-0 items-center gap-1 rounded-pill bg-surface-2 pr-2 pl-3 text-[13px] font-medium">
            <span className="truncate">{summary(family, options)}</span>
            <ChevronDown size={15} className="shrink-0 text-muted" />
          </button>
          <span className="flex-1" />
          <button
            type="button"
            aria-label="Buat"
            disabled={!canSend}
            onClick={() => void send()}
            className="press grid size-10 shrink-0 place-items-center rounded-full bg-ac-send text-on-ac-send disabled:opacity-30"
          >
            {sending ? <LoaderCircle size={19} className="animate-spin" /> : <ArrowUp size={20} />}
          </button>
        </div>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) void d.addFiles(e.target.files, limit);
          e.target.value = "";
        }}
      />
      <ImagineOptionsSheet open={optionsOpen} onClose={() => setOptionsOpen(false)} refCount={ready.length} hasUploads={refInputs(ready, !!family.taskRef).some((r) => !r.task)} />
      <PromptHelperSheet
        open={helperOpen}
        onClose={() => setHelperOpen(false)}
        initial={d.prompt}
        ctx={{ family, options, refCount: ready.length, action: d.action === "animate" || d.action === "edit" ? d.action : "create" }}
        onUse={(p) => d.setPrompt(p)}
      />
    </div>
  );
}
