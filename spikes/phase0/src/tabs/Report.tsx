import { useState } from "react";
import { copyText } from "../lib/platform";
import { clearReport, redact, useReport } from "../lib/report";
import { Button, Json, Section } from "../ui";

export function ReportTab() {
  const entries = useReport();
  const [status, setStatus] = useState("");

  const json = () =>
    JSON.stringify(
      redact({ app: "Mei Phase 0", build: __BUILD__, userAgent: navigator.userAgent, entries }),
      null,
      2,
    );

  const copy = async () => {
    const out = await copyText(json());
    setStatus(out.ok ? `Tersalin (${entries.length} entri). API key sudah disensor.` : `Gagal menyalin: ${out.error}`);
  };

  return (
    <div className="space-y-3">
      <Section title={`Laporan (${entries.length} entri)`} hint="Salin lalu tempel di chat. API key otomatis diganti [REDACTED].">
        <div className="flex flex-wrap gap-2">
          <Button onClick={copy}>Salin laporan</Button>
          <Button
            className="bg-red-700 dark:bg-red-300"
            onClick={() => {
              if (confirm("Hapus semua entri laporan?")) clearReport();
            }}
          >
            Hapus
          </Button>
        </div>
        {status && <p className="text-xs">{status}</p>}
      </Section>
      {[...entries].reverse().map((e, i) => (
        <details key={i} className="rounded-lg border border-neutral-200 p-2 text-xs dark:border-neutral-800">
          <summary>
            <span className="text-neutral-500">{e.at.slice(11, 19)}</span> · {e.section} · {e.name}
          </summary>
          <Json value={e.data} />
        </details>
      ))}
    </div>
  );
}
