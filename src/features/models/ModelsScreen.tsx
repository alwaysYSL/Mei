import { Check, Eye, EyeOff, Search, Star } from "lucide-react";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { ScreenHeader } from "../../components/layout/ScreenHeader";
import { Badge, IconButton, Segmented } from "../../components/ui/controls";
import { setModelFlags, useModels, useProviders } from "../../core/db/repositories/providers";
import { setSetting, useSettings } from "../../core/db/repositories/settings";
import type { Model } from "../../core/db/types";
import { isFree } from "./mappers";
import { formatSunset, modelTags, sortModels } from "./model-utils";

// Model Explorer (docs/BLUEPRINT.md 4.E): cari, filter, favorit, sembunyikan, model default.
// Ketuk baris untuk menjadikannya model default chat baru.

type Filter = "all" | "free" | "fav" | "hidden";

export function ModelsScreen() {
  const [params] = useSearchParams();
  const providerFilter = params.get("provider");
  const models = useModels();
  const providers = useProviders() ?? [];
  const settings = useSettings();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [now] = useState(() => Date.now());

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sortModels(
      (models ?? []).filter((m) => {
        if (providerFilter && m.providerId !== providerFilter) return false;
        if (q && !m.name.toLowerCase().includes(q) && !m.modelId.toLowerCase().includes(q)) return false;
        if (filter === "hidden") return m.hidden;
        if (m.hidden) return false;
        if (filter === "free") return isFree(m);
        if (filter === "fav") return m.favorite;
        return true;
      }),
    );
  }, [models, query, filter, providerFilter]);

  const providerName = (id: string) => providers.find((p) => p.id === id)?.name ?? "";
  const title = providerFilter ? `Model · ${providerName(providerFilter)}` : "Model";

  return (
    <div className="flex h-full flex-col">
      <ScreenHeader title={title} />
      <div className="mx-4 mb-2 space-y-2.5">
        <label className="flex items-center gap-2 rounded-md border border-line bg-surface px-3 py-2.5 text-muted">
          <Search size={17} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} className="min-w-0 flex-1 bg-transparent text-[14px] text-fg outline-none placeholder:text-muted" placeholder="Cari model" />
        </label>
        <Segmented<Filter>
          label="Filter"
          value={filter}
          onChange={setFilter}
          options={[{ value: "all", label: "Semua" }, { value: "free", label: "Gratis" }, { value: "fav", label: "Favorit" }, { value: "hidden", label: "Tersembunyi" }]}
        />
      </div>
      <main className="pb-safe min-h-0 flex-1 overflow-y-auto px-2 pb-6">
        {models && list.length === 0 && <p className="px-4 pt-8 text-center text-[14px] text-muted">Tidak ada model.</p>}
        {list.map((m) => (
          <ModelRow key={m.id} m={m} now={now} isDefault={settings?.defaultModelRef === m.id} providerLabel={providerFilter ? "" : providerName(m.providerId)} />
        ))}
      </main>
    </div>
  );
}

function ModelRow({ m, isDefault, providerLabel, now }: { m: Model; isDefault: boolean; providerLabel: string; now: number }) {
  const soon = m.sunsetAt && m.sunsetAt > now ? m.sunsetAt : null;
  const ctx = m.contextLength ? `${Math.round(m.contextLength / 1000)}K konteks` : null;
  return (
    <div className={`flex items-center gap-1 rounded-md px-2 transition-colors duration-200 ${isDefault ? "bg-surface-2" : ""} ${m.available ? "" : "opacity-50"}`}>
      <button type="button" onClick={() => void setSetting("defaultModelRef", m.id)} className="ripple -ml-2 min-w-0 flex-1 rounded-md py-2.5 pl-2 text-left" disabled={!m.available}>
        <span className="flex items-center gap-1.5">
          <span className="truncate text-[14.5px] font-medium">{m.name}</span>
          {isDefault && <Check size={15} className="shrink-0" aria-label="Model default" />}
        </span>
        <span className="block truncate text-[12px] text-muted">
          {[providerLabel, m.modelId, ctx].filter(Boolean).join(" · ")}
          {!m.available && " · tidak tersedia"}
          {soon && <span className="text-warn"> · berakhir {formatSunset(soon)}</span>}
        </span>
        <span className="mt-1 flex gap-1">
          {modelTags(m).map((t) => (
            <Badge key={t} solid={t === "Gratis"}>{t}</Badge>
          ))}
        </span>
      </button>
      <IconButton label={m.favorite ? "Hapus dari favorit" : "Jadikan favorit"} onClick={() => void setModelFlags(m.id, { favorite: !m.favorite })}>
        <Star size={19} className={m.favorite ? "fill-fg" : "text-muted"} />
      </IconButton>
      <IconButton label={m.hidden ? "Tampilkan" : "Sembunyikan"} onClick={() => void setModelFlags(m.id, { hidden: !m.hidden })}>
        {m.hidden ? <Eye size={19} className="text-muted" /> : <EyeOff size={19} className="text-muted" />}
      </IconButton>
    </div>
  );
}
