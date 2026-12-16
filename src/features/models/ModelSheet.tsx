import { Check, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { useMatch, useNavigate } from "react-router";
import { Badge } from "../../components/ui/controls";
import { Sheet } from "../../components/ui/overlay";
import { useConversation } from "../../core/db/repositories/conversations";
import { useModels, useProviders } from "../../core/db/repositories/providers";
import { useSettings } from "../../core/db/repositories/settings";
import type { Model } from "../../core/db/types";
import { currentQuota, useLive } from "../../stores/live";
import { useUi } from "../../stores/ui";
import { COPY } from "../persona/microcopy";
import { isFree } from "./mappers";
import { haptic } from "../../core/platform/native";
import { chooseModel, formatSunset, modelTags, sortModels } from "./model-utils";
import { regenerateMessage } from "../chat/chat.service";

// Pemilih model (docs/DESIGN.md 5): cari, Gratis per provider, Favorit, lalu semua model per provider.

export function ModelSheet() {
  const open = useUi((s) => s.modelSheetOpen);
  const setOpen = useUi((s) => s.setModelSheet);
  const setChatSettings = useUi((s) => s.setChatSettings);
  const navigate = useNavigate();
  const match = useMatch("/c/:id");
  const conversationId = match?.params.id ?? null;
  const conversation = useConversation(conversationId ?? undefined);
  const settings = useSettings();
  const models = useModels();
  const providers = useProviders();
  const rates = useLive((s) => s.rates);
  const [query, setQuery] = useState("");
  // Dibuka dari tekan lama tombol ulangi: model yang dipilih langsung dipakai untuk jawaban alternatif.
  const regenFor = useUi((s) => s.regenFor);
  const setRegenFor = useUi((s) => s.setRegenFor);
  const showToast = useUi((s) => s.showToast);
  const close = () => {
    if (useUi.getState().regenFor) setRegenFor(null);
    else setOpen(false);
    setQuery("");
  };

  const selected = conversation?.modelRef ?? settings?.defaultModelRef ?? null;
  const visible = useMemo(() => {
    const enabled = new Set((providers ?? []).filter((p) => p.enabled).map((p) => p.id));
    const q = query.trim().toLowerCase();
    return (models ?? []).filter(
      (m) => enabled.has(m.providerId) && m.available && !m.hidden && (!q || m.name.toLowerCase().includes(q) || m.modelId.toLowerCase().includes(q)),
    );
  }, [models, providers, query]);

  const sections = useMemo(() => {
    const out: { title: string; items: Model[] }[] = [];
    const ps = providers ?? [];
    const multi = ps.filter((p) => p.enabled).length > 1;
    for (const p of ps) {
      const free = sortModels(visible.filter((m) => m.providerId === p.id && isFree(m)));
      if (free.length) out.push({ title: `Gratis · ${p.name}`, items: free });
    }
    const fav = sortModels(visible.filter((m) => m.favorite && !isFree(m)));
    if (fav.length) out.push({ title: "Favorit", items: fav });
    for (const p of ps) {
      const rest = sortModels(visible.filter((m) => m.providerId === p.id && !isFree(m) && !m.favorite));
      if (rest.length) out.push({ title: multi ? `Semua model · ${p.name}` : "Semua model", items: rest });
    }
    return out;
  }, [visible, providers]);

  const pick = async (m: Model) => {
    haptic.tap();
    if (regenFor) {
      close();
      await regenerateMessage(regenFor.conversationId, regenFor.messageId, { modelRef: m.id }).catch((e) => showToast(String((e as Error)?.message ?? e)));
      return;
    }
    await chooseModel(m.id, conversationId);
    close();
  };

  return (
    <Sheet open={open} onClose={close} title={regenFor ? "Ulangi dengan model" : "Pilih model"} tall>
      <label className="mb-3 flex items-center gap-2 rounded-md border border-line bg-surface px-3 py-2.5 text-muted">
        <Search size={17} />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="min-w-0 flex-1 bg-transparent text-[14px] text-fg outline-none placeholder:text-muted"
          placeholder={models?.length ? `Cari ${models.length} model` : "Cari model"}
        />
      </label>

      <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
        {models && models.length === 0 && <p className="px-1 pt-6 text-center text-[14px] text-muted">{COPY.noModels}</p>}
        {models && models.length > 0 && sections.length === 0 && (
          <p className="px-1 pt-6 text-center text-[14px] text-muted">Tidak ada model yang cocok.</p>
        )}
        {sections.map((s) => (
          <section key={s.title} className="mb-2">
            <h3 className="mt-1.5 mb-1.5 text-[11.5px] font-medium tracking-[0.08em] text-muted uppercase">{s.title}</h3>
            {s.items.map((m) => {
              const q = currentQuota(rates[m.id]);
              const soon = m.sunsetAt && m.sunsetAt > Date.now() ? m.sunsetAt : null;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => void pick(m)}
                  className={`flex w-full items-center gap-3 rounded-md px-2.5 py-2.5 text-left ripple ${m.id === selected ? "bg-surface-2" : ""}`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14.5px] font-medium">{m.name}</span>
                    <span className="block truncate text-[12px] text-muted">
                      {m.modelId}
                      {q && ` · sisa ${q.remaining}/${q.limit}`}
                      {soon && <span className="text-warn"> · berakhir {formatSunset(soon)}</span>}
                    </span>
                  </span>
                  <span className="flex shrink-0 gap-1">
                    {modelTags(m).map((t) => (
                      <Badge key={t} solid={t === "Gratis"}>{t}</Badge>
                    ))}
                  </span>
                  {m.id === selected && <Check size={18} className="shrink-0" />}
                </button>
              );
            })}
          </section>
        ))}
      </div>

      <div className="mt-2 flex gap-2">
        {conversationId && (
          <button
            type="button"
            onClick={() => {
              close();
              setChatSettings(true);
            }}
            className="flex-1 rounded-md border border-line py-3 text-[14.5px] font-medium ripple"
          >
            Pengaturan chat ini
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            close();
            navigate("/settings/providers");
          }}
          className="flex-1 rounded-md border border-line py-3 text-[14.5px] font-medium ripple"
        >
          Kelola provider
        </button>
      </div>
    </Sheet>
  );
}
