import { useState } from "react";
import { useNavigate } from "react-router";
import { ScreenHeader } from "../../components/layout/ScreenHeader";
import { Button } from "../../components/ui/controls";
import { MeiMark, type MeiState } from "../../components/ui/MeiMark";
import { useUi } from "../../stores/ui";

// Pratinjau fase tanda Mei (hanya di Mei Dev). Untuk menilai gerakan di perangkat sebelum dipakai.

const STATES: { id: MeiState; label: string; when: string }[] = [
  { id: "idle", label: "Idle", when: "Layar sambutan, menunggu" },
  { id: "listening", label: "Mendengar", when: "Kamu sedang mengetik" },
  { id: "thinking", label: "Berpikir", when: "Model berpikir, belum ada teks" },
  { id: "streaming", label: "Menjawab", when: "Teks sedang mengalir" },
  { id: "waiting", label: "Menunggu", when: "Antrean kuota" },
  { id: "error", label: "Error", when: "Jawaban gagal (sekali)" },
  { id: "intro", label: "Intro", when: "Aplikasi dibuka" },
  { id: "static", label: "Diam", when: "Pesan lama, sidebar" },
];

export function MarkPreviewScreen() {
  const navigate = useNavigate();
  const setIntro = useUi((s) => s.setIntro);
  const [state, setState] = useState<MeiState>("idle");
  // Kunci baru setiap memilih fase agar animasi sekali jalan (error, intro) bisa diulang.
  const [run, setRun] = useState(0);
  const info = STATES.find((s) => s.id === state)!;

  return (
    <div className="flex h-full flex-col">
      <ScreenHeader title="Pratinjau ikon Mei" />
      <main className="pb-safe min-h-0 flex-1 overflow-y-auto px-4 pb-8">
        <div className="mb-5 flex flex-col items-center rounded-md border border-line bg-surface py-10">
          <MeiMark key={`big-${run}`} size={112} state={state} />
          <div className="mt-6 text-[16px] font-semibold">{info.label}</div>
          <div className="text-[13px] text-muted">{info.when}</div>
        </div>

        <div className="mb-5 flex items-end justify-around rounded-md border border-line bg-surface px-4 py-5">
          {[14, 18, 28, 44, 72].map((s) => (
            <div key={s} className="flex flex-col items-center gap-2">
              <MeiMark key={`${s}-${run}`} size={s} state={state} />
              <span className="text-[11px] text-muted">{s}px</span>
            </div>
          ))}
        </div>

        <div className="mb-5 grid grid-cols-2 gap-2">
          {STATES.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setState(s.id);
                setRun((r) => r + 1);
              }}
              className={`ripple rounded-md border px-3 py-2.5 text-left ${s.id === state ? "border-fg bg-surface-2" : "border-line bg-surface"}`}
            >
              <span className="block text-[14px] font-semibold">{s.label}</span>
              <span className="block text-[12px] text-muted">{s.when}</span>
            </button>
          ))}
        </div>

        <Button
          variant="primary"
          className="w-full"
          onClick={() => {
            navigate("/");
            setIntro("running");
          }}
        >
          Putar intro pembuka
        </Button>
        <p className="mt-2 text-center text-[12px] text-muted">Ikon tergambar di tengah, lalu meluncur ke layar sambutan.</p>
      </main>
    </div>
  );
}
