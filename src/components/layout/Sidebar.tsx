import { Pencil, Pin, PinOff, Search, Settings as SettingsIcon, SquarePen, Trash2, X } from "lucide-react";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import {
  deleteConversation,
  renameConversation,
  setPinned,
  useConversations,
} from "../../core/db/repositories/conversations";
import { useSettings } from "../../core/db/repositories/settings";
import type { Conversation } from "../../core/db/types";
import { GROUP_ORDER, dateGroup } from "../../core/utils/date-groups";
import { COPY } from "../../features/persona/microcopy";
import { useUi } from "../../stores/ui";
import { Button, IconButton } from "../ui/controls";
import { MeiMark } from "../ui/MeiMark";
import { Dialog, Scrim, Sheet } from "../ui/overlay";
import { useBackToClose } from "../ui/useBackToClose";

// Sidebar (mockup arah E, layar lanjutan): chat baru, cari, disematkan, riwayat per tanggal, profil.
// Tekan lama sebuah chat untuk ganti nama, sematkan, atau hapus.

export function Sidebar() {
  const open = useUi((s) => s.sidebarOpen);
  const setOpen = useUi((s) => s.setSidebar);
  const conversations = useConversations();
  const settings = useSettings();
  const navigate = useNavigate();
  const location = useLocation();
  const [query, setQuery] = useState("");
  const [actionFor, setActionFor] = useState<Conversation | null>(null);
  const [renaming, setRenaming] = useState<Conversation | null>(null);
  const [deleting, setDeleting] = useState<Conversation | null>(null);

  const close = () => setOpen(false);
  useBackToClose(open, close);

  const go = (path: string) => {
    close();
    navigate(path);
  };

  const sections = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (conversations ?? []).filter((c) => !q || c.title.toLowerCase().includes(q));
    const out: { label: string; items: Conversation[] }[] = [];
    const pinned = list.filter((c) => c.pinned);
    if (pinned.length) out.push({ label: "Disematkan", items: pinned });
    for (const g of GROUP_ORDER) {
      const items = list.filter((c) => !c.pinned && dateGroup(c.updatedAt) === g);
      if (items.length) out.push({ label: g, items });
    }
    return out;
  }, [conversations, query]);

  const activeId = location.pathname.startsWith("/c/") ? location.pathname.slice(3) : null;

  return (
    <>
      {open && (
        <>
          <Scrim onClick={close} />
          <nav aria-label="Riwayat chat" className="anim-drawer pt-safe pb-safe absolute inset-y-0 left-0 z-40 flex w-[min(320px,85%)] flex-col border-r border-line bg-sheet px-3.5">
            <div className="flex items-center gap-2.5 px-1.5 pt-3 pb-4 text-lg font-bold">
              <MeiMark size={28} className="text-fg" /> Mei
              <IconButton label="Tutup sidebar" className="ml-auto size-9" onClick={close}>
                <X size={20} />
              </IconButton>
            </div>
            <button type="button" onClick={() => go("/")} className="mb-2.5 flex items-center gap-2.5 rounded-md border border-line bg-surface px-3 py-2.5 text-[14.5px] font-semibold active:bg-surface-2">
              <SquarePen size={18} /> Chat baru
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

            <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
              {conversations && conversations.length === 0 && <p className="px-3 pt-6 text-[13.5px] text-muted">{COPY.emptyHistory}</p>}
              {conversations && conversations.length > 0 && sections.length === 0 && (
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
                      onOpen={() => go(`/c/${c.id}`)}
                      onLongPress={() => setActionFor(c)}
                    />
                  ))}
                </section>
              ))}
            </div>

            <button type="button" onClick={() => go("/settings")} className="flex items-center gap-2.5 border-t border-line px-2 pt-3.5 pb-3 text-left">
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
        </>
      )}

      <Sheet open={!!actionFor} onClose={() => setActionFor(null)} title={actionFor?.title}>
        {actionFor && (
          <div className="flex flex-col">
            <SheetAction icon={<Pencil size={18} />} label="Ganti nama" onClick={() => { setRenaming(actionFor); setActionFor(null); }} />
            <SheetAction
              icon={actionFor.pinned ? <PinOff size={18} /> : <Pin size={18} />}
              label={actionFor.pinned ? "Lepas sematan" : "Sematkan"}
              onClick={() => { void setPinned(actionFor.id, !actionFor.pinned); setActionFor(null); }}
            />
            <SheetAction icon={<Trash2 size={18} />} label="Hapus" danger onClick={() => { setDeleting(actionFor); setActionFor(null); }} />
          </div>
        )}
      </Sheet>

      <RenameDialog conversation={renaming} onClose={() => setRenaming(null)} />

      <Dialog open={!!deleting} onClose={() => setDeleting(null)} title="Hapus chat">
        <p className="mb-4 text-[14px] text-muted">{deleting && COPY.confirmDelete(deleting.title)}</p>
        <div className="flex justify-end gap-2">
          <Button onClick={() => setDeleting(null)}>Batal</Button>
          <Button
            variant="danger"
            onClick={() => {
              if (!deleting) return;
              void deleteConversation(deleting.id);
              if (deleting.id === activeId) navigate("/", { replace: true });
              setDeleting(null);
            }}
          >
            Hapus
          </Button>
        </div>
      </Dialog>
    </>
  );
}

function ConversationItem({ c, active, onOpen, onLongPress }: { c: Conversation; active: boolean; onOpen: () => void; onLongPress: () => void }) {
  const timer = useRef<number | null>(null);
  const fired = useRef(false);
  const cancel = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
  };
  return (
    <button
      type="button"
      onPointerDown={() => {
        fired.current = false;
        timer.current = window.setTimeout(() => {
          fired.current = true;
          onLongPress();
        }, 500);
      }}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onContextMenu={(e) => e.preventDefault()}
      onClick={() => {
        if (!fired.current) onOpen();
      }}
      className={`block w-full truncate rounded-xl px-3 py-[9px] text-left text-[14px] select-none active:bg-surface-2 ${active ? "bg-surface-2 font-semibold" : ""}`}
    >
      {c.title}
    </button>
  );
}

function SheetAction({ icon, label, onClick, danger = false }: { icon: ReactNode; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button type="button" onClick={onClick} className={`flex items-center gap-3 rounded-md px-2 py-3 text-left text-[15px] active:bg-surface-2 ${danger ? "text-danger" : ""}`}>
      {icon}
      {label}
    </button>
  );
}

function RenameDialog({ conversation, onClose }: { conversation: Conversation | null; onClose: () => void }) {
  return (
    <Dialog open={!!conversation} onClose={onClose} title="Ganti nama">
      {conversation && <RenameForm key={conversation.id} conversation={conversation} onClose={onClose} />}
    </Dialog>
  );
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
