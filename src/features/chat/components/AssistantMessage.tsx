import { ChevronDown, Clock, Copy, Info, Share2, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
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
import { markStateFor } from "../mark-state";
import { retryMessage, stopConversation } from "../chat.service";
import { ACTION_LABEL, errorCopy, type ErrorAction } from "../error-copy";

// Pesan Mei (docs/DESIGN.md 5): blok "Berpikir", jawaban Markdown, aksi, dan pemberitahuan.

interface Props {
  message: Message;
  conversation: Conversation;
  models: Model[];
  providers: Provider[];
  address: string;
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

export function AssistantMessage({ message: m, conversation, models, providers, address }: Props) {
  const live: LiveMessage | undefined = useLive((s) => s.messages[m.id]);
  const rate = useLive((s) => s.rates[`${m.providerId}::${m.modelId}`]);
  const streaming = m.status === "streaming";
  const queued = m.status === "queued";
  const text = streaming && live ? live.text : m.content;
  const reasoning = streaming && live ? live.reasoning : (m.reasoning ?? "");
  const reasoningMs = streaming && live ? live.reasoningMs : (m.reasoningMs ?? null);
  const thinking = streaming && !text && (!!reasoning || !live);
  const now = useNow(thinking || queued);
  const [open, setOpen] = useState(false);

  const model = models.find((x) => x.providerId === m.providerId && x.modelId === m.modelId);
  const provider = providers.find((p) => p.id === m.providerId);
  const modelName = model?.name ?? m.modelId ?? "model";

  const secs = reasoningMs !== null ? Math.max(1, Math.round(reasoningMs / 1000)) : live?.reasoningStart ? Math.max(1, Math.round((now - live.reasoningStart) / 1000)) : null;

  return (
    <div className="text-[15px] leading-[1.6]">
      {/* Satu baris: tanda Mei (fasenya menunjukkan berpikir/menjawab), model, dan lama berpikir.
          Jika ada teks reasoning, baris ini bisa diketuk untuk membukanya. */}
      <button
        type="button"
        disabled={!reasoning}
        onClick={() => setOpen(!open)}
        aria-expanded={reasoning ? open : undefined}
        className="-ml-1 mb-1.5 flex max-w-full items-center gap-2 rounded-pill py-0.5 pr-2 pl-1 text-left text-[12.5px] text-muted enabled:active:bg-surface-2"
      >
        <MeiMark size={18} state={markStateFor(m, !!text)} />
        {/* Nama model yang terpotong jika panjang; lama berpikir selalu terlihat. */}
        <span className="shrink-0">Mei ·</span>
        <span className="-ml-1 min-w-0 truncate">{modelName}</span>
        {(reasoning || thinking) && (
          <span className={`-ml-1 shrink-0 ${thinking ? "text-fg" : ""}`}>
            · {thinking ? `Berpikir${secs ? ` ${secs} dtk` : "…"}` : `Berpikir ${secs ?? 1} dtk`}
          </span>
        )}
        {reasoning && <ChevronDown size={14} className={`shrink-0 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />}
      </button>

      {reasoning && (
        <div className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[var(--ease-standard)] ${open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
          <div className="overflow-hidden">
            <p className="mb-2.5 border-l-2 border-line pl-3 text-[13.5px] leading-[1.55] whitespace-pre-wrap text-muted">{reasoning}</p>
          </div>
        </div>
      )}

      {text && <MarkdownRenderer text={text} streaming={streaming} />}
      {streaming && !text && !reasoning && <span className="inline-block h-4 w-2 animate-pulse rounded-[2px] bg-fg" aria-hidden="true" />}

      {m.status === "stopped" && <p className="mt-1 text-[12.5px] text-muted">{COPY.stopped}</p>}

      {!streaming && !queued && text && <Actions message={m} />}

      {(queued || m.status === "error" || m.status === "interrupted") && m.error && (
        <Notice
          message={m}
          conversation={conversation}
          models={models}
          address={address}
          providerName={provider?.name ?? "gateway"}
          modelName={modelName}
          limit={currentQuota(rate)?.limit ?? rate?.limit ?? null}
          now={now}
        />
      )}

      {m.contextTrimmed && m.status === "complete" && <p className="mt-1.5 text-[12px] text-muted">{COPY.contextTrimmed}</p>}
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
}: {
  message: Message;
  conversation: Conversation;
  models: Model[];
  address: string;
  providerName: string;
  modelName: string;
  limit: number | null;
  now: number;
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

  const label = (a: ErrorAction) => (a === "pick_free" && alt ? `Pakai ${alt.name}` : ACTION_LABEL[a]);
  const actions = copy.actions.filter((a) => !(a === "pick_free" && !alt && copy.actions.includes("pick_model")));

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

/** Aksi di bawah jawaban: salin, bagikan, info (docs/DESIGN.md 5). */
function Actions({ message: m }: { message: Message }) {
  const showToast = useUi((s) => s.showToast);
  const setInfo = useUi((s) => s.setInfoMessage);
  return (
    <div className="anim-fade -ml-2 mt-1 flex items-center text-muted">
      <IconButton
        label="Salin"
        className="size-9 text-muted"
        onClick={() => {
          haptic.tap();
          void copyText(m.content).then((ok) => showToast(ok ? "Tersalin" : "Gagal menyalin"));
        }}
      >
        <Copy size={17} />
      </IconButton>
      <IconButton
        label="Bagikan"
        className="size-9 text-muted"
        onClick={() => void shareText(m.content).then((r) => r === "copied" && showToast("Tersalin untuk dibagikan"))}
      >
        <Share2 size={17} />
      </IconButton>
      <IconButton label="Info" className="size-9 text-muted" onClick={() => setInfo(m.id)}>
        <Info size={17} />
      </IconButton>
    </div>
  );
}
