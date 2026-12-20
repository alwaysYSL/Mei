import { Check, FileText, Globe, KeyRound, Loader, Search, TriangleAlert, UserPlus } from "lucide-react";
import { useEffect, useState } from "react";
import { ScreenHeader } from "../../components/layout/ScreenHeader";
import { inputClass } from "../../components/ui/classes";
import { Button, Toggle } from "../../components/ui/controls";
import { ChoiceTiles, Group, Progress, Row, Section } from "../../components/ui/list";
import { Dialog } from "../../components/ui/overlay";
import { setSetting, useSettings, type SearchProvider, type Settings } from "../../core/db/repositories/settings";
import { openExternal } from "../../core/platform/native";
import { deleteSecret, maskKey, readSecret, saveSecret } from "../../core/platform/secrets";
import { useUi } from "../../stores/ui";
import { SEARCH_PROVIDERS, searchKeyName, tavilyUsage, testSearchKey } from "../tools/search";

// Pengaturan → Alat → Internet (docs/BLUEPRINT.md 15.D, 15.E; mockup v1.9 nomor 11). Dulu "Pencarian web";
// sekarang sama dengan nama tombol di composer.

type KeyState = { masked: string | null; tested: "ok" | "fail" | null };

export function WebSearchScreen() {
  const settings = useSettings();
  const showToast = useUi((s) => s.showToast);
  const [keys, setKeys] = useState<Partial<Record<SearchProvider, KeyState>>>({});
  const [editing, setEditing] = useState<SearchProvider | null>(null);
  const [usage, setUsage] = useState<{ used: number; limit: number } | null>(null);
  const provider = settings?.searchProvider ?? "tavily";

  const loadKey = async (p: SearchProvider) => {
    const r = await readSecret(searchKeyName(p));
    setKeys((k) => ({ ...k, [p]: { masked: r.status === "ok" ? maskKey(r.value) : null, tested: k[p]?.tested ?? null } }));
  };
  useEffect(() => {
    // Kunci dibaca dari secure storage (sistem luar), lalu disimpan di state.
    let alive = true;
    void Promise.all((["tavily", "exa"] as const).map(async (p) => [p, await readSecret(searchKeyName(p))] as const)).then((list) => {
      if (!alive) return;
      setKeys(Object.fromEntries(list.map(([p, r]) => [p, { masked: r.status === "ok" ? maskKey(r.value) : null, tested: null }])));
    });
    return () => {
      alive = false;
    };
  }, []);
  const hasTavily = !!keys.tavily?.masked;
  useEffect(() => {
    if (provider === "tavily" && hasTavily) void tavilyUsage().then(setUsage);
  }, [provider, hasTavily]);

  if (!settings) return null;
  const set = <K extends keyof Settings>(k: K) => (v: Settings[K]) => void setSetting(k, v);
  const info = SEARCH_PROVIDERS[provider];
  const key = keys[provider];

  return (
    <div className="flex h-full flex-col">
      <ScreenHeader title="Internet" />
      <main className="pb-safe min-h-0 flex-1 overflow-y-auto pb-6">
        <Section label="Penyedia pencarian">
          <ChoiceTiles<SearchProvider>
            label="Penyedia pencarian"
            value={provider}
            onChange={set("searchProvider")}
            options={[
              { value: "tavily", label: "Tavily", icon: <Search size={20} /> },
              { value: "exa", label: "Exa", icon: <Globe size={20} /> },
            ]}
          />
        </Section>

        <Group hint={key?.masked ? undefined : "Kunci disimpan di penyimpanan aman Android dan tidak ikut file cadangan."}>
          <Row icon={<KeyRound size={20} />} label="Kunci API" onClick={() => setEditing(provider)}>
            {key?.tested === "ok" && <Check size={16} className="shrink-0 text-ok" aria-label="Teruji" />}
            {key?.tested === "fail" && <TriangleAlert size={16} className="shrink-0 text-warn" aria-label="Uji gagal" />}
            <span className={`shrink-0 text-muted ${key?.masked ? "font-mono text-[13px]" : "text-[14px]"}`}>{key?.masked ?? "Belum diisi"}</span>
          </Row>
          {!key?.masked && <Row icon={<UserPlus size={20} />} label={`Daftar di ${info.name}`} sub="Paket gratis, tanpa kartu kredit" onClick={() => void openExternal(info.signup)} />}
        </Group>

        {provider === "tavily" && usage && (
          <section className="mx-4 mb-3 rounded-[20px] bg-surface px-[18px] pt-3.5 pb-3">
            <div className="flex items-baseline justify-between text-[15.5px] font-medium">
              <span>Sisa kredit</span>
              <span>
                {Math.max(0, usage.limit - usage.used).toLocaleString("id-ID")} / {usage.limit.toLocaleString("id-ID")}
              </span>
            </div>
            <Progress value={usage.limit ? (usage.limit - usage.used) / usage.limit : 0} className="mt-2.5 mb-2" />
            <div className="text-[12.5px] text-muted">1 kredit per pencarian</div>
          </section>
        )}

        <Group label="Perilaku" hint="Alat hanya dipakai di model yang mendukungnya.">
          <Row icon={<Loader size={20} />} label="Cari otomatis" sub="Walau ikon Internet mati">
            <Toggle label="Cari otomatis" checked={settings.autoSearch} onChange={set("autoSearch")} />
          </Row>
          <Row icon={<FileText size={20} />} label="Buka halaman" sub="Baca isi dari hasil pencarian">
            <Toggle label="Buka halaman" checked={settings.fetchPages} onChange={set("fetchPages")} />
          </Row>
        </Group>
      </main>

      <Dialog open={editing !== null} onClose={() => setEditing(null)} title={`Kunci API ${editing ? SEARCH_PROVIDERS[editing].name : ""}`}>
        {editing && (
          <KeyForm
            provider={editing}
            hasKey={!!keys[editing]?.masked}
            onClose={() => setEditing(null)}
            onSaved={async (tested) => {
              await loadKey(editing);
              setKeys((k) => ({ ...k, [editing]: { masked: k[editing]?.masked ?? null, tested } }));
              if (editing === "tavily" && tested === "ok") void tavilyUsage().then(setUsage);
              showToast(tested === "ok" ? "Kunci tersimpan dan berhasil diuji" : tested === "fail" ? "Kunci tersimpan, tetapi uji gagal" : "Kunci dihapus");
            }}
          />
        )}
      </Dialog>
    </div>
  );
}

function KeyForm({
  provider,
  hasKey,
  onClose,
  onSaved,
}: {
  provider: SearchProvider;
  hasKey: boolean;
  onClose: () => void;
  onSaved: (tested: "ok" | "fail" | null) => Promise<void>;
}) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (!value.trim()) return;
    setBusy(true);
    setError(null);
    await saveSecret(searchKeyName(provider), value.trim());
    const err = await testSearchKey(provider);
    setBusy(false);
    if (err) setError(err);
    await onSaved(err ? "fail" : "ok");
    if (!err) onClose();
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <p className="mb-3 text-[13.5px] text-muted">Satu pencarian kecil dijalankan untuk menguji kunci (1 kredit).</p>
      <input
        autoFocus
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={SEARCH_PROVIDERS[provider].keyHint}
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        className={`${inputClass} mb-2 font-mono`}
      />
      {error && <p className="mb-2 text-[13px] text-warn">{error}</p>}
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        {hasKey && (
          <Button
            variant="danger"
            onClick={() => {
              void deleteSecret(searchKeyName(provider)).then(() => onSaved(null));
              onClose();
            }}
          >
            Hapus
          </Button>
        )}
        <Button onClick={onClose}>Batal</Button>
        <Button variant="primary" type="submit" disabled={busy || !value.trim()}>
          {busy ? "Menguji…" : "Simpan"}
        </Button>
      </div>
    </form>
  );
}
