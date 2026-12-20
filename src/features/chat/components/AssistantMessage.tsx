import { ChevronRight, Clock, Copy, Info, ListEnd, RefreshCw, Share2, TriangleAlert } from "lucide-react";
import { memo, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { Button, IconButton } from "../../../components/ui/controls";
import { db } from "../../../core/db/db";
import type { Conversation, GhAvailability, Message, Model, Provider } from "../../../core/db/types";
import { copyText, haptic, shareText } from "../../../core/platform/native";
import { currentQuota, useLive, type LiveMessage } from "../../../stores/live";
import { useUi } from "../../../stores/ui";
import { alternativeFree } from "../../models/model-utils";
import { COPY } from "../../persona/microcopy";
import { MarkdownRenderer } from "../../response/MarkdownRenderer";
import { stripImageMarkers } from "../../images/markers";
import { BusyError, continueMessage, dismissWorkStop, NoModelError, regenerateMessage, resumeWork, retryMessage, stopConversation } from "../chat.service";
import { useLongPress } from "../../../components/ui/useLongPress";
import { BranchNav, type Branch } from "./BranchNav";
import { DocContext } from "../../documents/DocContext";
import { Activity } from "./ToolSteps";
import { SourcesPill } from "../../sources/SourcesSheet";
import { ApprovalCards } from "./ApprovalCard";
import { PhoneOutputs } from "./PhoneCards";
import { MemoryChips } from "./MemoryChips";
import { splitAnswer } from "../split-answer";
import { MEMORY_TOOLS } from "../../tools/memory-tools";
import { stripChoices } from "../../response/choices";
import { ACTION_LABEL, errorCopy, type ErrorAction } from "../error-copy";

// Pesan Mei (docs/DESIGN.md 5; alur v1.7 di docs/BLUEPRINT.md 15.R): blok Aktivitas (berpikir,
// catatan kerja, langkah alat), jawaban Markdown, kartu hasil di bawah jawaban, aksi, dan pemberitahuan.
// Blok Aktivitas kedua dan seterusnya hanya muncul setelah teks untuk pengguna di tengah pekerjaan
// (misalnya laporan setelah persetujuan).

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
  const now = useNow(thinking || queued || streaming);
  const canReply = isLast && !busy && !streaming && !queued;
  const idle = !busy && !streaming && !queued;
  const docCtx = useMemo(() => ({ conversationId: conversation.id, canReply, idle }), [conversation.id, canReply, idle]);
  // Langkah ingatan tampil sebagai chip "Diingat", bukan di blok Aktivitas.
  const toolSteps = useMemo(() => (m.toolSteps ?? []).filter((s) => !MEMORY_TOOLS.has(s.name) || s.status === "error"), [m.toolSteps]);
  const segments = useMemo(() => {
    const segs = splitAnswer(text, toolSteps);
    // Blok pertama selalu ada: membawa tanda Mei, status, dan isi berpikir.
    return segs[0]?.kind === "steps" && segs[0].at === 0 ? segs : [{ kind: "steps" as const, at: 0, steps: [], answered: !!text.trim() }, ...segs];
  }, [text, toolSteps]);
  const lastSteps = segments.reduce((n, seg, i) => (seg.kind === "steps" ? i : n), 0);
  const answering = streaming && segments.length - 1 > lastSteps;

  const model = models.find((x) => x.providerId === m.providerId && x.modelId === m.modelId);
  const provider = providers.find((p) => p.id === m.providerId);
  const modelName = model?.name ?? m.modelId ?? "model";

  const secs = reasoningMs !== null ? Math.max(1, Math.round(reasoningMs / 1000)) : live?.reasoningStart ? Math.max(1, Math.round((now - live.reasoningStart) / 1000)) : null;

  return (
    <div className="text-[15px] leading-[1.6]">
      {/* Alur jawaban: blok Aktivitas, jawaban, dan blok Aktivitas berikutnya jika ada laporan di tengah. */}
      <DocContext.Provider value={docCtx}>
        {segments.map((seg, i) =>
          seg.kind === "text" ? (
            <MarkdownRenderer key={`t${seg.at}`} text={seg.text} streaming={streaming && i === segments.length - 1} sources={m.sources} />
          ) : (
            <div key={`s${seg.at}`}>
              <Activity
                message={m}
                steps={seg.steps}
                first={i === 0}
                last={i === lastSteps}
                reasoning={i === 0 ? reasoning : ""}
                secs={secs}
                model={model?.modelId ?? m.modelId ?? modelName}
                live={streaming && i === lastSteps && !seg.answered}
                stopped={!streaming && i === lastSteps && seg.steps.length ? (m.workStop ?? null) : null}
                address={address}
                now={now}
                hasText={!!text}
              />
              <ApprovalCards steps={seg.steps} messageId={m.id} conversationId={conversation.id} streaming={streaming} />
            </div>
          ),
        )}
        {/* Kartu hasil hanya di bawah jawaban akhir (hasil terakhir per jenis). */}
        {(!streaming || answering) && <PhoneOutputs steps={toolSteps} draftKey={conversation.id} />}
      </DocContext.Provider>
      {!streaming && m.toolSteps?.some((s) => s.output?.type === "memory") && <MemoryChips steps={m.toolSteps} />}

      {m.status === "stopped" && <p className="mt-1 text-[12.5px] text-muted">{COPY.stopped}</p>}
      {!streaming && m.ghNote && m.ghNote !== "on" && <GhNote note={m.ghNote} />}
      {!streaming && !queued && m.workStop && isLast && <WorkStopNotice message={m} conversationId={conversation.id} busy={busy} />}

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

const GH_NOTE: Record<Exclude<GhAvailability, "on">, { text: string; action: string }> = {
  model: { text: "Model ini tidak bisa memakai alat, jadi Mei tidak membuka GitHub di jawaban ini. Jawaban di atas tidak berasal dari GitHub.", action: "Pilih model lain" },
  expired: { text: "Sesi GitHub habis, jadi Mei tidak membuka GitHub di jawaban ini. Jawaban di atas tidak berasal dari GitHub.", action: "Masuk lagi" },
  off: { text: "Alat GitHub sedang dimatikan, jadi Mei tidak membuka GitHub di jawaban ini.", action: "Buka pengaturan GitHub" },
  none: { text: "GitHub belum terhubung, jadi Mei tidak membuka GitHub di jawaban ini.", action: "Hubungkan GitHub" },
};

/** Alat GitHub tidak tersedia untuk jawaban yang membutuhkannya (v1.8): beri tahu pengguna, jangan diam. */
function GhNote({ note }: { note: Exclude<GhAvailability, "on"> }) {
  const navigate = useNavigate();
  const setModelSheet = useUi((s) => s.setModelSheet);
  const c = GH_NOTE[note];
  return (
    <div className="anim-fade mt-2.5 rounded-[16px] border border-warn-line bg-warn-bg px-3.5 py-3">
      <div className="flex items-start gap-2 text-[13px] leading-[1.5]">
        <TriangleAlert size={15} className="mt-[3px] shrink-0 text-warn" />
        {c.text}
      </div>
      <Button variant="secondary" className="mt-2.5 px-3.5 py-2 text-[13px]" onClick={() => (note === "model" ? setModelSheet(true) : navigate("/settings/tools/github"))}>
        {c.action}
      </Button>
    </div>
  );
}

/** Pekerjaan berhenti di batas putaran atau tanpa jawaban akhir (v1.7, mockup alur nomor 8). */
function WorkStopNotice({ message: m, conversationId, busy }: { message: Message; conversationId: string; busy: boolean }) {
  const showToast = useUi((s) => s.showToast);
  const limit = m.workStop === "limit";
  return (
    <div className="anim-fade mt-2.5 rounded-[16px] border border-warn-line bg-warn-bg px-3.5 py-3">
      <div className="flex items-center gap-2 text-[14px] font-semibold">
        <TriangleAlert size={16} className="text-warn" />
        {limit ? "Mei berhenti di batas putaran" : "Mei berhenti sebelum menjawab"}
      </div>
      <p className="mt-1 mb-2.5 text-[13px] leading-[1.5]">
        {limit ? "Pekerjaannya mungkin belum selesai. Lanjutkan untuk memberi Mei putaran tambahan." : "Langkahnya sudah jalan, tetapi jawaban akhirnya belum ditulis. Lanjutkan agar Mei menyelesaikannya."}
      </p>
      <div className="flex gap-2">
        <Button
          variant="primary"
          className="flex items-center gap-1 py-2 pr-3.5 pl-2.5 text-[13px]"
          disabled={busy}
          onClick={() => {
            haptic.tap();
            resumeWork(conversationId, m.id).catch((e) => showToast(e instanceof BusyError ? e.message : String((e as Error)?.message ?? e)));
          }}
        >
          <ChevronRight size={15} /> Lanjutkan
        </Button>
        <Button variant="secondary" className="px-3.5 py-2 text-[13px]" onClick={() => void dismissWorkStop(m.id)}>
          Cukup
        </Button>
      </div>
    </div>
  );
}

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
      <div className="ml-auto flex min-w-0 items-center">
        <BranchNav conversationId={conversation.id} branch={branch} disabled={busy} />
        {!!m.sources?.length && <SourcesPill sources={m.sources} text={m.content} />}
      </div>
    </div>
  );
}
