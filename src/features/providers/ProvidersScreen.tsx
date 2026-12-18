import { Plus } from "lucide-react";
import { useNavigate } from "react-router";
import { ScreenHeader } from "../../components/layout/ScreenHeader";
import { Button } from "../../components/ui/controls";
import { Group, Row } from "../../components/ui/list";
import { useModels, useProviders } from "../../core/db/repositories/providers";
import type { Provider } from "../../core/db/types";

function status(p: Provider) {
  if (!p.enabled) return { text: "Nonaktif", cls: "bg-muted" };
  if (!p.lastCheck) return { text: "Belum diuji", cls: "bg-muted" };
  if (p.lastCheck.models === "ok" && p.lastCheck.stream === "ok") return { text: "Terhubung", cls: "bg-ok" };
  if (p.lastCheck.models === "ok") return { text: "Sebagian", cls: "bg-warn" };
  return { text: "Gagal", cls: "bg-danger" };
}

export function ProvidersScreen() {
  const navigate = useNavigate();
  const providers = useProviders();
  const models = useModels() ?? [];

  return (
    <div className="flex h-full flex-col">
      <ScreenHeader title="Provider" />
      <main className="pb-safe min-h-0 flex-1 overflow-y-auto pb-6">
        {providers && providers.length === 0 && (
          <div className="mx-6 mt-10 text-center">
            <p className="mb-5 text-[14.5px] text-muted">Belum ada provider. Tambahkan Kenari atau provider lain yang kompatibel dengan OpenAI API.</p>
            <Button variant="primary" onClick={() => navigate("/settings/providers/new")}>Tambah provider</Button>
          </div>
        )}
        {providers && providers.length > 0 && (
          <>
            <Group>
              {providers.map((p) => {
                const s = status(p);
                const count = models.filter((m) => m.providerId === p.id && m.available).length;
                return (
                  <Row
                    key={p.id}
                    label={p.name}
                    sub={`${count} model · ${p.baseUrl.replace(/^https?:\/\//, "")}`}
                    value={
                      <span className="flex items-center gap-1.5">
                        <i className={`inline-block size-[7px] rounded-full ${s.cls}`} /> {s.text}
                      </span>
                    }
                    chevron
                    onClick={() => navigate(`/settings/providers/${p.id}`)}
                  />
                );
              })}
            </Group>
            <div className="mx-4 mt-3 flex gap-2">
              <Button onClick={() => navigate("/settings/providers/new")} className="flex items-center gap-1.5">
                <Plus size={16} /> Tambah provider
              </Button>
              <Button onClick={() => navigate("/settings/models")}>Kelola model</Button>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
