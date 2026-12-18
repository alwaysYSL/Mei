import { App } from "@capacitor/app";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { db } from "../../core/db/db";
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
import { exportAgo } from "../persona/microcopy";
import { isIgnoringBatteryOptimizations, openAppSettings, requestIgnoreBatteryOptimizations } from "../../core/platform/mei-system";
import { checkForUpdate, isNewer } from "../updates/updates";

// Pengaturan (mockup arah E, layar lanjutan; docs/BLUEPRINT.md 5).

export function SettingsScreen() {
  const navigate = useNavigate();
  const settings = useSettings();
  const providers = useProviders();
  const defaultModel = useModel(settings?.defaultModelRef);
  const [editAddress, setEditAddress] = useState(false);
  const [version, setVersion] = useState(`${__APP_VERSION__}`);
  const [checking, setChecking] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const showToast = useUi((s) => s.showToast);
  const memoryCount = useLiveQuery(() => db.memories.count(), []);
  const reminderCount = useLiveQuery(() => db.reminders.where("status").equals("pending").filter((r) => r.repeat !== "none" || r.at > Date.now()).count(), []);

  const checkNow = async () => {
    setChecking(true);
    try {
      const u = await checkForUpdate({ force: true });
      if (u) await setSetting("dismissedUpdate", null);
      showToast(u ? `${u.label} tersedia. Lihat banner di layar utama.` : "Mei sudah versi terbaru.");
    } catch {
      showToast("Tidak bisa mengecek update. Periksa koneksi.");
    } finally {
      setChecking(false);
    }
  };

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
          <Row label="Ingatan Mei" sub={memoryCount === undefined ? "…" : `${memoryCount} ingatan · ${settings.memoryAuto ? "simpan otomatis" : "hanya saat diminta"}`} chevron onClick={() => navigate("/settings/memory")} />
          {isNative && <Row label="Pengingat" sub={reminderCount ? `${reminderCount} akan datang` : "Belum ada pengingat"} chevron onClick={() => navigate("/settings/reminders")} />}
        </Group>

        <Group label="AI">
          <Row
            label="Provider"
            sub={providers?.length ? `${providers.filter((p) => p.enabled).length} aktif` : "Kenari atau provider lain"}
            value={providers?.length ? providers.map((p) => p.name).join(", ") : "Tambah"}
            chevron
            onClick={() => navigate(providers?.length ? "/settings/providers" : "/settings/providers/new")}
          />
          <Row label="Model default" sub="Untuk chat baru" value={defaultModel?.name ?? "Belum dipilih"} chevron onClick={() => navigate("/settings/models")} />
          <Row label="Alat" sub="Pencarian web, file, galeri, kalender, kontak" chevron onClick={() => navigate("/settings/tools")} />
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
          <Row label="Gambar di jawaban" sub="Foto dari Wikimedia Commons, hanya jika membantu">
            <Toggle label="Gambar di jawaban" checked={settings.inlineImages} onChange={set("inlineImages")} />
          </Row>
          {isNative && <BackgroundRow />}
          <Row label="Judul otomatis" sub="Dibuat model setelah jawaban pertama, memakai 1 request kuota">
            <Toggle label="Judul otomatis" checked={settings.autoTitle} onChange={set("autoTitle")} />
          </Row>
        </Group>

        <Group label="Data">
          <Row label="Data dan cadangan" sub={exportAgo(settings.lastExportAt)} onClick={() => navigate("/settings/data")} chevron />
        </Group>

        <Group label="Tentang">
          <Row label={`Versi ${version}`} sub={__CHANNEL__ === "dev" ? `Mei Dev · build ${__BUILD__}` : undefined} />
          <Row label="Cek update sekarang" sub={updateSub(settings, checking)} onClick={checking ? undefined : () => void checkNow()} chevron />
          <Row label="Cek update otomatis" sub="Sekali sehari saat aplikasi dibuka">
            <Toggle label="Cek update otomatis" checked={settings.checkUpdates} onChange={set("checkUpdates")} />
          </Row>
          <Row label="Privasi" onClick={() => setPrivacy(true)} chevron />
        </Group>

        {__CHANNEL__ === "dev" && <DevTools />}
      </main>

      <Dialog open={privacy} onClose={() => setPrivacy(false)} title="Privasi">
        <div className="mb-4 space-y-2 text-[14px] leading-[1.5] text-muted">
          <p>Semua chat, pengaturan, dan daftar model tersimpan di HP ini saja. API key disimpan di penyimpanan aman Android.</p>
          <p>Pesan hanya dikirim ke provider yang kamu tambahkan, saat kamu mengirimnya. Mei tidak punya server dan tidak mengirim analitik.</p>
          <p>Cek update menghubungi api.github.com tanpa data pribadi. Bisa dimatikan di atas.</p>
        </div>
        <div className="flex justify-end">
          <Button variant="primary" onClick={() => setPrivacy(false)}>Mengerti</Button>
        </div>
      </Dialog>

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


function updateSub(s: Settings, checking: boolean): string {
  if (checking) return "Mengecek…";
  if (s.availableUpdate && isNewer(s.availableUpdate)) return `${s.availableUpdate.label} tersedia`;
  if (!s.lastUpdateCheckAt) return "Belum pernah dicek";
  const d = new Date(s.lastUpdateCheckAt);
  return `Versi terbaru · dicek ${d.toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`;
}

/**
 * Status pengecualian optimasi baterai. Diperiksa ulang saat kembali dari pengaturan sistem.
 * Beberapa pabrikan (Realme, Oppo, Xiaomi) punya pembatasan tambahan di halaman info aplikasi.
 */
function BackgroundRow() {
  const [ignoring, setIgnoring] = useState<boolean | null>(null);
  useEffect(() => {
    const check = () => void isIgnoringBatteryOptimizations().then(setIgnoring);
    check();
    const h = App.addListener("appStateChange", ({ isActive }) => isActive && check());
    return () => void h.then((x) => x.remove());
  }, []);
  if (ignoring === null) return null;
  return ignoring ? (
    <Row label="Berjalan di latar belakang" sub="Diizinkan. Jika masih terputus, periksa pengaturan baterai aplikasi" onClick={() => void openAppSettings()} chevron />
  ) : (
    <Row
      label="Berjalan di latar belakang"
      sub="Dibatasi optimasi baterai. Ketuk untuk mengizinkan"
      onClick={() => void requestIgnoreBatteryOptimizations().catch(() => {})}
      chevron
    />
  );
}
