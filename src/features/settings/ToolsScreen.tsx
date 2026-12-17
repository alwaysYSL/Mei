import { Check, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { ScreenHeader } from "../../components/layout/ScreenHeader";
import { inputClass } from "../../components/ui/classes";
import { Button, Segmented, Toggle } from "../../components/ui/controls";
import { Group, Row } from "../../components/ui/list";
import { Dialog } from "../../components/ui/overlay";
import { setSetting, useSettings, type SearchProvider, type Settings } from "../../core/db/repositories/settings";
import { openExternal } from "../../core/platform/native";
import { deleteSecret, maskKey, readSecret, saveSecret } from "../../core/platform/secrets";
import { useUi } from "../../stores/ui";
import { SEARCH_PROVIDERS, searchKeyName, tavilyUsage, testSearchKey } from "../tools/search";

// Pengaturan → Alat dan internet (docs/BLUEPRINT.md 15.D, 15.E; mockup v1.2 nomor 4).

type KeyState = { masked: string | null; tested: "ok" | "fail" | null };

export function ToolsScreen() {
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
      <ScreenHeader title="Alat dan internet" />
      <main className="pb-safe min-h-0 flex-1 overflow-y-auto pb-6">
        <Group label="Pencarian web" hint="Kunci disimpan di penyimpanan aman Android dan tidak ikut file cadangan.">
          <Row label="Penyedia">
            <Segmented<SearchProvider>
              label="Penyedia pencarian"
              value={provider}
              onChange={set("searchProvider")}
              options={[
                { value: "tavily", label: "Tavily" },
                { value: "exa", label: "Exa" },
              ]}
            />
          </Row>
          <Row
            label={`Kunci API ${info.name}`}
            sub={key?.masked ? <span className="font-mono">{key.masked}</span> : "Belum dimasukkan"}
            onClick={() => setEditing(provider)}
            chevron
          >
            {key?.tested === "ok" && (
              <span className="flex items-center gap-1 text-[12.5px] text-ok">
                <Check size={14} /> Teruji
              </span>
            )}
            {key?.tested === "fail" && (
              <span className="flex items-center gap-1 text-[12.5px] text-warn">
                <TriangleAlert size={14} /> Gagal
              </span>
            )}
          </Row>
          {provider === "tavily" && usage && (
            <Row label="Sisa kredit bulan ini" sub="1 kredit per pencarian" value={`${Math.max(0, usage.limit - usage.used).toLocaleString("id-ID")} / ${usage.limit.toLocaleString("id-ID")}`} />
          )}
          {!key?.masked && <Row label={`Daftar di ${info.name}`} sub="Paket gratis, tanpa kartu kredit" onClick={() => void openExternal(info.signup)} chevron />}
        </Group>

        <Group label="Alat" hint="Ikon Internet di composer meminta Mei mencari untuk pesan itu. Alat hanya dipakai di model yang mendukungnya.">
          <Row label="Pencarian otomatis" sub="Mei boleh mencari sendiri walau ikon Internet mati">
            <Toggle label="Pencarian otomatis" checked={settings.autoSearch} onChange={set("autoSearch")} />
          </Row>
          <Row label="Buka halaman" sub="Membaca isi halaman dari hasil pencarian atau link">
            <Toggle label="Buka halaman" checked={settings.fetchPages} onChange={set("fetchPages")} />
          </Row>
          <Row label="Batas langkah per jawaban">
            <Segmented<number>
              label="Batas langkah"
              value={settings.maxToolSteps}
              onChange={set("maxToolSteps")}
              options={[
                { value: 4, label: "4" },
                { value: 8, label: "8" },
                { value: 12, label: "12" },
              ]}
            />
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
