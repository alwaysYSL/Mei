import { App } from "@capacitor/app";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { ScreenHeader } from "../../components/layout/ScreenHeader";
import { inputClass } from "../../components/ui/classes";
import { Button, Segmented, Toggle } from "../../components/ui/controls";
import { Group, Row } from "../../components/ui/list";
import { Dialog } from "../../components/ui/overlay";
import { removeSampleConversations, seedSampleConversations } from "../../core/db/repositories/conversations";
import { useModel, useProviders } from "../../core/db/repositories/providers";
import { setSetting, useSettings, type Settings, type TextScale, type ThemeSetting } from "../../core/db/repositories/settings";
import type { Persona } from "../../core/db/types";
import { isNative } from "../../core/platform";
import { deleteApiKey, readApiKey, saveApiKey } from "../../core/platform/secrets";
import { useUi } from "../../stores/ui";
import { COPY } from "../persona/microcopy";

// Pengaturan (mockup arah E, layar lanjutan; docs/BLUEPRINT.md 5).
// Baris bertanda "Segera" diisi di phase berikutnya.

export function SettingsScreen() {
  const navigate = useNavigate();
  const settings = useSettings();
  const providers = useProviders();
  const defaultModel = useModel(settings?.defaultModelRef);
  const [editAddress, setEditAddress] = useState(false);
  const [version, setVersion] = useState(`${__APP_VERSION__}`);

  useEffect(() => {
    if (!isNative) return;
    App.getInfo()
      .then((i) => setVersion(`${i.version} (${i.build})`))
      .catch(() => {});
  }, []);

  if (!settings) return null;
  const set = <K extends keyof Settings>(k: K) => (v: Settings[K]) => void setSetting(k, v);

  return (
    <div className="flex h-full flex-col">
      <ScreenHeader title="Pengaturan" />

      <main className="pb-safe min-h-0 flex-1 overflow-y-auto pb-6">
        <Group label="Mei dan kamu">
          <Row label="Sapaan" sub="Cara Mei memanggilmu" onClick={() => setEditAddress(true)} value={settings.address || "—"} chevron />
          <Row label="Persona" sub="Default untuk chat baru">
            <Segmented<Persona>
              label="Persona"
              value={settings.defaultPersona}
              onChange={set("defaultPersona")}
              options={[{ value: "mei", label: "Mei" }, { value: "neutral", label: "Netral" }]}
            />
          </Row>
        </Group>

        <Group label="AI">
          <Row
            label="Provider"
            sub={providers?.length ? `${providers.filter((p) => p.enabled).length} aktif` : "Kenari dan gateway lain"}
            value={providers?.length ? providers.map((p) => p.name).join(", ") : "Tambah"}
            chevron
            onClick={() => navigate(providers?.length ? "/settings/providers" : "/settings/providers/new")}
          />
          <Row label="Model default" sub="Untuk chat baru" value={defaultModel?.name ?? "Belum dipilih"} chevron onClick={() => navigate("/settings/models")} />
        </Group>

        <Group label="Tampilan">
          <Row label="Tema">
            <Segmented<ThemeSetting>
              label="Tema"
              value={settings.theme}
              onChange={set("theme")}
              options={[{ value: "light", label: "Terang" }, { value: "dark", label: "Gelap" }, { value: "system", label: "Sistem" }]}
            />
          </Row>
          <Row label="Ukuran teks">
            <Segmented<TextScale>
              label="Ukuran teks"
              value={settings.textScale}
              onChange={set("textScale")}
              options={[{ value: 0.9, label: "Kecil" }, { value: 1, label: "Normal" }, { value: 1.15, label: "Besar" }]}
            />
          </Row>
        </Group>

        <Group label="Chat">
          <Row label="Layar tetap menyala" sub="Selama Mei menjawab">
            <Toggle label="Layar tetap menyala" checked={settings.keepAwake} onChange={set("keepAwake")} />
          </Row>
          <Row label="Judul otomatis" sub="Memakai 1 request kuota">
            <Toggle label="Judul otomatis" checked={settings.autoTitle} onChange={set("autoTitle")} />
          </Row>
        </Group>

        <Group label="Data">
          <Row label="Export dan import" value={COPY.comingSoon} />
          <Row label={<span className="text-danger">Hapus semua data</span>} value={COPY.comingSoon} />
        </Group>

        <Group label="Tentang">
          <Row label={`Versi ${version}`} sub={__CHANNEL__ === "dev" ? `Mei Dev · build ${__BUILD__}` : undefined} />
        </Group>

        {__CHANNEL__ === "dev" && <DevTools />}
      </main>

      <Dialog open={editAddress} onClose={() => setEditAddress(false)} title="Sapaan">
        {editAddress && <AddressForm initial={settings.address} onClose={() => setEditAddress(false)} />}
      </Dialog>
    </div>
  );
}

function AddressForm({ initial, onClose }: { initial: string; onClose: () => void }) {
  const [value, setValue] = useState(initial);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void setSetting("address", value.trim().slice(0, 30));
        onClose();
      }}
    >
      <p className="mb-3 text-[13.5px] text-muted">Contoh: Bos, nama panggilanmu, atau kosongkan.</p>
      <input
        autoFocus
        value={value}
        onChange={(e) => setValue(e.target.value)}
        maxLength={30}
        className={`${inputClass} mb-4`}
      />
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>Batal</Button>
        <Button variant="primary" type="submit">Simpan</Button>
      </div>
    </form>
  );
}

/** Hanya di Mei Dev: data contoh dan uji secure storage. */
function DevTools() {
  const showToast = useUi((s) => s.showToast);
  const navigate = useNavigate();
  const run = async (fn: () => Promise<string>) => {
    try {
      showToast(await fn());
    } catch (e) {
      showToast(`Gagal: ${String((e as Error)?.message ?? e)}`);
    }
  };
  return (
    <Group label="Alat pengembang">
      <Row label="Pratinjau ikon Mei" sub="Semua fase animasi dan intro" onClick={() => navigate("/settings/mei-mark")} chevron />
      <Row label="Isi chat contoh" sub="9 percakapan untuk menguji sidebar" onClick={() => run(async () => (await seedSampleConversations(), "Chat contoh ditambahkan"))} chevron />
      <Row label="Hapus chat contoh" onClick={() => run(async () => (await removeSampleConversations(), "Chat contoh dihapus"))} chevron />
      <Row
        label="Uji secure storage"
        sub="Simpan, baca, lalu hapus nilai uji"
        onClick={() =>
          run(async () => {
            await saveApiKey("devtest", "mei-dev-test-value");
            const r = await readApiKey("devtest");
            await deleteApiKey("devtest");
            return r.status === "ok" && r.value === "mei-dev-test-value" ? "Secure storage berjalan" : `Secure storage: ${r.status}`;
          })
        }
        chevron
      />
    </Group>
  );
}

