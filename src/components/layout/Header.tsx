import { ChevronDown, Menu, SquarePen } from "lucide-react";
import { useMatch, useNavigate } from "react-router";
import { useConversation } from "../../core/db/repositories/conversations";
import { useModel } from "../../core/db/repositories/providers";
import { useSettings } from "../../core/db/repositories/settings";
import { isFree } from "../../features/models/mappers";
import { currentQuota, useLive } from "../../stores/live";
import { useUi } from "../../stores/ui";
import { Badge, IconButton } from "../ui/controls";
import { MeiMark, type MeiState } from "../ui/MeiMark";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../../core/db/db";

// Header layar chat (docs/DESIGN.md 5): menu, pemilih model di tengah, chat baru.

export function Header() {
  const setSidebar = useUi((s) => s.setSidebar);
  const setModelSheet = useUi((s) => s.setModelSheet);
  const navigate = useNavigate();
  const match = useMatch("/c/:id");
  const conversation = useConversation(match?.params.id);
  const settings = useSettings();
  const ref = (match ? conversation?.modelRef : null) ?? settings?.defaultModelRef ?? null;
  const model = useModel(ref);
  const rate = useLive((s) => (ref ? s.rates[ref] : undefined));
  // Fase tanda Mei di header mengikuti pesan yang sedang dikerjakan di percakapan ini.
  const activeId = useLive((s) => (match?.params.id ? s.active[match.params.id] : undefined));
  const hasText = useLive((s) => (activeId ? !!s.messages[activeId]?.text : false));
  const activeStatus = useLiveQuery(async () => (activeId && activeId !== "pending" ? (await db.messages.get(activeId))?.status : undefined), [activeId]);
  const markState: MeiState = !activeId ? "static" : activeStatus === "queued" ? "waiting" : hasText ? "streaming" : "thinking";
  const quota = currentQuota(rate);

  return (
    <header className="pt-safe shrink-0 bg-bg">
      <div className="flex h-14 items-center justify-between px-3">
        <IconButton label="Buka sidebar" onClick={() => setSidebar(true)}>
          <Menu size={22} strokeWidth={1.8} />
        </IconButton>
        <button
          type="button"
          onClick={() => setModelSheet(true)}
          className="flex min-w-0 items-center gap-2 rounded-pill px-2 py-1.5 text-[15px] font-semibold ripple"
        >
          {match && <MeiMark size={14} state={markState} className="shrink-0" />}
          <span className="truncate">{model ? model.name : "Pilih model"}</span>
          {model && isFree(model) && <Badge solid>Gratis</Badge>}
          {quota && <span className="shrink-0 text-[11px] font-normal text-muted">{quota.remaining}/{quota.limit}</span>}
          <ChevronDown size={16} className="shrink-0 text-muted" />
        </button>
        <IconButton label="Chat baru" onClick={() => navigate("/")}>
          <SquarePen size={21} strokeWidth={1.8} />
        </IconButton>
      </div>
    </header>
  );
}
