import { ChevronDown, Clock, Copy, Info, ListEnd, RefreshCw, Share2, TriangleAlert } from "lucide-react";
import { memo, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { Button, IconButton } from "../../../components/ui/controls";
import { MeiMark } from "../../../components/ui/MeiMark";
import { db } from "../../../core/db/db";
import type { Conversation, Message, Model, Provider } from "../../../core/db/types";
import { copyText, haptic, shareText } from "../../../core/platform/native";
import { currentQuota, useLive, type LiveMessage } from "../../../stores/live";
import { useUi } from "../../../stores/ui";
import { alternativeFree } from "../../models/model-utils";
import { COPY } from "../../persona/microcopy";
import { MarkdownRenderer } from "../../response/MarkdownRenderer";
import { stripImageMarkers } from "../../images/markers";
import { markStateFor } from "../mark-state";
import { BusyError, continueMessage, NoModelError, regenerateMessage, retryMessage, stopConversation } from "../chat.service";
import { useLongPress } from "../../../components/ui/useLongPress";
import { BranchNav, type Branch } from "./BranchNav";
import { Sources } from "./Sources";
import { DocContext } from "../../documents/DocContext";
import { ToolSteps } from "./ToolSteps";
import { ApprovalCards } from "./ApprovalCard";
import { PhoneOutputs } from "./PhoneCards";
import { MemoryChips } from "./MemoryChips";
import { splitAnswer } from "../split-answer";
import { MEMORY_TOOLS } from "../../tools/memory-tools";
import { stripChoices } from "../../response/choices";
import { WaitingLine } from "./WaitingLine";
import { ACTION_LABEL, errorCopy, type ErrorAction } from "../error-copy";

// Pesan Mei (docs/DESIGN.md 5): blok "Berpikir", jawaban Markdown, aksi, dan pemberitahuan.

interface Props {
  message: Message;
  conversation: Conversation;
  models: Model[];
  providers: Provider[];
  address: string;
  /** Alternatif jawaban ini (hasil regenerate). */
  branch: Branch;
  /** Jawaban terakhir di cabang yang tampil (Continue hanya untuk jawaban terakhir). */
  isLast: boolean;
  /** Mei sedang menjawab di percakapan ini. */
  busy: boolean;
}

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

/** Di-memo: saat streaming, hanya pesan yang sedang mengalir yang dirender ulang. */
export const AssistantMessage = memo(function AssistantMessage({ message: m, conversation, models, providers, address, branch, isLast, busy }: Props) {
  const live: LiveMessage | undefined = useLive((s) => s.messages[m.id]);
  const rate = useLive((s) => s.rates[`${m.providerId}::${m.modelId}`]);
  const streaming = m.status === "streaming";
  const queued = m.status === "queued";
  const text = streaming && live ? live.text : m.content;
  const reasoning = streaming && live ? live.reasoning : (m.reasoning ?? "");
  const reasoningMs = streaming && live ? live.reasoningMs : (m.reasoningMs ?? null);
  const thinking = streaming && !text && (!!reasoning || !live);
  // Belum ada teks jawaban, atau alat sedang berjalan setelah teks pembuka: baris Mei menampilkan
  // kalimat "sedang bekerja" (berpikir, alat, atau menunggu persetujuan).
  const waiting = streaming && (!text || !!m.toolSteps?.some((s) => s.status === "running"));
  const now = useNow(thinking || queued);
  const [open, setOpen] = useState(false);
  const canReply = isLast && !busy && !streaming && !queued;
  const docCtx = useMemo(() => ({ conversationId: conversation.id, canReply }), [conversation.id, canReply]);
  // Langkah ingatan tampil sebagai chip "Diingat", bukan di baris alat.
  const toolSteps = useMemo(() => (m.toolSteps ?? []).filter((s) => !MEMORY_TOOLS.has(s.name) || s.status === "error"), [m.toolSteps]);
  const segments = useMemo(() => splitAnswer(text, toolSteps), [text, toolSteps]);

  const model = models.find((x) => x.providerId === m.providerId && x.modelId === m.modelId);
  const provider = providers.find((p) => p.id === m.providerId);
  const modelName = model?.name ?? m.modelId ?? "model";

  const secs = reasoningMs !== null ? Math.max(1, Math.round(reasoningMs / 1000)) : live?.reasoningStart ? Math.max(1, Math.round((now - live.reasoningStart) / 1000)) : null;

  return (
    <div className="text-[15px] leading-[1.6]">
      {/* Baris utama (mockup v1.2 nomor 16–17): tanda Mei dan status. Nama model ada di dalam panel
          berpikir dan di Info, agar baris ini tetap ringkas. Panahnya sejajar dengan baris alat. */}
      <button
        type="button"
        disabled={!reasoning}
        onClick={() => setOpen(!open)}
        aria-expanded={reasoning ? open : undefined}
        className={`flex h-[30px] w-full items-center gap-2 text-left text-[13px] ${open ? "text-fg" : "text-muted"}`}
      >
        <span className="grid w-[18px] shrink-0 place-items-center">
          <MeiMark size={18} state={markStateFor(m, !!text)} />
        </span>
        {waiting ? (
          <WaitingLine seed={m.id} startedAt={m.createdAt} steps={m.toolSteps} address={address} reasoning={!!reasoning && !m.toolSteps?.some((x) => x.status === "running")} />
        ) : reasoning ? (
          <span>{`Berpikir ${secs ?? 1} dtk`}</span>
        ) : (
          <span>Mei</span>
        )}
        {reasoning && <ChevronDown size={14} className={`mr-0.5 ml-auto shrink-0 transition-transform duration-300 ${open ? "rotate-180" : ""}`} />}
      </button>

      {reasoning && (
        <div className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[var(--ease-standard)] ${open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
          <div className="overflow-hidden">
            <div className="mt-0.5 mb-2.5 ml-[7px] border-l-2 border-line pl-[17px]">
              <div className="mb-1 text-[11.5px] text-muted">
                Model <span className="font-medium text-fg">{model?.modelId ?? m.modelId ?? modelName}</span>
              </div>
              <p className="text-[13.5px] leading-[1.55] whitespace-pre-wrap text-muted">{reasoning}</p>
            </div>
          </div>
        </div>
      )}

      {/* Alur jawaban: teks pembuka, langkah alat di titik alat dipanggil, lalu jawaban berlanjut. */}
      <DocContext.Provider value={docCtx}>
        {segments.map((seg, i) =>
          seg.kind === "text" ? (
            <MarkdownRenderer key={`t${seg.at}`} text={seg.text} streaming={streaming && i === segments.length - 1} sources={m.sources} />
          ) : (
            <div key={`s${seg.at}`} className={seg.at > 0 ? "mt-2" : ""}>
              <ToolSteps steps={seg.steps} answering={seg.answered} />
              <PhoneOutputs steps={seg.steps} draftKey={conversation.id} />
              <ApprovalCards steps={seg.steps} messageId={m.id} conversationId={conversation.id} streaming={streaming} />
            </div>
          ),
        )}
      </DocContext.Provider>
      {!streaming && !queued && text && m.sources && m.sources.length > 0 && <Sources sources={m.sources} />}
      {!streaming && m.toolSteps?.some((s) => s.output?.type === "memory") && <MemoryChips steps={m.toolSteps} />}

      {m.status === "stopped" && <p className="mt-1 text-[12.5px] text-muted">{COPY.stopped}</p>}

      {!streaming && !queued && text && <Actions message={m} conversation={conversation} branch={branch} isLast={isLast} busy={busy} />}
      {!streaming && !queued && !text && branch.siblings.length > 1 && (
        <div className="-ml-2 mt-1">
          <BranchNav conversationId={conversation.id} branch={branch} disabled={busy} />
        </div>
      )}

      {(queued || m.status === "error" || m.status === "interrupted") && m.error && (
        <Notice
          message={m}
          conversation={conversation}
          models={models}
          address={address}
          providerName={provider?.name ?? "provider"}
          modelName={modelName}
          limit={currentQuota(rate)?.limit ?? rate?.limit ?? null}
          now={now}
          canContinue={isLast && !!m.content.trim()}
        />
      )}

      {m.contextTrimmed && m.status === "complete" && <p className="mt-1.5 text-[12px] text-muted">{COPY.contextTrimmed}</p>}
    </div>
  );
});

function Notice({
  message: m,
  conversation,
  models,
  address,
  providerName,
  modelName,
  limit,
  now,
  canContinue,
}: {
  message: Message;
  conversation: Conversation;
  models: Model[];
  address: string;
  providerName: string;
  modelName: string;
  limit: number | null;
  now: number;
  canContinue: boolean;
}) {
  const navigate = useNavigate();
  const setModelSheet = useUi((s) => s.setModelSheet);
  const queued = m.status === "queued";
  const err = m.error!;
  const code = !queued && err.code === "rate_limit" ? "rate_limit_final" : err.code;
  const copy = errorCopy(code, { provider: providerName, model: modelName, address, gatewayMessage: err.message, limit });
  const alt = alternativeFree(models, conversation.modelRef);
  const remaining = queued && err.retryAt ? Math.max(0, Math.ceil((err.retryAt - now) / 1000)) : null;
  const providerId = m.providerId;

  const run = async (a: ErrorAction) => {
    switch (a) {
      case "retry":
        return retryMessage(conversation.id, m.id);
      case "continue":
        return continueMessage(conversation.id, m.id).catch(() => {});
      case "open_provider":
      case "test_connection":
        return navigate(providerId ? `/settings/providers/${providerId}` : "/settings/providers");
      case "pick_free":
        if (queued) await stopConversation(conversation.id);
        return alt ? retryMessage(conversation.id, m.id, { modelRef: alt.id }) : setModelSheet(true);
      case "pick_model":
        if (queued) await stopConversation(conversation.id);
        return setModelSheet(true);
      case "cancel":
        return stopConversation(conversation.id);
      case "retry_no_limit":
        await db.conversations.update(conversation.id, { params: { ...conversation.params, maxTokens: undefined } });
        return retryMessage(conversation.id, m.id);
      case "lower_reasoning": {
        const model = models.find((x) => x.id === conversation.modelRef);
        const levels = model?.reasoningLevels ?? [];
        const lowest = ["none", "minimal", "low"].find((l) => levels.includes(l)) ?? levels[0] ?? "low";
        await db.conversations.update(conversation.id, { params: { ...conversation.params, reasoningEffort: lowest } });
        return retryMessage(conversation.id, m.id);
      }
    }
  };

  const label = (a: ErrorAction) => (a === "pick_free" && alt ? `Pakai ${alt.name}` : a === "retry" && continuable ? "Ulang dari awal" : ACTION_LABEL[a]);
  // Jawaban yang sudah sebagian masuk bisa dilanjutkan, kecuali masalahnya ada di key, kredit, atau model.
  const continuable = canContinue && !queued && !["auth", "credit", "model_not_found", "missing_key", "no_model", "reasoning_exhausted"].includes(code);
  const base = copy.actions.filter((a) => !(a === "pick_free" && !alt && copy.actions.includes("pick_model")));
  const actions: ErrorAction[] = continuable ? ["continue", ...base] : base;

  return (
    <div className="mt-1 rounded-md border border-warn-line bg-warn-bg p-3.5">
      <div className="mb-1.5 flex items-center gap-2 text-[14.5px] font-semibold">
        {queued ? <Clock size={18} className="text-warn" /> : <TriangleAlert size={18} className="text-warn" />}
        {copy.title}
      </div>
      <p className="mb-3 text-[14px] leading-[1.5]">{copy.body}</p>
      {remaining !== null && (
        <div className="mb-3 text-[26px] font-medium tracking-[0.02em] text-warn tabular-nums">
          {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {actions.map((a, i) => (
          <Button key={a} variant={i === 0 ? "primary" : "secondary"} className="px-3.5 py-2 text-[13.5px]" onClick={() => void run(a)}>
            {label(a)}
          </Button>
        ))}
      </div>
    </div>
  );
}

/**
 * Aksi di bawah jawaban (docs/DESIGN.md 5): salin, ulangi, bagikan, info, Lanjutkan untuk jawaban
 * yang terpotong, dan navigasi cabang di kanan. Tekan lama tombol ulangi untuk memilih model lain.
 */
function Actions({ message: m, conversation, branch, isLast, busy }: { message: Message; conversation: Conversation; branch: Branch; isLast: boolean; busy: boolean }) {
  const showToast = useUi((s) => s.showToast);
  const setInfo = useUi((s) => s.setInfoMessage);
  const setModelSheet = useUi((s) => s.setModelSheet);
  const setRegenFor = useUi((s) => s.setRegenFor);
  const canContinue = isLast && !busy && (m.finishReason === "length" || m.status === "stopped");

  const regenerate = () => {
    haptic.tap();
    regenerateMessage(conversation.id, m.id).catch((e) => {
      if (e instanceof NoModelError) {
        showToast(COPY.pickModelFirst);
        setModelSheet(true);
      } else if (e instanceof BusyError) showToast(e.message);
      else showToast(String((e as Error)?.message ?? e));
    });
  };
  const press = useLongPress(() => {
    if (!busy) setRegenFor({ conversationId: conversation.id, messageId: m.id });
  });

  return (
    <div className="anim-fade -ml-2 mt-1 flex items-center text-muted">
      <IconButton
        label="Salin"
        className="size-9 text-muted"
        onClick={() => {
          haptic.tap();
          void copyText(stripChoices(stripImageMarkers(m.content))).then((ok) => showToast(ok ? "Tersalin" : "Gagal menyalin"));
        }}
      >
        <Copy size={17} />
      </IconButton>
      <IconButton
        label="Ulangi jawaban (tekan lama untuk model lain)"
        className="size-9 text-muted select-none disabled:opacity-35"
        disabled={busy}
        {...press.handlers}
        onClick={() => {
          if (!press.fired()) regenerate();
        }}
      >
        <RefreshCw size={17} />
      </IconButton>
      <IconButton
        label="Bagikan"
        className="size-9 text-muted"
        onClick={() => void shareText(stripChoices(stripImageMarkers(m.content))).then((r) => r === "copied" && showToast("Tersalin untuk dibagikan"))}
      >
        <Share2 size={17} />
      </IconButton>
      <IconButton label="Info" className="size-9 text-muted" onClick={() => setInfo(m.id)}>
        <Info size={17} />
      </IconButton>
      {canContinue && (
        <button
          type="button"
          onClick={() => {
            haptic.tap();
            void continueMessage(conversation.id, m.id).catch(() => {});
          }}
          className="ripple ml-1 flex items-center gap-1.5 rounded-pill border border-line px-3 py-1.5 text-[13px] font-medium text-fg"
        >
          <ListEnd size={15} /> Lanjutkan
        </button>
      )}
      <div className="ml-auto">
        <BranchNav conversationId={conversation.id} branch={branch} disabled={busy} />
      </div>
    </div>
  );
}
