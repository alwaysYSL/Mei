import { App } from "@capacitor/app";
import { SCALES, updateSub, useAppVersion, useUpdateCheck } from "./settings-shared";
import { AccentPalette } from "./AccentScreens";
import { BatteryCharging, Code, Download, FileText, Heading, Image, ListOrdered, Moon, MonitorSmartphone, PenLine, RefreshCw, ShieldCheck, Sparkles, Sun, User, Zap } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ScreenHeader } from "../../components/layout/ScreenHeader";
import { inputClass } from "../../components/ui/classes";
import { Button, Segmented, Toggle } from "../../components/ui/controls";
import { ChoiceTiles, Group, Row, Section } from "../../components/ui/list";
import { MeiMark } from "../../components/ui/MeiMark";
import { Dialog, Sheet } from "../../components/ui/overlay";
import { setSetting, useSettings, type Settings, type TextScale, type ThemeSetting } from "../../core/db/repositories/settings";
import type { Persona } from "../../core/db/types";
import { isNative } from "../../core/platform";
import { haptic, openExternal } from "../../core/platform/native";
import { isIgnoringBatteryOptimizations, openAppSettings, requestIgnoreBatteryOptimizations } from "../../core/platform/mei-system";
import { updater, updaterAvailable } from "../../core/platform/updater";
import { refreshUpdater, useUpdater } from "../updates/in-app";

// Halaman pengaturan yang dipisah dari Pengaturan utama (v1.9, mockup "Pengaturan baru" nomor 3, 4, 5,
// 20): Tampilan, Chat, Kamu dan Mei, Tentang Mei.

const set =
  <K extends keyof Settings>(k: K) =>
  (v: Settings[K]) =>
    void setSetting(k, v);

/** Slider tiga titik untuk ukuran teks. Seret atau ketuk; panah kiri/kanan juga bisa. */
function ScaleSlider({ value, onChange }: { value: TextScale; onChange: (v: TextScale) => void }) {
  const track = useRef<HTMLDivElement>(null);
  const idx = Math.max(0, SCALES.findIndex((s) => s.value === value));
  const pick = (clientX: number) => {
    const r = track.current?.getBoundingClientRect();
    if (!r) return;
    const i = Math.round(Math.min(1, Math.max(0, (clientX - r.left) / r.width)) * (SCALES.length - 1));
    if (SCALES[i].value !== value) {
      haptic.tap();
      onChange(SCALES[i].value);
    }
  };
  const pct = (idx / (SCALES.length - 1)) * 100;
  return (
    <div>
      <div
        ref={track}
        role="slider"
        tabIndex={0}
        aria-label="Ukuran teks"
        aria-valuemin={0}
        aria-valuemax={SCALES.length - 1}
        aria-valuenow={idx}
        aria-valuetext={SCALES[idx].label}
        onPointerDown={(e) => {
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
          pick(e.clientX);
        }}
        onPointerMove={(e) => e.buttons && pick(e.clientX)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft" && idx > 0) onChange(SCALES[idx - 1].value);
          if (e.key === "ArrowRight" && idx < SCALES.length - 1) onChange(SCALES[idx + 1].value);
        }}
        className="relative h-9 touch-none select-none"
      >
        <div className="absolute inset-x-0 top-1/2 h-3 -translate-y-1/2 overflow-hidden rounded-md bg-surface-2">
          <i className="block h-full origin-left bg-ac-ctrl transition-transform duration-200" style={{ transform: `scaleX(${pct / 100})` }} />
        </div>
        {/* Penanda digeser dengan transform: persen translateX mengacu ke lebar pembungkus = lebar slider. */}
        <span className="pointer-events-none absolute inset-0 transition-transform duration-200" style={{ transform: `translateX(${pct}%)` }}>
          <span className="absolute top-1/2 left-0 h-7 w-[5px] -translate-x-1/2 -translate-y-1/2 rounded-[3px] bg-ac-ctrl" />
        </span>
      </div>
      <div className="mt-1 flex justify-between text-[12px] text-muted">
        {SCALES.map((s) => (
          <span key={s.label}>{s.label}</span>
        ))}
      </div>
    </div>
  );
}

export function AppearanceScreen() {
  const settings = useSettings();
  if (!settings) return null;
  return (
    <div className="flex h-full flex-col">
      <ScreenHeader title="Tampilan" />
      <main className="pb-safe min-h-0 flex-1 overflow-y-auto pb-6">
        <Section className="mt-1.5">
          <ChoiceTiles<ThemeSetting>
            label="Tema"
            value={settings.theme}
            onChange={set("theme")}
            options={[
              { value: "system", label: "Sistem", icon: <MonitorSmartphone size={22} /> },
              { value: "dark", label: "Gelap", icon: <Moon size={22} /> },
              { value: "light", label: "Terang", icon: <Sun size={22} /> },
            ]}
          />
        </Section>
        <AccentPalette />
        <Section label="Ukuran teks">
          <div className="rounded-[20px] bg-surface p-[18px]">
            <ScaleSlider value={settings.textScale} onChange={set("textScale")} />
            <div className="mt-5 ml-auto w-fit max-w-[80%] rounded-[20px_20px_6px_20px] bg-user px-3.5 py-2 text-[15px]">Besok ada acara apa?</div>
            <p className="mt-3 text-[15px] leading-[1.55]">Jam 10 rapat tim di kantor, lalu jam 4 sore jemput adik, {settings.address || "Bos"}.</p>
            <div className="mt-4 text-center text-[12px] font-semibold tracking-[0.08em] text-muted/70">PRATINJAU</div>
          </div>
        </Section>
      </main>
    </div>
  );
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
  return (
    <Group label="Latar belakang" hint={ignoring ? "Jika jawaban masih terputus saat layar mati, buka pengaturan baterai Mei." : "Android bisa menghentikan Mei saat layar mati. Ketuk untuk mengizinkan."}>
      <Row
        icon={<BatteryCharging size={20} />}
        label="Optimasi baterai"
        sub={ignoring ? "Diizinkan berjalan di latar" : "Dibatasi"}
        value={ignoring ? undefined : "Izinkan"}
        onClick={() => void (ignoring ? openAppSettings() : requestIgnoreBatteryOptimizations().catch(() => {}))}
      />
    </Group>
  );
}

export function ChatPrefsScreen() {
  const settings = useSettings();
  if (!settings) return null;
  return (
    <div className="flex h-full flex-col">
      <ScreenHeader title="Chat" />
      <main className="pb-safe min-h-0 flex-1 overflow-y-auto pb-6">
        <Group className="mt-1.5">
          <Row icon={<Zap size={20} />} label="Layar tetap menyala" sub="Selama Mei menjawab">
            <Toggle label="Layar tetap menyala" checked={settings.keepAwake} onChange={set("keepAwake")} />
          </Row>
          <Row icon={<Image size={20} />} label="Gambar di jawaban" sub="Dari Wikimedia Commons">
            <Toggle label="Gambar di jawaban" checked={settings.inlineImages} onChange={set("inlineImages")} />
          </Row>
          <Row icon={<Heading size={20} />} label="Judul otomatis" sub="Pakai 1 permintaan ke model">
            <Toggle label="Judul otomatis" checked={settings.autoTitle} onChange={set("autoTitle")} />
          </Row>
        </Group>
        {isNative && <BackgroundRow />}
        <Section label="Alat" hint="Satu putaran = satu giliran Mei, berapa pun alat yang dipakai. Maksimal 30 langkah per jawaban.">
          <div className="rounded-[20px] bg-surface px-[18px] py-4">
            <div className="flex items-center gap-4">
              <ListOrdered size={20} className="shrink-0 text-muted" />
              <div className="text-[15.5px] font-medium">Batas putaran per jawaban</div>
            </div>
            <div className="mt-3.5">
              <Segmented<number>
                full
                label="Batas putaran"
                value={settings.maxToolSteps}
                onChange={set("maxToolSteps")}
                options={[
                  { value: 4, label: "4" },
                  { value: 8, label: "8" },
                  { value: 12, label: "12" },
                ]}
              />
            </div>
          </div>
        </Section>
      </main>
    </div>
  );
}

function TextDialog({ open, onClose, title, hint, initial, max, onSave }: { open: boolean; onClose: () => void; title: string; hint: string; initial: string; max: number; onSave: (v: string) => void }) {
  return (
    <Dialog open={open} onClose={onClose} title={title}>
      {open && <TextForm hint={hint} initial={initial} max={max} onClose={onClose} onSave={onSave} />}
    </Dialog>
  );
}

function TextForm({ hint, initial, max, onClose, onSave }: { hint: string; initial: string; max: number; onClose: () => void; onSave: (v: string) => void }) {
  const [value, setValue] = useState(initial);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave(value.trim().slice(0, max));
        onClose();
      }}
    >
      <p className="mb-4 text-[14px] leading-[1.5] text-muted">{hint}</p>
      <input autoFocus value={value} onChange={(e) => setValue(e.target.value)} maxLength={max} className={`${inputClass} mb-5`} />
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>Batal</Button>
        <Button variant="primary" type="submit">
          Simpan
        </Button>
      </div>
    </form>
  );
}

/** Instruksi global: disimpan sendiri 0,6 detik setelah berhenti mengetik dan saat keluar dari kolom. */
function InstructionsField({ initial }: { initial: string }) {
  const [value, setValue] = useState(initial);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const save = (v: string) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    void setSetting("globalInstructions", v.slice(0, 2000));
  };
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return (
    <textarea
      value={value}
      onChange={(e) => {
        const v = e.target.value;
        setValue(v);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => save(v), 600);
      }}
      onBlur={() => save(value)}
      maxLength={2000}
      placeholder="Contoh: jawab singkat, pakai bahasa santai, selalu sertakan sumber."
      className="min-h-28 w-full resize-none rounded-[20px] bg-surface px-[18px] py-3.5 text-[15px] leading-[1.5] text-fg outline-none placeholder:text-muted"
    />
  );
}

export function PersonalScreen() {
  const settings = useSettings();
  const [editing, setEditing] = useState<"address" | "name" | null>(null);
  if (!settings) return null;
  return (
    <div className="flex h-full flex-col">
      <ScreenHeader title="Kamu dan Mei" />
      <main className="pb-safe min-h-0 flex-1 overflow-y-auto pb-6">
        <Group className="mt-1.5">
          <Row icon={<User size={20} />} label="Sapaan" sub="Cara Mei memanggilmu" value={settings.address || "—"} onClick={() => setEditing("address")} />
          <Row icon={<PenLine size={20} />} label="Namamu" value={settings.userName || "—"} onClick={() => setEditing("name")} />
        </Group>
        <Section label="Persona untuk chat baru" hint="Mei: hangat, memanggilmu dengan sapaan. Netral: lugas, tanpa persona.">
          <ChoiceTiles<Persona>
            tall
            label="Persona"
            value={settings.defaultPersona}
            onChange={set("defaultPersona")}
            options={[
              { value: "mei", label: "Mei", icon: <MeiMark size={26} state="static" /> },
              { value: "neutral", label: "Netral", icon: <Sparkles size={22} /> },
            ]}
          />
        </Section>
        <Section label="Instruksi untuk semua chat" hint="Tiap chat bisa punya instruksi sendiri di Pengaturan chat ini.">
          <InstructionsField initial={settings.globalInstructions} />
        </Section>
      </main>
      <TextDialog
        open={editing === "address"}
        onClose={() => setEditing(null)}
        title="Sapaan"
        hint="Contoh: Bos, nama panggilanmu, atau kosongkan."
        initial={settings.address}
        max={30}
        onSave={set("address")}
      />
      <TextDialog open={editing === "name"} onClose={() => setEditing(null)} title="Namamu" hint="Dipakai Mei saat perlu menyebut namamu." initial={settings.userName} max={40} onSave={set("userName")} />
    </div>
  );
}

export function PrivacySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Privasi">
      <div className="space-y-2.5 pb-2 text-[14.5px] leading-[1.55] text-muted">
        <p>Semua chat, pengaturan, dan daftar model tersimpan di HP ini saja. API key disimpan di penyimpanan aman Android.</p>
        <p>Pesan hanya dikirim ke provider yang kamu tambahkan, saat kamu mengirimnya. Isi file, foto, kode, dan halaman yang dibaca Mei ikut terkirim ke provider itu. Mei tidak punya server dan tidak mengirim analitik.</p>
        <p>Cek update menghubungi api.github.com tanpa data pribadi, dan bisa dimatikan di Tentang Mei.</p>
      </div>
    </Sheet>
  );
}

export function AboutScreen() {
  const settings = useSettings();
  const version = useAppVersion();
  const update = useUpdateCheck();
  const [privacy, setPrivacy] = useState(false);
  const info = useUpdater((s) => s.info);
  // Izin pasang bisa berubah di pengaturan Android; baca ulang saat halaman dibuka dan saat kembali.
  const available = settings?.availableUpdate ?? null;
  useEffect(() => {
    void refreshUpdater(available);
    const h = App.addListener("resume", () => void refreshUpdater(available));
    return () => void h.then((x) => x.remove());
  }, [available]);
  if (!settings) return null;
  return (
    <div className="flex h-full flex-col">
      <ScreenHeader title="Tentang Mei" />
      <main className="pb-safe min-h-0 flex-1 overflow-y-auto pb-6">
        <div className="mt-4 mb-6 flex flex-col items-center gap-2.5">
          <MeiMark size={56} state="static" />
          <div className="text-[20px] font-bold">Mei</div>
          <div className="font-mono text-[12.5px] text-muted">
            {version} · {__CHANNEL__ === "dev" ? `dev build ${__BUILD__}` : "rilis"}
          </div>
        </div>
        <Group>
          <Row icon={<RefreshCw size={20} className={update.checking ? "animate-spin" : ""} />} label="Cek update sekarang" sub={updateSub(settings, update.checking)} onClick={() => void update.run()} />
          <Row icon={<RefreshCw size={20} />} label="Cek otomatis" sub="Sekali sehari saat aplikasi dibuka">
            <Toggle label="Cek update otomatis" checked={settings.checkUpdates} onChange={set("checkUpdates")} />
          </Row>
          {updaterAvailable && settings.checkUpdates && (
            <Row
              icon={<Download size={20} />}
              label="Unduh otomatis"
              sub={info?.silent ? "Lewat Wi-Fi, lalu dipasang saat Mei tidak dipakai" : "Lewat Wi-Fi, lalu tinggal ketuk Pasang"}
            >
              <Toggle label="Unduh update otomatis" checked={settings.autoUpdate} onChange={set("autoUpdate")} />
            </Row>
          )}
          {updaterAvailable && (
            <Row
              icon={<ShieldCheck size={20} />}
              label="Izin pasang update"
              sub={!info ? "Memeriksa…" : info.canInstall ? (info.silent ? "Diizinkan · update tanpa dialog" : "Diizinkan") : "Belum diizinkan · ketuk untuk mengizinkan"}
              onClick={() => void updater.openPermission().catch(() => {})}
            />
          )}
        </Group>
        <Group>
          <Row icon={<ShieldCheck size={20} />} label="Privasi" onClick={() => setPrivacy(true)} />
          <Row icon={<FileText size={20} />} label="Catatan rilis" onClick={() => void openExternal("https://github.com/alwaysYSL/Mei/releases")} />
          <Row icon={<Code size={20} />} label="Kode sumber" sub="github.com/alwaysYSL/Mei" onClick={() => void openExternal("https://github.com/alwaysYSL/Mei")} />
        </Group>
      </main>
      <PrivacySheet open={privacy} onClose={() => setPrivacy(false)} />
    </div>
  );
}
