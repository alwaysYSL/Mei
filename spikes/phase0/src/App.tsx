import { useState } from "react";
import { BackgroundTab } from "./tabs/Background";
import { ConnectionTab } from "./tabs/Connection";
import { ParamsTab } from "./tabs/Params";
import { RenderTab } from "./tabs/Render";
import { ReportTab } from "./tabs/Report";
import { StorageTab } from "./tabs/Storage";
import { isNative } from "./lib/platform";

const TABS = [
  { id: "conn", label: "Koneksi", el: <ConnectionTab /> },
  { id: "params", label: "Parameter", el: <ParamsTab /> },
  { id: "render", label: "Render", el: <RenderTab /> },
  { id: "bg", label: "Background", el: <BackgroundTab /> },
  { id: "storage", label: "Storage", el: <StorageTab /> },
  { id: "report", label: "Laporan", el: <ReportTab /> },
];

export default function App() {
  const [tab, setTab] = useState("conn");
  return (
    <div className="mx-auto min-h-dvh max-w-2xl pb-10">
      <header className="sticky top-0 z-10 border-b border-neutral-200 bg-white/95 pt-[env(safe-area-inset-top)] backdrop-blur dark:border-neutral-800 dark:bg-neutral-950/95">
        <div className="flex items-baseline justify-between px-3 pt-2">
          <h1 className="text-base font-semibold">Mei · Phase 0</h1>
          <span className="text-xs text-neutral-500">
            build {__BUILD__} · {isNative ? "native" : "browser"}
          </span>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-2 py-2">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`shrink-0 rounded-full px-3 py-1 text-sm ${tab === t.id ? "bg-neutral-900 text-white dark:bg-white dark:text-neutral-900" : "text-neutral-600 dark:text-neutral-400"}`}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </header>
      <main className="p-3">
        {TABS.map((t) => (
          // Semua tab tetap ter-mount agar uji yang berjalan tidak terputus saat pindah tab.
          <div key={t.id} hidden={tab !== t.id}>
            {t.el}
          </div>
        ))}
      </main>
    </div>
  );
}
