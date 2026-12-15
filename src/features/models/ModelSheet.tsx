import { Search } from "lucide-react";
import { useNavigate } from "react-router";
import { Sheet } from "../../components/ui/overlay";
import { COPY } from "../persona/microcopy";
import { useUi } from "../../stores/ui";

// Pemilih model (docs/DESIGN.md 5). Daftar model diisi di Phase 3.

export function ModelSheet() {
  const open = useUi((s) => s.modelSheetOpen);
  const setOpen = useUi((s) => s.setModelSheet);
  const navigate = useNavigate();
  const close = () => setOpen(false);

  return (
    <Sheet open={open} onClose={close} title="Pilih model" tall>
      <label className="mb-3.5 flex items-center gap-2 rounded-md border border-line bg-surface px-3 py-2.5 text-muted">
        <Search size={17} />
        <input className="min-w-0 flex-1 bg-transparent text-[14px] text-fg outline-none placeholder:text-muted" placeholder="Cari model" disabled />
      </label>
      <p className="flex-1 px-1 pt-6 text-center text-[14px] text-muted">{COPY.noModels}</p>
      <button
        type="button"
        onClick={() => {
          close();
          navigate("/settings");
        }}
        className="rounded-md border border-line py-3 text-[14.5px] font-medium active:bg-surface-2"
      >
        Kelola model dan provider
      </button>
    </Sheet>
  );
}
