import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { useNavigate } from "react-router";
import { IconButton } from "../ui/controls";

/** Header layar sekunder (pengaturan dan turunannya). */
export function ScreenHeader({ title, right }: { title: string; right?: ReactNode }) {
  const navigate = useNavigate();
  return (
    <header className="pt-safe shrink-0">
      <div className="flex h-14 items-center gap-1.5 px-2 text-lg font-bold">
        <IconButton label="Kembali" onClick={() => navigate(-1)}>
          <ArrowLeft size={22} />
        </IconButton>
        <span className="min-w-0 flex-1 truncate">{title}</span>
        {right}
      </div>
    </header>
  );
}
