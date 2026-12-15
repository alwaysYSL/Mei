import { ArrowDown } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { copyText, haptic } from "../../core/platform/native";
import { useUi } from "../../stores/ui";
import { Navigate, useParams } from "react-router";
import { Header } from "../../components/layout/Header";
import { activePath, useConversation, useMessages } from "../../core/db/repositories/conversations";
import { useModels, useProviders } from "../../core/db/repositories/providers";
import { useSettings } from "../../core/db/repositories/settings";
import { useLive } from "../../stores/live";
import { AssistantMessage } from "./components/AssistantMessage";
import { Composer } from "./components/Composer";

// Layar percakapan. Auto-scroll mengikuti stream, berhenti jika pengguna menggulir ke atas,
// lalu muncul tombol "ke bawah" (docs/BLUEPRINT.md 5).

export function ChatScreen() {
  const { id } = useParams();
  const conversation = useConversation(id);
  const messages = useMessages(id);
  const models = useModels() ?? [];
  const providers = useProviders() ?? [];
  const settings = useSettings();
  const [text, setText] = useState("");
  // Hanya pesan yang dibuat setelah layar dibuka yang dianimasikan masuk.
  const [openedAt] = useState(() => Date.now());
  const scroller = useRef<HTMLElement>(null);
  const [pinned, setPinned] = useState(true);
  const activeId = useLive((s) => (id ? s.active[id] : undefined));
  const liveLen = useLive((s) => (activeId ? (s.messages[activeId]?.text.length ?? 0) + (s.messages[activeId]?.reasoning.length ?? 0) : 0));

  const path = conversation && messages ? activePath(messages, conversation.currentLeafId) : [];
  const lastStatus = path[path.length - 1]?.status;
  const count = path.length;

  // Pesan baru selalu menggulir ke bawah; selama stream, ikut menggulir hanya jika pengguna di bawah.
  const lastCount = useRef(0);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const newMessage = count !== lastCount.current;
    lastCount.current = count;
    if (pinned || newMessage) el.scrollTop = el.scrollHeight;
  }, [count, liveLen, pinned, lastStatus]);

  if (conversation === null) return <Navigate to="/" replace />;

  return (
    <div className="flex h-full flex-col">
      <Header />
      <main
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget;
          setPinned(el.scrollHeight - el.scrollTop - el.clientHeight < 80);
        }}
        className="relative flex min-h-0 flex-1 flex-col overflow-y-auto px-5"
      >
        <div className="mt-auto flex flex-col gap-[18px] py-2">
          {conversation &&
            path.map((m) =>
              m.role === "user" ? (
                <UserBubble key={m.id} text={m.content} fresh={m.createdAt > openedAt} />
              ) : (
                <div key={m.id} className={m.createdAt > openedAt ? "anim-msg" : undefined}>
                  <AssistantMessage message={m} conversation={conversation} models={models} providers={providers} address={settings?.address ?? ""} />
                </div>
              ),
            )}
        </div>
      </main>
      {!pinned && (
        <div className="pointer-events-none relative">
          <button
            type="button"
            aria-label="Ke bawah"
            onClick={() => setPinned(true)}
            className="ripple anim-pop pointer-events-auto absolute -top-12 left-1/2 grid size-9 -translate-x-1/2 place-items-center rounded-full border border-line bg-surface shadow"
          >
            <ArrowDown size={18} />
          </button>
        </div>
      )}
      <Composer conversationId={id ?? null} text={text} setText={setText} />
    </div>
  );
}

/** Gelembung pesan pengguna. Tekan lama untuk menyalin. */
function UserBubble({ text, fresh }: { text: string; fresh: boolean }) {
  const showToast = useUi((s) => s.showToast);
  const timer = useRef<number | null>(null);
  const cancel = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
  };
  return (
    <div
      onPointerDown={() => {
        timer.current = window.setTimeout(() => {
          haptic.press();
          void copyText(text).then((ok) => showToast(ok ? "Pesan disalin" : "Gagal menyalin"));
        }, 500);
      }}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onContextMenu={(e) => e.preventDefault()}
      className={`max-w-[82%] self-end rounded-[24px_24px_6px_24px] bg-user px-[15px] py-[11px] text-[15px] leading-[1.45] whitespace-pre-wrap transition-transform duration-150 select-none active:scale-[0.98] ${fresh ? "anim-msg" : ""}`}
    >
      {text}
    </div>
  );
}
