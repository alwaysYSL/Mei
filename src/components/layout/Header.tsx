import { ChevronDown, Menu, SquarePen } from "lucide-react";
import { useNavigate } from "react-router";
import { useUi } from "../../stores/ui";
import { IconButton } from "../ui/controls";

// Header layar chat (docs/DESIGN.md 5): menu, pemilih model di tengah, chat baru.

export function Header() {
  const setSidebar = useUi((s) => s.setSidebar);
  const setModelSheet = useUi((s) => s.setModelSheet);
  const navigate = useNavigate();

  return (
    <header className="pt-safe shrink-0 bg-bg">
      <div className="flex h-14 items-center justify-between px-3">
        <IconButton label="Buka sidebar" onClick={() => setSidebar(true)}>
          <Menu size={22} strokeWidth={1.8} />
        </IconButton>
        <button
          type="button"
          onClick={() => setModelSheet(true)}
          className="flex min-w-0 items-center gap-1.5 rounded-pill px-2 py-1.5 text-[15px] font-semibold active:bg-surface-2"
        >
          {/* Diisi model aktif di Phase 3. */}
          <span className="truncate">Pilih model</span>
          <ChevronDown size={16} className="shrink-0 text-muted" />
        </button>
        <IconButton label="Chat baru" onClick={() => navigate("/")}>
          <SquarePen size={21} strokeWidth={1.8} />
        </IconButton>
      </div>
    </header>
  );
}
