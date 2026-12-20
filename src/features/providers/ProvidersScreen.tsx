import { Cpu, Plus } from "lucide-react";
import { useNavigate } from "react-router";
import { ScreenHeader } from "../../components/layout/ScreenHeader";
import { Button } from "../../components/ui/controls";
import { Group, Row } from "../../components/ui/list";
import { useModels, useProviders } from "../../core/db/repositories/providers";
import type { Provider } from "../../core/db/types";

// Daftar provider (mockup v1.9 nomor 8): inisial berwarna, titik status di kanan.

function status(p: Provider) {
  if (!p.enabled) return { text: "Nonaktif", cls: "bg-muted" };
  if (!p.lastCheck) return { text: "Belum diuji", cls: "bg-muted" };
  if (p.lastCheck.models === "ok" && p.lastCheck.stream === "ok") return { text: "Terhubung", cls: "bg-ok" };
  if (p.lastCheck.models === "ok") return { text: "Sebagian", cls: "bg-warn" };
  return { text: "Gagal", cls: "bg-danger" };
}

const AVATAR_COLORS = ["#d97706", "#2563eb", "#7c3aed", "#059669", "#db2777", "#0891b2", "#4b5563"];

/** Inisial dua huruf dengan warna tetap dari nama provider. */
export function ProviderAvatar({ name, off = false }: { name: string; off?: boolean }) {
  const words = name.trim().split(/\s+/);
  const initials = (words.length > 1 ? words[0][0] + words[1][0] : name.replace(/[^A-Za-z0-9]/g, "").slice(0, 2) || "?").toUpperCase();
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return (
    <span
      className="grid size-9 shrink-0 place-items-center rounded-[11px] text-[12.5px] font-bold text-white"
      style={{ background: off ? "var(--surface-2)" : AVATAR_COLORS[h % AVATAR_COLORS.length], color: off ? "var(--fg)" : undefined }}
    >
      {initials}
    </span>
  );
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
            <Group className="mt-1">
              {providers.map((p) => {
                const s = status(p);
                const count = models.filter((m) => m.providerId === p.id && m.available).length;
                return (
                  <Row
                    key={p.id}
                    icon={<ProviderAvatar name={p.name} off={!p.enabled} />}
                    label={p.name}
                    sub={p.enabled ? `${count} model · ${p.baseUrl.replace(/^https?:\/\//, "")}` : "Nonaktif"}
                    onClick={() => navigate(`/settings/providers/${p.id}`)}
                  >
                    <i aria-label={s.text} title={s.text} className={`inline-block size-[7px] shrink-0 rounded-full ${s.cls}`} />
                  </Row>
                );
              })}
            </Group>
            <Group>
              <Row icon={<Plus size={20} />} label="Tambah provider" onClick={() => navigate("/settings/providers/new")} />
              <Row
                icon={<Cpu size={20} />}
                label="Kelola model"
                sub={`${models.filter((m) => !m.hidden).length} model · ${models.filter((m) => m.favorite).length} favorit`}
                onClick={() => navigate("/settings/models")}
              />
            </Group>
          </>
        )}
      </main>
    </div>
  );
}
