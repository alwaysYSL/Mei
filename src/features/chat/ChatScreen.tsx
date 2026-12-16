import { ArrowDown } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Navigate, useParams } from "react-router";
import { Header } from "../../components/layout/Header";
import { cancelGestures } from "../../components/ui/gesture";
import { activePath, useConversation, useMessages } from "../../core/db/repositories/conversations";
import { useModels, useProviders } from "../../core/db/repositories/providers";
import { useSettings } from "../../core/db/repositories/settings";
import { copyText, haptic } from "../../core/platform/native";
import { useLive } from "../../stores/live";
import { useUi } from "../../stores/ui";
import { AssistantMessage } from "./components/AssistantMessage";
import { Composer } from "./components/Composer";

// Layar percakapan (docs/BLUEPRINT.md 5). Auto-scroll mengikuti stream selama pengguna di bawah:
// - menggeser ke atas langsung melepas auto-scroll, tanpa menunggu posisi lewat ambang;
// - auto-scroll kembali hanya jika pengguna kembali tepat di bawah atau menekan tombol "ke bawah";
// - selama jari menyentuh layar, tampilan tidak dipaksa melompat;
// - perubahan tinggi tanpa token baru (highlight kode, rumus, gambar, keyboard) tetap diikuti.

const REPIN_PX = 24;

/** Satu instance per percakapan, agar state (draf, posisi gulir, animasi) tidak terbawa ke chat lain. */
export function ChatRoute() {
  const { id } = useParams();
  return <ChatScreen key={id} id={id} />;
}

function ChatScreen({ id }: { id: string | undefined }) {
  const conversation = useConversation(id);
  const messages = useMessages(id);
  const models = useModels() ?? [];
  const providers = useProviders() ?? [];
  const settings = useSettings();
  // Hanya pesan yang dibuat setelah layar dibuka yang dianimasikan masuk.
  const [openedAt] = useState(() => Date.now());
  const scroller = useRef<HTMLElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [pinned, setPinnedState] = useState(true);
  const pinnedRef = useRef(true);
  const touching = useRef(false);
  const touchY = useRef(0);
  const activeId = useLive((s) => (id ? s.active[id] : undefined));
  const liveLen = useLive((s) => (activeId ? (s.messages[activeId]?.text.length ?? 0) + (s.messages[activeId]?.reasoning.length ?? 0) : 0));

  const setPinned = (v: boolean) => {
    pinnedRef.current = v;
    setPinnedState(v);
  };
  const toBottom = () => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  };

  const path = conversation && messages ? activePath(messages, conversation.currentLeafId) : [];
  const lastStatus = path[path.length - 1]?.status;
  const count = path.length;

  // Pesan baru selalu menggulir ke bawah; token baru hanya jika masih terpasang di bawah.
  const lastCount = useRef(0);
  useLayoutEffect(() => {
    const newMessage = count !== lastCount.current;
    lastCount.current = count;
    if (newMessage) {
      pinnedRef.current = true;
      toBottom();
    } else if (pinnedRef.current && !touching.current) toBottom();
  }, [count, liveLen, lastStatus]);

  // Tinggi berubah tanpa token baru: kode di-highlight, rumus dirender, gambar dimuat, keyboard muncul.
  useEffect(() => {
    const el = scroller.current;
    const inner = content.current;
    if (!el || !inner) return;
    const ro = new ResizeObserver(() => {
      if (pinnedRef.current && !touching.current) toBottom();
    });
    ro.observe(el);
    ro.observe(inner);
    return () => ro.disconnect();
  }, []);

  if (conversation === null) return <Navigate to="/" replace />;

  return (
    <div className="flex h-full flex-col">
      <Header />
      <main
        ref={scroller}
        data-vscroll=""
        onTouchStart={(e) => {
          touching.current = true;
          touchY.current = e.touches[0].clientY;
        }}
        onTouchMove={(e) => {
          // Jari turun = konten digulir ke atas: lepas auto-scroll seketika.
          if (pinnedRef.current && e.touches[0].clientY - touchY.current > 6) setPinned(false);
        }}
        onTouchEnd={() => {
          touching.current = false;
        }}
        onTouchCancel={() => {
          touching.current = false;
        }}
        onWheel={(e) => {
          if (e.deltaY < 0 && pinnedRef.current) setPinned(false);
        }}
        onScroll={(e) => {
          const el = e.currentTarget;
          const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
          if (!pinnedRef.current && distance < REPIN_PX) setPinned(true);
        }}
        className="relative flex min-h-0 flex-1 flex-col overflow-y-auto px-5"
      >
        <div ref={content} className="mt-auto flex flex-col gap-[18px] pt-2 pb-5">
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
        {/* Teks memudar ke latar di tepi bawah, bukan terpotong tajam di atas composer. */}
        <div aria-hidden="true" className="pointer-events-none sticky bottom-0 -mx-5 -mt-6 h-6 shrink-0 bg-gradient-to-t from-bg to-transparent" />
      </main>
      {!pinned && (
        <div className="pointer-events-none relative">
          <button
            type="button"
            aria-label="Ke bawah"
            onClick={() => {
              setPinned(true);
              scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
            }}
            className="ripple anim-pop pointer-events-auto absolute -top-12 left-1/2 grid size-9 -translate-x-1/2 place-items-center rounded-full border border-line bg-surface text-fg shadow-[0_4px_14px_rgb(0_0_0/0.35)]"
          >
            <ArrowDown size={18} />
          </button>
        </div>
      )}
      <Composer conversationId={id ?? null} />
    </div>
  );
}

/** Gelembung pesan pengguna. Tekan lama untuk menyalin; dibatalkan jika jari bergeser. */
function UserBubble({ text, fresh }: { text: string; fresh: boolean }) {
  const showToast = useUi((s) => s.showToast);
  const timer = useRef<number | null>(null);
  const start = useRef({ x: 0, y: 0 });
  const cancel = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
  };
  return (
    <div
      onPointerDown={(e) => {
        start.current = { x: e.clientX, y: e.clientY };
        timer.current = window.setTimeout(() => {
          timer.current = null;
          cancelGestures();
          haptic.press();
          void copyText(text).then((ok) => showToast(ok ? "Pesan disalin" : "Gagal menyalin"));
        }, 500);
      }}
      onPointerMove={(e) => {
        if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 8) cancel();
      }}
      onTouchMove={(e) => {
        // Pointer event bisa tidak terkirim saat gesture lain memanggil preventDefault.
        const t = e.touches[0];
        if (Math.hypot(t.clientX - start.current.x, t.clientY - start.current.y) > 8) cancel();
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
