import { Check } from "lucide-react";
import { useMemo, useState } from "react";
import { useMatch, useNavigate } from "react-router";
import { Chips, SearchField } from "../../components/ui/list";
import { Sheet } from "../../components/ui/overlay";
import { useConversation } from "../../core/db/repositories/conversations";
import { useModels, useProviders } from "../../core/db/repositories/providers";
import { setSetting, useSettings } from "../../core/db/repositories/settings";
import type { Model } from "../../core/db/types";
import { currentQuota, useLive } from "../../stores/live";
import { useUi } from "../../stores/ui";
import { COPY } from "../persona/microcopy";
import { isFree, isMediaOnly } from "./mappers";
import { haptic } from "../../core/platform/native";
import { chooseModel, formatSunset, modelMeta, noteRecentModel, sortModels } from "./model-utils";
import { regenerateMessage } from "../chat/chat.service";

// Pemilih model (docs/DESIGN.md 5; mockup v1.9 nomor 21): chip Favorit, Terakhir (5 model terakhir),
// lalu satu chip per provider, jadi tidak perlu menggulir panjang. Cari selalu ke semua provider.

const FAV = "__fav";

const lowerFirst = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);
const orList = (xs: string[]) => (xs.length <= 2 ? xs.join(" atau ") : `${xs.slice(0, -1).join(", ")}, atau ${xs[xs.length - 1]}`);
const RECENT = "__recent";

export function ModelSheet() {
  const open = useUi((s) => s.modelSheetOpen);
  const setOpen = useUi((s) => s.setModelSheet);
  const setChatSettings = useUi((s) => s.setChatSettings);
  const navigate = useNavigate();
  const match = useMatch("/c/:id");
  const conversationId = match?.params.id ?? null;
  // Dibuka dari Imagine (Bantu prompt atau pengaturannya): memilih model untuk Bantu prompt.
  const imagineMatch = useMatch("/imagine/*");
  const imagineSettings = useMatch("/settings/tools/imagine");
  const forImagine = !!imagineMatch || !!imagineSettings;
  const conversation = useConversation(conversationId ?? undefined);
  const settings = useSettings();
  const models = useModels();
  const providers = useProviders();
  const rates = useLive((s) => s.rates);
  const [query, setQuery] = useState("");
  const [now] = useState(() => Date.now());
  // `null` = chip otomatis: Favorit jika ada, lalu Terakhir, lalu provider pertama.
  const [tab, setTab] = useState<string | null>(null);
  // Dibuka dari tekan lama tombol ulangi: model yang dipilih langsung dipakai untuk jawaban alternatif.
  const regenFor = useUi((s) => s.regenFor);
  const setRegenFor = useUi((s) => s.setRegenFor);
  const showToast = useUi((s) => s.showToast);
  const close = () => {
    if (useUi.getState().regenFor) setRegenFor(null);
    else setOpen(false);
    setQuery("");
    setTab(null);
  };

  const selected = forImagine ? (settings?.imagineHelperModel ?? settings?.defaultModelRef ?? null) : (conversation?.modelRef ?? settings?.defaultModelRef ?? null);
  const enabledProviders = useMemo(() => (providers ?? []).filter((p) => p.enabled), [providers]);
  const usable = useMemo(() => {
    const enabled = new Set(enabledProviders.map((p) => p.id));
    // Model khusus gambar/video dipakai di Imagine, bukan di chat (docs/BLUEPRINT.md 15.W.10).
    return (models ?? []).filter((m) => enabled.has(m.providerId) && m.available && !m.hidden && !isMediaOnly(m));
  }, [models, enabledProviders]);

  const favorites = useMemo(() => sortModels(usable.filter((m) => m.favorite)), [usable]);
  const recent = useMemo(() => {
    const byId = new Map(usable.map((m) => [m.id, m]));
    return (settings?.recentModels ?? []).map((id) => byId.get(id)).filter((m): m is Model => !!m);
  }, [usable, settings?.recentModels]);

  const auto = favorites.length ? FAV : recent.length ? RECENT : (enabledProviders[0]?.id ?? FAV);
  const active = tab && (tab === FAV || tab === RECENT || enabledProviders.some((p) => p.id === tab)) ? tab : auto;

  const q = query.trim().toLowerCase();
  const items = useMemo(() => {
    if (q) return sortModels(usable.filter((m) => m.name.toLowerCase().includes(q) || m.modelId.toLowerCase().includes(q)));
    if (active === FAV) return favorites;
    if (active === RECENT) return recent;
    // Model gratis di atas, lalu sisanya.
    const own = usable.filter((m) => m.providerId === active);
    return [...sortModels(own.filter(isFree)), ...sortModels(own.filter((m) => !isFree(m)))];
  }, [q, usable, active, favorites, recent]);

  const providerName = (id: string) => enabledProviders.find((p) => p.id === id)?.name ?? "";
  const showProvider = q !== "" || active === FAV || active === RECENT;
  const providerList = enabledProviders.map((p) => p.name);
  const empty = q
    ? "Tidak ada model yang cocok."
    : active === FAV
      ? "Belum ada favorit. Beri bintang di Pengaturan, Model."
      : active === RECENT
        ? "Belum ada model yang dipakai."
        : "Provider ini belum punya model.";

  const pick = async (m: Model) => {
    haptic.tap();
    if (regenFor) {
      close();
      void noteRecentModel(m.id);
      await regenerateMessage(regenFor.conversationId, regenFor.messageId, { modelRef: m.id }).catch((e) => showToast(String((e as Error)?.message ?? e)));
      return;
    }
    if (forImagine) {
      await setSetting("imagineHelperModel", m.id);
      void noteRecentModel(m.id);
    } else await chooseModel(m.id, conversationId);
    close();
  };

  return (
    <Sheet open={open} onClose={close} title={regenFor ? "Ulangi dengan model" : forImagine ? "Model untuk Bantu prompt" : "Pilih model"} tall>
      <SearchField value={query} onChange={setQuery} placeholder={enabledProviders.length > 1 ? "Cari di semua provider" : "Cari model"} className="mb-3" />
      {!q && models && models.length > 0 && (
        <Chips
          label="Kelompok model"
          value={active}
          onChange={setTab}
          className="-mx-5 mb-2 px-5"
          options={[{ value: FAV, label: "Favorit" }, { value: RECENT, label: "Terakhir" }, ...enabledProviders.map((p) => ({ value: p.id, label: p.name }))]}
        />
      )}

      <div className="-mx-5 min-h-0 flex-1 overflow-y-auto">
        {models && models.length === 0 && <p className="px-5 pt-6 text-center text-[14px] text-muted">{COPY.noModels}</p>}
        {models && models.length > 0 && items.length === 0 && <p className="px-5 pt-6 text-center text-[14px] text-muted">{empty}</p>}
        {items.map((m) => {
          const quota = currentQuota(rates[m.id]);
          const soon = m.sunsetAt && m.sunsetAt > now ? m.sunsetAt : null;
          const on = m.id === selected;
          return (
            <button key={m.id} type="button" onClick={() => void pick(m)} className="ripple flex min-h-[54px] w-full items-center gap-3 px-5 py-2 text-left">
              <span className="min-w-0 flex-1">
                <span className={`block truncate text-[16px] ${on ? "font-semibold" : "font-medium"}`}>{m.name}</span>
                <span className="block truncate text-[12.5px] text-muted">
                  {[showProvider ? providerName(m.providerId) : "", lowerFirst(modelMeta(m))].filter(Boolean).join(" · ")}
                  {quota && ` · sisa ${quota.remaining}/${quota.limit}`}
                  {soon && <span className="text-warn"> · berakhir {formatSunset(soon)}</span>}
                </span>
              </span>
              {on && <Check size={19} className="shrink-0 text-ac-model" />}
            </button>
          );
        })}
        {!q && (active === FAV || active === RECENT) && items.length > 0 && providerList.length > 0 && (
          <p className="px-5 pt-3 text-[12.5px] text-muted">Pilih {orList(providerList)} untuk melihat semua modelnya.</p>
        )}
      </div>

      <div className="mt-2 flex gap-2">
        {conversationId && !regenFor && (
          <button
            type="button"
            onClick={() => {
              close();
              setChatSettings(true);
            }}
            className="ripple flex-1 rounded-full bg-surface py-3 text-[14.5px] font-medium"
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
          className="ripple flex-1 rounded-full bg-surface py-3 text-[14.5px] font-medium"
        >
          Kelola provider
        </button>
      </div>
    </Sheet>
  );
}
