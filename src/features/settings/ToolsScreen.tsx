import { useLiveQuery } from "dexie-react-hooks";
import { Calendar, Database, Folder, FolderX, History, ScanText, Image, Trash2, User, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { ScreenHeader } from "../../components/layout/ScreenHeader";
import { Button, Toggle } from "../../components/ui/controls";
import { Group, Row, Section, StatusTile } from "../../components/ui/list";
import { Sheet } from "../../components/ui/overlay";
import { db } from "../../core/db/db";
import { setSetting, useSettings, type Settings } from "../../core/db/repositories/settings";
import { isNative } from "../../core/platform";
import { openAppSettings } from "../../core/platform/mei-system";
import { Phone } from "../../core/platform/phone";
import { useUi } from "../../stores/ui";
import { fmtBytes } from "../phone/format";
import { useTrash } from "../phone/trash";
import { useAccess } from "../phone/useAccess";
import type { PhoneGroup } from "../tools/phone-tools";

// Pengaturan → Akses HP (docs/BLUEPRINT.md 15.G, 15.H; v1.9 mockup "Pengaturan baru" nomor 12).

type PhoneSetting = keyof Pick<Settings, "phoneFiles" | "phoneGallery" | "phoneCalendar" | "phoneContacts">;

const GROUPS: { key: PhoneGroup; setting: PhoneSetting; label: string; icon: LucideIcon }[] = [
  { key: "files", setting: "phoneFiles", label: "File", icon: Folder },
  { key: "gallery", setting: "phoneGallery", label: "Galeri", icon: Image },
  { key: "calendar", setting: "phoneCalendar", label: "Kalender", icon: Calendar },
  { key: "contacts", setting: "phoneContacts", label: "Kontak", icon: User },
];

const EXPLAIN: Record<PhoneGroup, { title: string; body: string[]; button: string }> = {
  files: {
    title: "Izinkan Mei membuka file",
    body: [
      'Mei bisa mencari, membaca, dan merapikan file di HP ini saat kamu memintanya, misalnya "cari PDF slip gaji bulan lalu".',
      "Android akan membuka layar Akses semua file. Nyalakan untuk Mei, lalu kembali ke aplikasi.",
    ],
    button: "Buka pengaturan",
  },
  gallery: {
    title: "Izinkan Mei melihat galeri",
    body: ['Mei bisa mencari foto dan video, lalu melihat sampai 6 foto sekaligus jika modelnya bisa membaca gambar, misalnya "struk minggu ini mana yang paling mahal?".'],
    button: "Izinkan",
  },
  calendar: {
    title: "Izinkan Mei membuka kalender",
    body: ["Mei bisa membaca jadwalmu, lalu menambah, mengubah, atau menghapus acara. Setiap perubahan menunggu persetujuanmu."],
    button: "Izinkan",
  },
  contacts: {
    title: "Izinkan Mei membuka kontak",
    body: ["Mei bisa mencari nomor dan email di kontak, lalu menampilkan tombol telepon, SMS, dan salin. Mei juga bisa menambah dan mengubah kontak lewat persetujuanmu, tetapi tidak pernah menghapusnya. Mei tidak bisa menelepon atau mengirim pesan sendiri."],
    button: "Izinkan",
  },
};

const WEEK = 7 * 24 * 3600 * 1000;

const SUB: Record<PhoneGroup, string> = { files: "Akses semua file", gallery: "Foto dan video", calendar: "Baca dan ubah acara", contacts: "Cari dan tambah" };

export function ToolsScreen() {
  const settings = useSettings();
  const navigate = useNavigate();
  const showToast = useUi((s) => s.showToast);
  const { access, refresh } = useAccess();
  const [asking, setAsking] = useState<PhoneGroup | null>(null);
  const trash = useTrash();
  const [weekStart] = useState(() => Date.now() - WEEK);
  const indexCount = useLiveQuery(() => db.contentIndex.count(), []);
  const actions = useLiveQuery(() => db.actions.where("at").above(weekStart).count(), [weekStart]);

  if (!settings) return null;

  const grant = async (g: PhoneGroup) => {
    const meta = GROUPS.find((x) => x.key === g)!;
    await setSetting(meta.setting, true);
    setAsking(null);
    try {
      if (g === "files") {
        await Phone.requestAllFiles();
        return;
      }
      const a = await Phone.requestAccess({ kind: g });
      await refresh();
      if (!a[g]) showToast("Izin belum diberikan. Bisa diubah di Info aplikasi, bagian Izin.");
    } catch (e) {
      showToast(String((e as Error)?.message ?? e));
    }
  };

  const trashBytes = trash?.reduce((n, e) => n + e.size, 0) ?? 0;

  return (
    <div className="flex h-full flex-col">
      <ScreenHeader title="Akses HP" />
      <main className="pb-safe min-h-0 flex-1 overflow-y-auto pb-6">
        <Section className="mt-1.5" hint={isNative ? "Membaca langsung jalan, mengubah selalu lewat persetujuanmu." : "Akses HP hanya tersedia di aplikasi Android."}>
          <div className="grid grid-cols-2 gap-2.5">
            {GROUPS.map((g) => {
              const on = !!settings[g.setting];
              const granted = !!access?.[g.key];
              const Icon = g.icon;
              const needs = isNative && on && !!access && !granted;
              const sub = !isNative ? "Hanya di Android" : !on ? "Mati" : access === null ? "…" : granted ? SUB[g.key] : "Perlu izin";
              return (
                <StatusTile
                  key={g.key}
                  icon={<Icon size={20} />}
                  label={g.label}
                  sub={sub}
                  warn={needs}
                  control={
                    !isNative ? undefined : needs ? (
                      <button type="button" onClick={() => setAsking(g.key)} className="ripple rounded-pill bg-surface-2 px-3 py-1 text-[12.5px] font-medium text-fg">
                        Beri izin
                      </button>
                    ) : (
                      <Toggle
                        label={g.label}
                        checked={on && (access === null || granted)}
                        onChange={(v) => {
                          if (!v) void setSetting(g.setting, false);
                          else if (granted) void setSetting(g.setting, true);
                          else setAsking(g.key);
                        }}
                      />
                    )
                  }
                />
              );
            })}
          </div>
        </Section>

        <Group label="Kelola">
          <Row icon={<FolderX size={20} />} label="Folder dikecualikan" sub={[...settings.excludedFolders, "folder tersembunyi"].join(", ")} onClick={() => navigate("/settings/tools/excluded")} />
          <Row icon={<Database size={20} />} label="Indeks isi file" sub={indexCount ? `${indexCount.toLocaleString("id-ID")} file` : "Belum ada"} onClick={() => navigate("/settings/tools/index")} />
          <Row icon={<ScanText size={20} />} label="Indeks foto" sub={!settings.phoneGallery ? "Butuh akses Galeri" : settings.photoIndex ? "Saat mengisi daya" : "Dijeda"} onClick={() => navigate("/settings/tools/photos")} />
          <Row icon={<History size={20} />} label="Riwayat aksi" sub={actions ? `${actions} aksi minggu ini` : "Belum ada minggu ini"} onClick={() => navigate("/settings/tools/log")} />
          <Row icon={<Trash2 size={20} />} label="Sampah Mei" sub={trash?.length ? `${trash.length} file · ${fmtBytes(trashBytes)}` : "Kosong"} onClick={() => navigate("/settings/tools/trash")} />
        </Group>
      </main>

      <Sheet open={asking !== null} onClose={() => setAsking(null)}>
        {asking && (
          <PermissionExplainer
            group={asking}
            enabled={!!settings[GROUPS.find((g) => g.key === asking)!.setting]}
            onGrant={() => void grant(asking)}
            onLater={() => setAsking(null)}
            onDisable={() => {
              void setSetting(GROUPS.find((g) => g.key === asking)!.setting, false);
              setAsking(null);
            }}
          />
        )}
      </Sheet>
    </div>
  );
}

function PermissionExplainer({ group, enabled, onGrant, onLater, onDisable }: { group: PhoneGroup; enabled: boolean; onGrant: () => void; onLater: () => void; onDisable: () => void }) {
  const e = EXPLAIN[group];
  const meta = GROUPS.find((g) => g.key === group)!;
  const Icon = meta.icon;
  return (
    <div className="pb-2">
      <div className="mb-2.5 flex items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-surface-2">
          <Icon size={20} />
        </span>
        <h2 className="text-[17px] font-semibold">{e.title}</h2>
      </div>
      <div className="space-y-2 text-[14px] leading-[1.55] text-muted">
        {e.body.map((p) => (
          <p key={p}>{p}</p>
        ))}
        <p>Isi yang dibaca Mei ikut terkirim ke provider AI yang sedang dipakai. Mengubah atau menghapus sesuatu selalu menunggu persetujuanmu.</p>
      </div>
      <div className="mt-4 flex gap-2">
        <Button className="flex-1" onClick={enabled ? onDisable : onLater}>
          {enabled ? "Matikan" : "Nanti"}
        </Button>
        <Button variant="primary" className="flex-1 font-semibold" onClick={onGrant}>
          {e.button}
        </Button>
      </div>
      {group !== "files" && (
        <button type="button" onClick={() => void openAppSettings()} className="mt-3 w-full text-center text-[12.5px] text-muted underline">
          Sudah pernah ditolak? Buka Info aplikasi
        </button>
      )}
    </div>
  );
}
