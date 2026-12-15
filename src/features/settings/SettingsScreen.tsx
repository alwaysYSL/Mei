import { App } from "@capacitor/app";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { Button, IconButton, Segmented, Toggle } from "../../components/ui/controls";
import { Dialog } from "../../components/ui/overlay";
import { removeSampleConversations, seedSampleConversations } from "../../core/db/repositories/conversations";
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
      <header className="pt-safe shrink-0">
        <div className="flex h-14 items-center gap-1.5 px-2 text-lg font-bold">
          <IconButton label="Kembali" onClick={() => navigate(-1)}>
            <ArrowLeft size={22} />
          </IconButton>
          Pengaturan
        </div>
      </header>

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
          <Row label="Provider" sub="Kenari dan gateway lain" value={COPY.comingSoon} />
          <Row label="Model default" value={COPY.comingSoon} />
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
        className="mb-4 w-full rounded-sm border border-line bg-surface px-3 py-2.5 text-[15px] outline-none focus:border-fg"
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
  const run = async (fn: () => Promise<string>) => {
    try {
      showToast(await fn());
    } catch (e) {
      showToast(`Gagal: ${String((e as Error)?.message ?? e)}`);
    }
  };
  return (
    <Group label="Alat pengembang">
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

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="mx-4 mb-2.5">
      <h2 className="mx-1 mb-1.5 text-[12px] font-semibold tracking-[0.02em] text-muted uppercase">{label}</h2>
      <div className="divide-y divide-line overflow-hidden rounded-md border border-line bg-surface">{children}</div>
    </section>
  );
}

function Row({
  label,
  sub,
  value,
  chevron = false,
  onClick,
  children,
}: {
  label: ReactNode;
  sub?: string;
  value?: string;
  chevron?: boolean;
  onClick?: () => void;
  children?: ReactNode;
}) {
  const content = (
    <>
      <div className="min-w-0 flex-1">
        <div className="text-[14.5px]">{label}</div>
        {sub && <div className="text-[12px] text-muted">{sub}</div>}
      </div>
      {value && <span className="text-[13.5px] text-muted">{value}</span>}
      {children}
      {chevron && <ChevronRight size={16} className="text-muted" />}
    </>
  );
  const cls = "flex w-full items-center gap-3 px-3.5 py-2.5 text-left";
  return onClick ? (
    <button type="button" onClick={onClick} className={`${cls} active:bg-surface-2`}>
      {content}
    </button>
  ) : (
    <div className={cls}>{content}</div>
  );
}
