import { Aperture, Pencil, Pin, PinOff, Search, Settings as SettingsIcon, SquarePen, Trash2, X } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import {
  deleteConversation,
  renameConversation,
  searchConversations,
  setPinned,
  useConversations,
  type SearchHit,
} from "../../core/db/repositories/conversations";
import { useSettings } from "../../core/db/repositories/settings";
import type { Conversation } from "../../core/db/types";
import { haptic } from "../../core/platform/native";
import { GROUP_ORDER, dateGroup } from "../../core/utils/date-groups";
import { stopConversation } from "../../features/chat/chat.service";
import { COPY } from "../../features/persona/microcopy";
import { useLive } from "../../stores/live";
import { useUi } from "../../stores/ui";
import { Button, IconButton } from "../ui/controls";
import { CANCEL_GESTURE, cancelGestures, ENTER, EXIT, inHorizontalScroller, moveTrack, startTrack, type Track } from "../ui/gesture";
import { MeiMark } from "../ui/MeiMark";
import { Dialog, Sheet, SheetRow } from "../ui/overlay";
import { useBackToClose } from "../ui/useBackToClose";

// Sidebar (mockup arah E, layar lanjutan): chat baru, cari, disematkan, riwayat per tanggal, profil.
// - Sidebar ada di belakang layar: geser ke kanan dari mana saja di layar utama atau chat, layar
//   bergeser mengikuti jari dan memperlihatkan sidebar di bawahnya (seperti Grok).
// - Geser ke kiri di laci atau latar gelap untuk menutup.
// - Tekan lama sebuah chat untuk ganti nama, sematkan, atau hapus.
// - Cari mencakup judul dan isi pesan; hasilnya menampilkan cuplikan dengan kata yang dicari tebal.

const OPEN_RATIO = 0.35;
const SEARCH_DEBOUNCE_MS = 200;
const FLING = 0.3; // px/ms

type Mode = "none" | "actions" | "rename" | "delete";

export function Sidebar() {
  const open = useUi((s) => s.sidebarOpen);
  const setOpen = useUi((s) => s.setSidebar);
  const conversations = useConversations();
  const imagineRunning = useLive((s) => s.imagine);
  const settings = useSettings();
  const navigate = useNavigate();
  const location = useLocation();
  const [query, setQuery] = useState("");
  // Hasil cari isi pesan untuk `hits.q`. Dibaca dari database setelah jeda mengetik singkat.
  const [hits, setHits] = useState<{ q: string; map: Map<string, SearchHit> } | null>(null);
  const q = query.trim().toLowerCase();
  useEffect(() => {
    if (!q) return;
    let alive = true;
    const t = setTimeout(() => {
      void searchConversations(q).then((map) => alive && setHits({ q, map }));
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q, conversations]);
  const [target, setTarget] = useState<Conversation | null>(null);
  const [mode, setMode] = useState<Mode>("none");
  const drawer = useRef<HTMLElement>(null);
  const scrim = useRef<HTMLDivElement>(null);

  const close = () => setOpen(false);
  useBackToClose(open, close);

  const go = (path: string) => {
    close();
    navigate(path);
  };

  const pathname = location.pathname;
  const gestureEnabled = pathname === "/" || pathname.startsWith("/c/") || pathname === "/imagine";

  useLayoutEffect(() => {
    applyDrawer(drawer.current, scrim.current, open ? 1 : 0, open ? ENTER : EXIT);
  }, [open]);

  useEffect(() => {
    let tr: Track | null = null;
    let dragging = false;
    let wasOpen = false;
    let p = 0;

    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const el = e.target as Element;
      const d = drawer.current;
      const isOpen = useUi.getState().sidebarOpen;
      // Jangan bersaing dengan sheet, dialog, atau gambar layar penuh.
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      if (isOpen) {
        if (!d?.contains(el) && el !== scrim.current) return;
      } else {
        if (!gestureEnabled) return;
        // Jangan bersaing dengan input atau elemen yang digeser horizontal.
        if (inHorizontalScroller(el, document.body)) return;
      }
      tr = startTrack(e.touches[0]);
      wasOpen = isOpen;
      dragging = false;
    };

    const onMove = (e: TouchEvent) => {
      const d = drawer.current;
      if (!tr || !d) return;
      moveTrack(tr, e.touches[0]);
      const dx = tr.x - tr.x0;
      if (!dragging) {
        if (tr.axis === "y") {
          tr = null;
          return;
        }
        if (tr.axis !== "x") return;
        if ((!wasOpen && dx <= 0) || (wasOpen && dx >= 0)) {
          tr = null;
          return;
        }
        dragging = true;
        (document.activeElement as HTMLElement | null)?.blur?.();
      }
      e.preventDefault();
      const w = d.offsetWidth || 1;
      p = Math.min(1, Math.max(0, (wasOpen ? 1 : 0) + dx / w));
      applyDrawer(d, scrim.current, p, "none");
    };

    const onEnd = () => {
      if (!tr) return;
      const vx = tr.vx;
      tr = null;
      if (!dragging) return;
      dragging = false;
      const next = wasOpen ? !(p < 1 - OPEN_RATIO || vx < -FLING) : p > OPEN_RATIO || vx > FLING;
      applyDrawer(drawer.current, scrim.current, next ? 1 : 0, next ? ENTER : EXIT);
      if (next && !wasOpen) haptic.tap();
      useUi.getState().setSidebar(next);
    };

    // Tekan lama (misalnya pada chat di sidebar) membatalkan tarikan yang sedang dilacak.
    const onCancel = () => {
      const wasDragging = dragging;
      tr = null;
      dragging = false;
      if (wasDragging) applyDrawer(drawer.current, scrim.current, wasOpen ? 1 : 0, ENTER);
    };
    window.addEventListener(CANCEL_GESTURE, onCancel);
    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchmove", onMove, { passive: false });
    document.addEventListener("touchend", onEnd);
    document.addEventListener("touchcancel", onEnd);
    return () => {
      window.removeEventListener(CANCEL_GESTURE, onCancel);
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", onEnd);
      document.removeEventListener("touchcancel", onEnd);
    };
  }, [gestureEnabled]);

  const sections = useMemo(() => {
    const out: { label: string; items: Conversation[] }[] = [];
    if (q) {
      // Selama hasil isi pesan belum siap, judul yang cocok tampil lebih dulu.
      const map = hits?.q === q ? hits.map : null;
      const items = (conversations ?? []).filter((c) => (map ? map.has(c.id) : c.title.toLowerCase().includes(q)));
      if (items.length) out.push({ label: "Hasil", items });
      return out;
    }
    const list = conversations ?? [];
    const pinned = list.filter((c) => c.pinned);
    if (pinned.length) out.push({ label: "Disematkan", items: pinned });
    for (const g of GROUP_ORDER) {
      const items = list.filter((c) => !c.pinned && dateGroup(c.updatedAt) === g);
      if (items.length) out.push({ label: g, items });
    }
    return out;
  }, [conversations, q, hits]);
  const snippetOf = (id: string) => (q && hits?.q === q ? (hits.map.get(id)?.snippet ?? "") : "");

  const activeId = pathname.startsWith("/c/") ? pathname.slice(3) : null;
  const act = (m: Mode) => setMode(m);

  return (
    <>
      {/* Peredup di atas layar aplikasi yang bergeser; ketuk untuk menutup. */}
      <div ref={scrim} className="absolute inset-0 z-20 bg-scrim" style={{ opacity: 0, pointerEvents: "none" }} onClick={close} aria-hidden="true" />
      <nav
        ref={drawer}
        aria-label="Riwayat chat"
        aria-hidden={!open}
        inert={!open}
        style={{ transform: "translateX(-18%)", visibility: "hidden" }}
        className="pt-safe pb-safe absolute inset-y-0 left-0 z-0 flex w-[min(320px,85%)] flex-col bg-sheet px-3.5 will-change-transform"
      >
        <div className="flex items-center gap-2.5 px-1.5 pt-3 pb-4 text-lg font-bold">
          <MeiMark size={28} /> Mei
          <IconButton label="Tutup sidebar" className="ml-auto size-9" onClick={close}>
            <X size={20} />
          </IconButton>
        </div>
        <button type="button" onClick={() => go("/")} className="ripple mb-2.5 flex items-center gap-2.5 rounded-md border border-line bg-surface px-3 py-2.5 text-[14.5px] font-semibold">
          <SquarePen size={18} /> Chat baru
        </button>
        {/* Imagine (docs/BLUEPRINT.md 15.W): gambar dan video Grok lewat kie.ai, halaman sendiri. */}
        <button
          type="button"
          onClick={() => go("/imagine")}
          className={`ripple mb-2.5 flex items-center gap-2.5 rounded-md border border-line px-3 py-2.5 text-[14.5px] font-semibold ${pathname.startsWith("/imagine") ? "bg-surface-2" : "bg-surface"}`}
        >
          <Aperture size={18} /> Imagine
          {imagineRunning > 0 && (
            <span className="ml-auto flex items-center gap-1.5 text-[12px] font-normal text-muted">
              <i className="size-2 rounded-full bg-warn" /> {imagineRunning} diproses
            </span>
          )}
        </button>
        <label className="mb-2.5 flex items-center gap-2 rounded-md border border-line bg-surface px-3 py-2.5 text-muted">
          <Search size={17} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="min-w-0 flex-1 bg-transparent text-[14px] text-fg outline-none placeholder:text-muted"
            placeholder="Cari chat"
          />
        </label>

        <div className="-mx-1 min-h-0 flex-1 overflow-y-auto overscroll-contain px-1">
          {conversations && conversations.length === 0 && <p className="px-3 pt-6 text-[13.5px] text-muted">{COPY.emptyHistory}</p>}
          {conversations && conversations.length > 0 && sections.length === 0 && hits?.q === q && (
            <p className="px-3 pt-6 text-[13.5px] text-muted">{COPY.noSearchResult(query.trim())}</p>
          )}
          {sections.map((s) => (
            <section key={s.label}>
              <h3 className="mt-3 mb-1 px-3 text-[11.5px] font-medium tracking-[0.08em] text-muted uppercase">{s.label}</h3>
              {s.items.map((c) => (
                <ConversationItem
                  key={c.id}
                  c={c}
                  active={c.id === activeId}
                  query={q}
                  snippet={snippetOf(c.id)}
                  onOpen={() => go(`/c/${c.id}`)}
                  onLongPress={() => {
                    cancelGestures();
                    haptic.press();
                    setTarget(c);
                    act("actions");
                  }}
                />
              ))}
            </section>
          ))}
        </div>

        {/* Garis pemisah terpisah dari tombol, agar tetap lurus walau tombolnya bersudut bulat. */}
        <div className="-mx-3.5 border-t border-line" />
        <button type="button" onClick={() => go("/settings")} className="ripple -mx-1 my-1.5 flex items-center gap-2.5 rounded-md px-3 py-2.5 text-left">
          <span className="grid size-[34px] place-items-center rounded-full bg-surface-2 text-[14px] font-bold">
            {(settings?.address || "M").slice(0, 1).toUpperCase()}
          </span>
          <span className="flex-1 text-[14px] font-semibold">
            {settings?.address || "Pengguna"}
            <span className="block text-[12px] font-normal text-muted">Pengaturan</span>
          </span>
          <SettingsIcon size={20} className="text-muted" />
        </button>
      </nav>

      <Sheet open={mode === "actions"} onClose={() => act("none")} title={target?.title}>
        {target && (
          <div className="flex flex-col">
            <SheetAction icon={<Pencil size={18} />} label="Ganti nama" onClick={() => act("rename")} />
            <SheetAction
              icon={target.pinned ? <PinOff size={18} /> : <Pin size={18} />}
              label={target.pinned ? "Lepas sematan" : "Sematkan"}
              onClick={() => {
                void setPinned(target.id, !target.pinned);
                act("none");
              }}
            />
            <SheetAction icon={<Trash2 size={18} />} label="Hapus" danger onClick={() => act("delete")} />
          </div>
        )}
      </Sheet>

      <Dialog open={mode === "rename"} onClose={() => act("none")} title="Ganti nama">
        {target && <RenameForm key={target.id} conversation={target} onClose={() => act("none")} />}
      </Dialog>

      <Dialog open={mode === "delete"} onClose={() => act("none")} title="Hapus chat">
        <p className="mb-4 text-[14px] text-muted">{target && COPY.confirmDelete(target.title)}</p>
        <div className="flex justify-end gap-2">
          <Button onClick={() => act("none")}>Batal</Button>
          <Button
            variant="danger"
            onClick={() => {
              if (!target) return;
              // Hentikan stream atau antrean dulu agar tidak memakai kuota untuk chat yang dihapus.
              void stopConversation(target.id).then(() => deleteConversation(target.id));
              if (target.id === activeId) navigate("/", { replace: true });
              act("none");
            }}
          >
            Hapus
          </Button>
        </div>
      </Dialog>
    </>
  );
}

/**
 * Posisi laci: 0 tertutup, 1 terbuka. Ditulis langsung ke DOM agar menggeser tetap lancar.
 * Sidebar berada di belakang layar; yang bergeser adalah layar aplikasi ([data-app-content])
 * beserta lapisan peredupnya. Sidebar sendiri ikut bergeser sedikit (parallax) agar terasa hidup.
 */
function applyDrawer(d: HTMLElement | null, s: HTMLElement | null, p: number, transition: string) {
  const content = document.querySelector<HTMLElement>("[data-app-content]");
  if (!d || !s || !content) return;
  // Hanya transform dan opacity: dikerjakan GPU tanpa menggambar ulang layar setiap frame.
  // (Sudut bulat dan bayangan yang beranimasi sebelumnya membuat geseran terasa berat.)
  const x = `translate3d(${p * d.offsetWidth}px, 0, 0)`;
  for (const el of [content, s, d]) el.style.transition = transition;
  content.style.transform = x;
  s.style.transform = x;
  s.style.opacity = String(p);
  s.style.pointerEvents = p > 0 ? "auto" : "none";
  d.style.transform = `translate3d(${(p - 1) * 18}%, 0, 0)`;
  d.style.visibility = p > 0 || transition !== "none" ? "visible" : "hidden";
}

function ConversationItem({
  c,
  active,
  query,
  snippet,
  onOpen,
  onLongPress,
}: {
  c: Conversation;
  active: boolean;
  query: string;
  snippet: string;
  onOpen: () => void;
  onLongPress: () => void;
}) {
  const timer = useRef<number | null>(null);
  const fired = useRef(false);
  const start = useRef({ x: 0, y: 0 });
  const cancel = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
  };
  return (
    <button
      type="button"
      onPointerDown={(e) => {
        fired.current = false;
        start.current = { x: e.clientX, y: e.clientY };
        timer.current = window.setTimeout(() => {
          fired.current = true;
          onLongPress();
        }, 450);
      }}
      onPointerMove={(e) => {
        if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 8) cancel();
      }}
      onTouchMove={(e) => {
        const t = e.touches[0];
        if (Math.hypot(t.clientX - start.current.x, t.clientY - start.current.y) > 8) cancel();
      }}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onContextMenu={(e) => e.preventDefault()}
      onClick={() => {
        if (!fired.current) onOpen();
      }}
      className={`ripple block w-full rounded-xl px-3 py-[9px] text-left text-[14px] select-none ${active ? "bg-surface-2 font-semibold" : ""}`}
    >
      <span className="block truncate">{c.title}</span>
      {snippet && (
        <span className="mt-0.5 line-clamp-2 block text-[12.5px] leading-[1.4] font-normal text-muted">
          <Highlight text={snippet} query={query} />
        </span>
      )}
    </button>
  );
}

function SheetAction({ icon, label, onClick, danger = false }: { icon: ReactNode; label: string; onClick: () => void; danger?: boolean }) {
  return <SheetRow icon={icon} label={label} onClick={onClick} danger={danger} />;
}

function RenameForm({ conversation, onClose }: { conversation: Conversation; onClose: () => void }) {
  const [title, setTitle] = useState(conversation.title);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void renameConversation(conversation.id, title);
        onClose();
      }}
    >
      <input
        autoFocus
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        className="mb-4 w-full rounded-sm border border-line bg-surface px-3 py-2.5 text-[15px] outline-none focus:border-fg"
      />
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>Batal</Button>
        <Button variant="primary" type="submit">Simpan</Button>
      </div>
    </form>
  );
}

/** Menebalkan setiap kemunculan `query` (tanpa membedakan huruf besar-kecil). */
function Highlight({ text, query }: { text: string; query: string }) {
  if (!query) return <>{text}</>;
  const lower = text.toLowerCase();
  const parts: ReactNode[] = [];
  let from = 0;
  for (let i = lower.indexOf(query); i >= 0; i = lower.indexOf(query, from)) {
    if (i > from) parts.push(text.slice(from, i));
    parts.push(
      <b key={i} className="font-semibold text-fg">
        {text.slice(i, i + query.length)}
      </b>,
    );
    from = i + query.length;
  }
  parts.push(text.slice(from));
  return <>{parts}</>;
}
