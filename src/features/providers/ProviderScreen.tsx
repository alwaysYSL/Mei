import { CircleAlert, CircleCheck, CircleDashed, CircleMinus, CircleX, Cpu, KeyRound, List, LoaderCircle, Play, Power, RefreshCw, SlidersHorizontal, Trash2, Zap } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router";
import { ScreenHeader } from "../../components/layout/ScreenHeader";
import { bareInputClass } from "../../components/ui/classes";
import { Button, IconButton, Segmented, Toggle } from "../../components/ui/controls";
import { FieldCard, Group, Row } from "../../components/ui/list";
import { Dialog } from "../../components/ui/overlay";
import { ApiError } from "../../core/api/client";
import { normalizeBaseUrl } from "../../core/api/url";
import { db } from "../../core/db/db";
import { createProvider, deleteProvider, updateProvider, useModels, useProvider } from "../../core/db/repositories/providers";
import { setSetting } from "../../core/db/repositories/settings";
import type { Provider, ProviderPreset } from "../../core/db/types";
import { maskKey, readApiKey, saveApiKey } from "../../core/platform/secrets";
import { useUi } from "../../stores/ui";
import { isFree } from "../models/mappers";
import { sortModels } from "../models/model-utils";
import { syncModels } from "../models/sync";
import { INITIAL_PROGRESS, testConnection, type StepState, type TestProgress } from "./connection-test";
import { nameFromUrl, PRESET_LIST, presetOf } from "./presets";

// Tambah atau ubah provider (docs/BLUEPRINT.md 4.D; mockup v1.9 nomor 9): kartu isian, Simpan di header.

export function ProviderScreen() {
  const { id } = useParams();
  const isNew = id === "new";
  const provider = useProvider(isNew ? undefined : id);
  if (!isNew && provider === undefined) return null;
  if (!isNew && provider === null) return <ScreenHeader title="Provider tidak ditemukan" />;
  return <ProviderForm key={id} provider={isNew ? null : (provider as Provider)} />;
}

function ProviderForm({ provider }: { provider: Provider | null }) {
  const navigate = useNavigate();
  const showToast = useUi((s) => s.showToast);
  const models = useModels() ?? [];
  const [preset, setPreset] = useState<ProviderPreset>(provider?.preset ?? PRESET_LIST[0].id);
  const [name, setName] = useState(provider?.name ?? PRESET_LIST[0].name);
  // Nama diisi otomatis dari alamat sampai pengguna mengetiknya sendiri.
  const [nameTouched, setNameTouched] = useState(!!provider);
  const [baseUrl, setBaseUrl] = useState(provider?.baseUrl ?? PRESET_LIST[0].baseUrl);
  const [lastCheck, setLastCheck] = useState<Provider["lastCheck"]>(null);
  const info = presetOf(preset);
  const [apiKey, setApiKey] = useState("");
  const [storedKey, setStoredKey] = useState<string | null>(null);
  const [keyProblem, setKeyProblem] = useState(false);
  const [progress, setProgress] = useState<TestProgress>(INITIAL_PROGRESS);
  const [busy, setBusy] = useState<"" | "test" | "save" | "sync">("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!provider) return;
    void readApiKey(provider.id).then((r) => {
      if (r.status === "ok") setStoredKey(r.value);
      else setKeyProblem(r.status === "unreadable");
    });
  }, [provider]);

  const switchPreset = (p: ProviderPreset) => {
    const next = presetOf(p);
    setPreset(p);
    setName(next.name);
    setNameTouched(!!next.name);
    setBaseUrl(next.baseUrl);
  };
  const changeUrl = (v: string) => {
    setBaseUrl(v);
    if (!nameTouched) setName(nameFromUrl(v));
  };

  const effectiveKey = apiKey.trim() || storedKey || "";

  /** Kembali ke layar sebelumnya tanpa menumpuk entri riwayat; ke daftar provider jika tidak ada riwayat. */
  const leave = () => {
    if (((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0) navigate(-1);
    else navigate("/settings/providers", { replace: true });
  };

  const runTest = async () => {
    const url = normalizeBaseUrl(baseUrl);
    if (!url.ok) return showToast(url.error);
    setBaseUrl(url.url);
    setBusy("test");
    try {
      const check = await testConnection({ baseUrl: url.url, apiKey: effectiveKey, preset, options: provider?.options ?? info.options, name: name.trim() || nameFromUrl(url.url) }, setProgress);
      setLastCheck(check);
      if (provider) await updateProvider(provider.id, { lastCheck: check });
    } catch (e) {
      showToast(`Uji gagal: ${String((e as Error)?.message ?? e)}`);
    } finally {
      setBusy("");
    }
  };

  const save = async () => {
    const url = normalizeBaseUrl(baseUrl);
    if (!url.ok) return showToast(url.error);
    const finalName = name.trim() || nameFromUrl(url.url);
    if (!finalName) return showToast("Nama provider wajib diisi.");
    if (!provider && !apiKey.trim()) return showToast("API key wajib diisi.");
    setBusy("save");
    try {
      let saved: Provider;
      if (provider) {
        await updateProvider(provider.id, { name: finalName, baseUrl: url.url });
        saved = { ...provider, name: finalName, baseUrl: url.url };
      } else {
        saved = await createProvider({ name: finalName, preset, baseUrl: url.url, options: info.options });
        if (lastCheck) await updateProvider(saved.id, { lastCheck });
      }
      if (apiKey.trim()) await saveApiKey(saved.id, apiKey.trim());
      try {
        const r = await syncModels(saved);
        showToast(`${r.total} model tersinkron`);
        // Model default pertama: model gratis pertama, agar chat langsung bisa dipakai.
        const def = await db.settings.get("defaultModelRef");
        if (!def?.value) {
          const list = sortModels(await db.models.where("providerId").equals(saved.id).toArray());
          const first = list.find(isFree) ?? list[0];
          if (first) await setSetting("defaultModelRef", first.id);
        }
      } catch (e) {
        showToast(`Tersimpan, tetapi model gagal diambil: ${e instanceof ApiError ? e.error.message || e.error.code : String(e)}`);
      }
      leave();
    } catch (e) {
      showToast(`Gagal menyimpan: ${String((e as Error)?.message ?? e)}`);
    } finally {
      setBusy("");
    }
  };

  const sync = async () => {
    if (!provider) return;
    setBusy("sync");
    try {
      const r = await syncModels(provider);
      showToast(`${r.total} model · ${r.added} baru${r.removed ? ` · ${r.removed} hilang` : ""}`);
    } catch (e) {
      showToast(`Gagal: ${e instanceof ApiError ? e.error.message || e.error.code : String(e)}`);
    } finally {
      setBusy("");
    }
  };

  const own = provider ? models.filter((m) => m.providerId === provider.id && m.available) : [];
  const count = own.length;
  const freeCount = own.filter(isFree).length;
  const syncedAt = own.reduce((t, m) => Math.max(t, m.syncedAt), 0);

  return (
    <div className="flex h-full flex-col">
      <ScreenHeader
        title={provider ? provider.name : "Tambah provider"}
        right={
          <button type="button" onClick={() => void save()} disabled={!!busy} className="ripple rounded-full px-3 py-2 text-[15px] font-semibold disabled:opacity-40">
            {busy === "save" ? "Menyimpan…" : "Simpan"}
          </button>
        }
      />
      <main className="pb-safe min-h-0 flex-1 overflow-y-auto pb-6">
        {!provider && (
          <div className="mx-4 mb-3">
            <Segmented<ProviderPreset>
              full
              label="Jenis provider"
              value={preset}
              onChange={switchPreset}
              options={PRESET_LIST.map((p) => ({ value: p.id, label: p.label }))}
            />
          </div>
        )}

        <FieldCard label="Nama">
          <input
            className={bareInputClass}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setNameTouched(true);
            }}
            maxLength={40}
            placeholder="Misalnya TokenKoding"
          />
        </FieldCard>
        <FieldCard label="Base URL" hint={provider ? undefined : "Alamat API yang kompatibel dengan OpenAI, biasanya diakhiri /v1."}>
          <input className={`${bareInputClass} font-mono text-[14.5px]`} value={baseUrl} onChange={(e) => changeUrl(e.target.value)} inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} placeholder="https://…/v1" />
        </FieldCard>
        <FieldCard
          label="API key"
          hint={keyProblem ? "API key tersimpan tidak bisa dibaca. Masukkan ulang." : storedKey ? undefined : `${info.keyHint} Disimpan di penyimpanan aman Android.`}
        >
          <input
            className={`${bareInputClass} font-mono text-[14.5px]`}
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder={storedKey ? `${maskKey(storedKey)} · isi untuk mengganti` : "sk-…"}
          />
        </FieldCard>

        <Group label="Uji koneksi" hint="Memakai 1 request kecil ke model gratis jika ada.">
          <Step icon={<List size={20} />} label="Daftar model" s={progress.models} />
          <Step icon={<KeyRound size={20} />} label="API key diterima" s={progress.auth} />
          <Step icon={<Zap size={20} />} label="Streaming berjalan" s={progress.stream} />
          <Row icon={<Play size={20} />} label={busy === "test" ? "Menguji…" : "Uji sekarang"} onClick={busy ? undefined : () => void runTest()} />
        </Group>

        {provider && (
          <>
            <Group label="Model">
              <Row
                icon={<Cpu size={20} />}
                label={`${count} model`}
                sub={[`${freeCount} gratis`, syncedAt ? `disinkronkan ${ago(syncedAt)}` : ""].filter(Boolean).join(" · ")}
              >
                <IconButton label="Sinkronkan model" onClick={() => void sync()} disabled={!!busy} className="-mr-2 text-muted">
                  <RefreshCw size={19} className={busy === "sync" ? "animate-spin" : ""} />
                </IconButton>
              </Row>
              <Row icon={<SlidersHorizontal size={20} />} label="Kelola model" onClick={() => navigate(`/settings/models?provider=${provider.id}`)} />
              <Row icon={<Power size={20} />} label="Aktif">
                <Toggle label="Aktif" checked={provider.enabled} onChange={(v) => void updateProvider(provider.id, { enabled: v })} />
              </Row>
            </Group>
            <Group hint={provider.enabled ? undefined : "Model dari provider nonaktif tidak muncul di pemilih model."}>
              <Row icon={<Trash2 size={20} />} danger label="Hapus provider" onClick={() => setConfirmDelete(true)} />
            </Group>
          </>
        )}
      </main>

      <Dialog open={confirmDelete} onClose={() => setConfirmDelete(false)} title="Hapus provider?">
        <p className="mb-5 text-[14.5px] leading-[1.5] text-muted">
          {provider?.name} dan {count} modelnya dihapus dari HP ini, termasuk API key-nya. Chat lama tetap ada.
        </p>
        <div className="flex justify-end gap-2">
          <Button onClick={() => setConfirmDelete(false)}>Batal</Button>
          <Button
            variant="danger"
            onClick={() => {
              if (!provider) return;
              void deleteProvider(provider.id).then(leave);
            }}
          >
            Hapus
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

function ago(ms: number): string {
  const m = Math.round((Date.now() - ms) / 60_000);
  if (m < 1) return "baru saja";
  if (m < 60) return `${m} menit lalu`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} jam lalu`;
  return `${Math.round(h / 24)} hari lalu`;
}

const ICON: Record<StepState, ReactNode> = {
  idle: <CircleDashed size={18} className="text-muted" />,
  running: <LoaderCircle size={18} className="animate-spin text-muted" />,
  ok: <CircleCheck size={18} className="text-ok" />,
  warn: <CircleAlert size={18} className="text-warn" />,
  error: <CircleX size={18} className="text-danger" />,
  skipped: <CircleMinus size={18} className="text-muted" />,
};

function Step({ icon, label, s }: { icon: ReactNode; label: string; s: { state: StepState; detail?: string } }) {
  return (
    <Row icon={icon} label={label} sub={s.detail}>
      {ICON[s.state]}
    </Row>
  );
}
