import { Copy, RotateCw, Share2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useBackToClose } from "../../components/ui/useBackToClose";
import { copyText, haptic, shareFile } from "../../core/platform/native";
import { useUi } from "../../stores/ui";

// Pratinjau HTML/CSS/JS layar penuh (docs/BLUEPRINT.md 15.F, mockup v1.2 nomor 6).
// Kode berjalan di /preview.html dalam iframe sandbox tanpa allow-same-origin: origin buram, tidak
// bisa membaca data Mei. Kode dikirim lewat postMessage setelah halaman siap.

type Tab = "result" | "code" | "console";
interface LogLine {
  level: string;
  text: string;
}

export function PreviewOverlay({ code, resolve, onClose }: { code: string; resolve?: (code: string) => Promise<string>; onClose: () => void }) {
  useBackToClose(true, onClose);
  const showToast = useUi((s) => s.showToast);
  const frame = useRef<HTMLIFrameElement>(null);
  const [tab, setTab] = useState<Tab>("result");
  const [run, setRun] = useState(0);
  const [logs, setLogs] = useState<LogLine[]>([]);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      const m = e.data as { source?: string; type?: string; data?: LogLine };
      if (m?.source !== "mei-preview") return;
      if (m.type === "ready") {
        const win = frame.current?.contentWindow;
        void (resolve ? resolve(code) : Promise.resolve(code)).then((html) => win?.postMessage({ source: "mei", type: "render", html }, "*"));
      }
      else if (m.type === "console" && m.data) setLogs((l) => [...l.slice(-199), m.data!]);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [code, resolve]);

  const errors = logs.filter((l) => l.level === "error").length;

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Pratinjau" className="anim-fade pt-safe pb-safe fixed inset-0 z-70 flex flex-col bg-bg text-fg">
      <div className="flex h-14 shrink-0 items-center gap-1 px-2">
        <button type="button" aria-label="Tutup" onClick={onClose} className="ripple grid size-10 place-items-center rounded-xl">
          <X size={22} />
        </button>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="text-[15px] font-semibold">Pratinjau</div>
          <div className="truncate text-[11.5px] text-muted">Berjalan terisolasi, tanpa akses ke data Mei</div>
        </div>
        <button
          type="button"
          aria-label="Salin kode"
          onClick={() => {
            haptic.tap();
            void copyText(code).then((ok) => showToast(ok ? "Kode disalin" : "Gagal menyalin"));
          }}
          className="ripple grid size-10 place-items-center rounded-xl"
        >
          <Copy size={20} />
        </button>
        <button
          type="button"
          aria-label="Muat ulang"
          onClick={() => {
            setLogs([]);
            setRun((r) => r + 1);
          }}
          className="ripple grid size-10 place-items-center rounded-xl"
        >
          <RotateCw size={20} />
        </button>
        <button
          type="button"
          aria-label="Bagikan file HTML"
          onClick={() =>
            void (resolve ? resolve(code) : Promise.resolve(code))
              .then((html) => shareFile("pratinjau-mei.html", html))
              .catch((e) => showToast(String((e as Error)?.message ?? e)))
          }
          className="ripple grid size-10 place-items-center rounded-xl"
        >
          <Share2 size={20} />
        </button>
      </div>

      <div className="relative mx-3 min-h-0 flex-1 overflow-hidden rounded-[18px] border border-line bg-white">
        <iframe
          key={run}
          ref={frame}
          title="Hasil pratinjau"
          src="/preview.html"
          sandbox="allow-scripts allow-modals allow-forms allow-pointer-lock"
          className={`absolute inset-0 size-full border-0 ${tab === "result" ? "" : "invisible"}`}
        />
        {tab === "code" && (
          <pre className="absolute inset-0 overflow-auto bg-code p-3 font-mono text-[12.5px] leading-[1.55] whitespace-pre text-fg">{code}</pre>
        )}
        {tab === "console" && (
          <div className="absolute inset-0 overflow-auto bg-code p-3 font-mono text-[12px] leading-[1.5]">
            {logs.length === 0 ? (
              <p className="text-muted">Belum ada keluaran konsol.</p>
            ) : (
              logs.map((l, i) => (
                <div key={i} className={`border-b border-line py-1 whitespace-pre-wrap ${l.level === "error" ? "text-danger" : l.level === "warn" ? "text-warn" : "text-fg"}`}>
                  {l.text}
                </div>
              ))
            )}
          </div>
        )}
      </div>

      <div className="flex shrink-0 gap-1.5 px-3 py-3">
        {(
          [
            ["result", "Hasil"],
            ["code", "Kode"],
            ["console", `Konsol · ${logs.length}${errors ? ` (${errors} error)` : ""}`],
          ] as [Tab, string][]
        ).map(([t, label]) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`ripple flex-1 rounded-pill border py-2.5 text-[13.5px] ${tab === t ? "border-transparent bg-ac-ctrl font-semibold text-on-ac-ctrl" : "border-line"}`}
          >
            {label}
          </button>
        ))}
      </div>
    </div>,
    document.body,
  );
}
