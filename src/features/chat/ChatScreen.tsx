import { ArrowDown, Copy, Pencil } from "lucide-react";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Navigate, useParams } from "react-router";
import { Header } from "../../components/layout/Header";
import { Sheet } from "../../components/ui/overlay";
import { useLongPress } from "../../components/ui/useLongPress";
import { activePath, childrenMap, siblingsOf, useConversation, useMessages } from "../../core/db/repositories/conversations";
import type { Attachment, Message, Model, Provider } from "../../core/db/types";
import { useConversationAttachments } from "../../core/db/repositories/attachments";
import { MessageAttachments } from "../attachments/MessageAttachments";
import { useModels, useProviders } from "../../core/db/repositories/providers";
import { useSettings } from "../../core/db/repositories/settings";
import { copyText, haptic } from "../../core/platform/native";
import { useLive } from "../../stores/live";
import { useUi } from "../../stores/ui";
import { AssistantMessage } from "./components/AssistantMessage";
import { BranchNav, type Branch } from "./components/BranchNav";
import { Composer } from "./components/Composer";

// Layar percakapan (docs/BLUEPRINT.md 5). Auto-scroll mengikuti stream selama pengguna di bawah:
// - menggeser ke atas langsung melepas auto-scroll, tanpa menunggu posisi lewat ambang;
// - auto-scroll kembali hanya jika pengguna kembali tepat di bawah atau menekan tombol "ke bawah";
// - selama jari menyentuh layar, tampilan tidak dipaksa melompat;
// - perubahan tinggi tanpa token baru (highlight kode, rumus, gambar, keyboard) tetap diikuti.

const REPIN_PX = 24;
const NO_MODELS: Model[] = [];
const NO_PROVIDERS: Provider[] = [];

/** Satu instance per percakapan, agar state (draf, posisi gulir, animasi) tidak terbawa ke chat lain. */
export function ChatRoute() {
  const { id } = useParams();
  return <ChatScreen key={id} id={id} />;
}

function ChatScreen({ id }: { id: string | undefined }) {
  const conversation = useConversation(id);
  const messages = useMessages(id);
  const attachments = useConversationAttachments(id);
  const models = useModels() ?? NO_MODELS;
  const providers = useProviders() ?? NO_PROVIDERS;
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

  const path = useMemo(() => (conversation && messages ? activePath(messages, conversation.currentLeafId) : []), [conversation, messages]);
  const kids = useMemo(() => childrenMap(messages ?? []), [messages]);
  // Objek cabang dibuat ulang hanya saat pesan berubah, agar pesan lama tidak ikut dirender ulang
  // setiap token baru masuk (AssistantMessage dan UserBubble di-memo).
  const branches = useMemo(() => {
    const out = new Map<string, Branch>();
    for (const m of path) {
      const siblings = siblingsOf(kids, m);
      out.set(m.id, { siblings, index: Math.max(0, siblings.findIndex((x) => x.id === m.id)) });
    }
    return out;
  }, [path, kids]);
  const branchOf = (m: Message): Branch => branches.get(m.id) ?? { siblings: [m], index: 0 };
  const busy = !!activeId;
  const showToast = useUi((s) => s.showToast);
  const startEdit = useUi((s) => s.startEdit);
  // Menu tekan lama pesan user. Dirender di luar area gulir agar sheet menutupi layar penuh.
  const [menuFor, setMenuFor] = useState<Message | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = () => setMenuOpen(false);
  const openMenu = useCallback((m: Message) => {
    setMenuFor(m);
    setMenuOpen(true);
  }, []);
  const editingId = useUi((s) => (s.editing && s.editing.conversationId === id ? s.editing.messageId : null));
  const endEdit = useUi((s) => s.endEdit);
  // Pesan yang sedang diedit tidak lagi tampil (misalnya pindah cabang): keluar dari mode edit.
  useEffect(() => {
    if (editingId && messages && !path.some((m) => m.id === editingId)) endEdit();
  }, [editingId, messages, path, endEdit]);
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
            path.map((m, i) =>
              m.role === "user" ? (
                <UserBubble
                  key={m.id}
                  message={m}
                  conversationId={conversation.id}
                  fresh={m.createdAt > openedAt}
                  branch={branchOf(m)}
                  busy={busy}
                  editing={m.id === editingId}
                  attachments={attachments.get(m.id)}
                  onMenu={openMenu}
                />
              ) : (
                <div key={m.id} className={`msg-cv ${m.createdAt > openedAt ? "anim-msg" : ""}`}>
                  <AssistantMessage
                    message={m}
                    conversation={conversation}
                    models={models}
                    providers={providers}
                    address={settings?.address ?? ""}
                    branch={branchOf(m)}
                    isLast={i === path.length - 1}
                    busy={busy}
                  />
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
      <Sheet open={menuOpen} onClose={closeMenu} title={(menuFor?.content ?? "").replace(/\s+/g, " ").slice(0, 80)}>
        <div className="flex flex-col">
          <MenuAction
            icon={<Copy size={18} />}
            label="Salin"
            onClick={() => {
              closeMenu();
              void copyText(menuFor?.content ?? "").then((ok) => showToast(ok ? "Pesan disalin" : "Gagal menyalin"));
            }}
          />
          <MenuAction
            icon={<Pencil size={18} />}
            label="Edit"
            sub={busy ? "Tunggu Mei selesai menjawab" : "Jawaban lama tetap tersimpan sebagai versi lain"}
            disabled={busy}
            onClick={() => {
              closeMenu();
              haptic.tap();
              if (menuFor && id) startEdit(id, menuFor.id, menuFor.content);
            }}
          />
        </div>
      </Sheet>
    </div>
  );
}

/**
 * Gelembung pesan pengguna. Tekan lama untuk menyalin atau mengedit (edit membuat cabang baru).
 * Navigasi cabang tampil di bawahnya jika pesan ini punya versi lain.
 */
const UserBubble = memo(function UserBubble({
  message: m,
  conversationId,
  fresh,
  branch,
  busy,
  editing,
  attachments,
  onMenu,
}: {
  message: Message;
  conversationId: string;
  fresh: boolean;
  branch: Branch;
  busy: boolean;
  editing: boolean;
  attachments?: Attachment[];
  onMenu: (m: Message) => void;
}) {
  const press = useLongPress(() => onMenu(m));

  return (
    <div className={`msg-cv flex flex-col items-end ${fresh ? "anim-msg" : ""}`}>
      {attachments && attachments.length > 0 && <MessageAttachments items={attachments} />}
      {(m.content.trim() || !attachments?.length) && (
        <div
          {...press.handlers}
          className={`max-w-[82%] rounded-[24px_24px_6px_24px] bg-user px-[15px] py-[11px] text-[15px] leading-[1.45] whitespace-pre-wrap transition-[transform,box-shadow] duration-150 select-none active:scale-[0.98] ${editing ? "ring-2 ring-fg/60" : ""}`}
        >
          {m.content}
        </div>
      )}
      {branch.siblings.length > 1 && (
        <div className="-mr-2 mt-0.5">
          <BranchNav conversationId={conversationId} branch={branch} disabled={busy} />
        </div>
      )}
    </div>
  );
});

function MenuAction({ icon, label, sub, onClick, disabled = false }: { icon: ReactNode; label: string; sub?: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className="ripple flex items-center gap-3 rounded-md px-2 py-3 text-left text-[15px] disabled:opacity-40">
      {icon}
      <span>
        {label}
        {sub && <span className="block text-[12.5px] text-muted">{sub}</span>}
      </span>
    </button>
  );
}
