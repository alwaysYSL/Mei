import { Eye, Star } from "lucide-react";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { ScreenHeader } from "../../components/layout/ScreenHeader";
import { Segmented } from "../../components/ui/controls";
import { Chips, SearchField } from "../../components/ui/list";
import { useLongPress } from "../../components/ui/useLongPress";
import { setModelFlags, useModels, useProviders } from "../../core/db/repositories/providers";
import { setSetting, useSettings } from "../../core/db/repositories/settings";
import type { Model } from "../../core/db/types";
import { haptic } from "../../core/platform/native";
import { useUi } from "../../stores/ui";
import { isFree } from "./mappers";
import { formatSunset, modelMeta, sortModels } from "./model-utils";

// Model Explorer (docs/BLUEPRINT.md 4.E; mockup v1.9 nomor 10): chip provider dengan jumlah model,
// lalu segmen filter. Provider terakhir diingat. Ketuk = model default, bintang = favorit,
// tekan lama = sembunyikan (atau tampilkan lagi di filter Tersembunyi).

type Filter = "all" | "fav" | "free" | "hidden";
const ALL = "__all";

export function ModelsScreen() {
  const [params] = useSearchParams();
  const models = useModels();
  const providers = useProviders() ?? [];
  const settings = useSettings();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [picked, setPicked] = useState<string | null>(params.get("provider"));
  const [now] = useState(() => Date.now());

  // Urutan pilihan provider: dari tautan (?provider=), lalu yang terakhir dipilih, lalu semua.
  const saved = settings?.modelsProvider ?? null;
  const candidate = picked ?? saved;
  const activeProvider = candidate && providers.some((p) => p.id === candidate) ? candidate : null;
  const choose = (v: string) => {
    const id = v === ALL ? null : v;
    setPicked(id ?? ALL);
    void setSetting("modelsProvider", id);
  };

  const counts = useMemo(() => {
    const c = new Map<string, number>();
    for (const m of models ?? []) if (!m.hidden) c.set(m.providerId, (c.get(m.providerId) ?? 0) + 1);
    return c;
  }, [models]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sortModels(
      (models ?? []).filter((m) => {
        // Pencarian selalu ke semua provider.
        if (!q && activeProvider && m.providerId !== activeProvider) return false;
        if (q && !m.name.toLowerCase().includes(q) && !m.modelId.toLowerCase().includes(q)) return false;
        if (filter === "hidden") return m.hidden;
        if (m.hidden) return false;
        if (filter === "free") return isFree(m);
        if (filter === "fav") return m.favorite;
        return true;
      }),
    );
  }, [models, query, filter, activeProvider]);

  const providerName = (id: string) => providers.find((p) => p.id === id)?.name ?? "";
  const showProvider = !activeProvider || query.trim() !== "";
  const heading = query.trim()
    ? `${list.length} hasil di semua provider`
    : activeProvider
      ? `${providerName(activeProvider)} · ${list.length} model`
      : `${list.length} model`;

  return (
    <div className="flex h-full flex-col">
      <ScreenHeader title="Model" />
      <div className="space-y-3 pb-1">
        <SearchField value={query} onChange={setQuery} placeholder="Cari model" className="mx-4" />
        {providers.length > 1 && (
          <Chips
            label="Provider"
            value={activeProvider ?? ALL}
            onChange={choose}
            options={[{ value: ALL, label: "Semua" }, ...providers.map((p) => ({ value: p.id, label: `${p.name} · ${counts.get(p.id) ?? 0}` }))]}
          />
        )}
        <div className="px-4">
          <Segmented<Filter>
            full
            label="Filter"
            value={filter}
            onChange={setFilter}
            options={[{ value: "all", label: "Semua" }, { value: "fav", label: "Favorit" }, { value: "free", label: "Gratis" }, { value: "hidden", label: "Tersembunyi" }]}
          />
        </div>
      </div>
      <main className="pb-safe min-h-0 flex-1 overflow-y-auto px-4 pb-6">
        {models && <h2 className="mx-1.5 mt-4 mb-2 text-[13.5px] font-medium text-muted">{heading}</h2>}
        {models && list.length === 0 && <p className="px-4 pt-6 text-center text-[14px] text-muted">{filter === "hidden" ? "Tidak ada model tersembunyi." : "Tidak ada model."}</p>}
        {list.length > 0 && (
          <div className="divide-y divide-line overflow-hidden rounded-[20px] bg-surface">
            {list.map((m) => (
              <ModelRow key={m.id} m={m} now={now} isDefault={settings?.defaultModelRef === m.id} providerLabel={showProvider ? providerName(m.providerId) : ""} />
            ))}
          </div>
        )}
        {filter !== "hidden" && list.length > 0 && <p className="mx-1.5 mt-2 text-[12.5px] text-muted">Tekan lama untuk menyembunyikan model.</p>}
      </main>
    </div>
  );
}

function ModelRow({ m, isDefault, providerLabel, now }: { m: Model; isDefault: boolean; providerLabel: string; now: number }) {
  const showToast = useUi((s) => s.showToast);
  const soon = m.sunsetAt && m.sunsetAt > now ? m.sunsetAt : null;
  const toggleHidden = () => {
    void setModelFlags(m.id, { hidden: !m.hidden });
    showToast(m.hidden ? `${m.name} ditampilkan lagi` : `${m.name} disembunyikan`);
  };
  const lp = useLongPress(toggleHidden);
  return (
    <div className={`flex min-h-[64px] items-center ${m.available ? "" : "opacity-50"}`}>
      <button
        type="button"
        {...lp.handlers}
        onClick={() => {
          if (lp.fired() || !m.available) return;
          haptic.tap();
          void setSetting("defaultModelRef", m.id);
        }}
        className="ripple min-w-0 flex-1 self-stretch py-2.5 pr-2 pl-[18px] text-left"
      >
        <span className="block truncate text-[15.5px] font-medium">{m.name}</span>
        <span className="block truncate text-[13px] text-muted">
          {[providerLabel, modelMeta(m)].filter(Boolean).join(" · ")}
          {!m.available && " · tidak tersedia"}
          {soon && <span className="text-warn"> · berakhir {formatSunset(soon)}</span>}
        </span>
      </button>
      {m.hidden ? (
        <button type="button" aria-label="Tampilkan" onClick={toggleHidden} className="ripple grid h-full w-14 shrink-0 place-items-center self-stretch text-muted">
          <Eye size={19} />
        </button>
      ) : (
        <>
          {isDefault && <span className="mr-1 shrink-0 rounded-full bg-ac-model px-2 py-0.5 text-[11.5px] font-semibold text-on-ac-model">Default</span>}
          <button
            type="button"
            aria-label={m.favorite ? "Hapus dari favorit" : "Jadikan favorit"}
            aria-pressed={m.favorite}
            onClick={() => {
              haptic.tap();
              void setModelFlags(m.id, { favorite: !m.favorite });
            }}
            className="ripple grid w-14 shrink-0 place-items-center self-stretch"
          >
            <Star size={19} className={m.favorite ? "fill-ac-star text-ac-star" : "text-muted"} />
          </button>
        </>
      )}
    </div>
  );
}
