import { ArrowLeft, X } from "lucide-react";
import type { ReactNode } from "react";
import { useNavigate } from "react-router";
import { IconButton } from "../ui/controls";

/** Header layar sekunder (pengaturan dan turunannya). `close`: × untuk Pengaturan utama. */
export function ScreenHeader({ title, right, close = false }: { title: string; right?: ReactNode; close?: boolean }) {
  const navigate = useNavigate();
  return (
    <header className="pt-safe shrink-0">
      <div className="flex h-[60px] items-center gap-2 px-2 pr-3 text-[19px] font-semibold">
        <IconButton label={close ? "Tutup" : "Kembali"} onClick={() => navigate(-1)}>
          {close ? <X size={22} /> : <ArrowLeft size={22} />}
        </IconButton>
        <span className="min-w-0 flex-1 truncate">{title}</span>
        {right}
      </div>
    </header>
  );
}
