import { useLiveQuery } from "dexie-react-hooks";
import { Calendar, Database, Folder, History, ScanText, Image, ShieldCheck, Trash2, User, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { ScreenHeader } from "../../components/layout/ScreenHeader";
import { Button, Segmented, Toggle } from "../../components/ui/controls";
import { Group, Row } from "../../components/ui/list";
import { Sheet } from "../../components/ui/overlay";
import { db } from "../../core/db/db";
import { setSetting, useSettings, type Settings } from "../../core/db/repositories/settings";
import { isNative } from "../../core/platform";
import { openAppSettings } from "../../core/platform/mei-system";
import { Phone } from "../../core/platform/phone";
import { readSecret } from "../../core/platform/secrets";
import { useUi } from "../../stores/ui";
import { fmtBytes } from "../phone/format";
import { useTrash } from "../phone/trash";
import { useAccess } from "../phone/useAccess";
import type { PhoneGroup } from "../tools/phone-tools";
import { SEARCH_PROVIDERS, searchKeyName } from "../tools/search";
import { GithubIcon } from "../github/GithubIcon";
import { initGitHub, useGitHub } from "../github/auth";

// Pengaturan → Alat (docs/BLUEPRINT.md 15.D, 15.G, 15.H; mockup v1.3 nomor 1 dan 2).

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

export function ToolsScreen() {
  const settings = useSettings();
  const navigate = useNavigate();
  const showToast = useUi((s) => s.showToast);
  const { access, refresh } = useAccess();
  const [asking, setAsking] = useState<PhoneGroup | null>(null);
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const gh = useGitHub();
  useEffect(() => {
    if (gh.status === "loading") void initGitHub();
  }, [gh.status]);
  const trash = useTrash();
  const [weekStart] = useState(() => Date.now() - WEEK);
  const indexCount = useLiveQuery(() => db.contentIndex.count(), []);
  const actions = useLiveQuery(() => db.actions.where("at").above(weekStart).count(), [weekStart]);
  const provider = settings?.searchProvider ?? "tavily";

  useEffect(() => {
    // Kunci dibaca dari secure storage (sistem luar), lalu disimpan di state.
    let alive = true;
    void readSecret(searchKeyName(provider)).then((r) => alive && setHasKey(r.status === "ok"));
    return () => {
      alive = false;
    };
  }, [provider]);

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
      <ScreenHeader title="Alat" />
      <main className="pb-safe min-h-0 flex-1 overflow-y-auto pb-6">
        <Group label="Internet">
          <Row
            label="Pencarian web"
            sub={`${SEARCH_PROVIDERS[provider].name} · ${hasKey === null ? "…" : hasKey ? "kunci tersimpan" : "belum ada kunci"}`}
            chevron
            onClick={() => navigate("/settings/tools/web")}
          />
        </Group>

        <Group label="Kode">
          <Row
            label={
              <span className="flex items-center gap-2.5">
                <GithubIcon size={18} /> GitHub
              </span>
            }
            sub={<span className="ml-[28px] block">{gh.status === "in" ? `@${gh.login}${settings.githubTools ? "" : " · dimatikan"}` : gh.status === "expired" ? "Perlu masuk lagi" : "Belum terhubung"}</span>}
            chevron
            onClick={() => navigate("/settings/tools/github")}
          />
        </Group>

        <Group
          label="Akses HP"
          hint={
            isNative
              ? "Membaca berjalan otomatis. Mengubah file atau kalender selalu menunggu persetujuanmu. Isi yang dibaca Mei ikut terkirim ke provider AI."
              : "Akses HP hanya tersedia di aplikasi Android."
          }
        >
          {GROUPS.map((g) => {
            const on = !!settings[g.setting];
            const granted = !!access?.[g.key];
            const Icon = g.icon;
            const sub = !isNative ? (
              "Tidak tersedia di browser"
            ) : !on ? (
              "Mati"
            ) : access === null ? (
              "…"
            ) : granted ? (
              <span className="text-ok">{g.key === "files" ? "Diizinkan · akses semua file" : "Diizinkan"}</span>
            ) : (
              <span className="text-warn">Belum diizinkan</span>
            );
            return (
              <Row
                key={g.key}
                label={
                  <span className="flex items-center gap-2.5">
                    <Icon size={18} className="shrink-0" /> {g.label}
                  </span>
                }
                sub={<span className="ml-[28px] block">{sub}</span>}
              >
                {isNative &&
                  (on && access && !granted ? (
                    <Button className="px-3 py-1.5 text-[13px]" onClick={() => setAsking(g.key)}>
                      Beri izin
                    </Button>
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
                  ))}
              </Row>
            );
          })}
        </Group>

        <Group label="Pengelolaan">
          <Row
            label={
              <span className="flex items-center gap-2.5">
                <ShieldCheck size={18} className="shrink-0" /> Folder dikecualikan
              </span>
            }
            sub={<span className="ml-[28px] block truncate">{[...settings.excludedFolders, "folder tersembunyi"].join(", ")}</span>}
            chevron
            onClick={() => navigate("/settings/tools/excluded")}
          />
          <Row
            label={
              <span className="flex items-center gap-2.5">
                <Database size={18} className="shrink-0" /> Indeks isi file
              </span>
            }
            sub={<span className="ml-[28px] block">{indexCount ? `${indexCount.toLocaleString("id-ID")} file · ${settings.indexFolders.join(", ")}` : `Belum ada · ${settings.indexFolders.join(", ")}`}</span>}
            chevron
            onClick={() => navigate("/settings/tools/index")}
          />
          <Row
            label={
              <span className="flex items-center gap-2.5">
                <ScanText size={18} className="shrink-0" /> Indeks foto
              </span>
            }
            sub={<span className="ml-[28px] block">{!settings.phoneGallery ? "Butuh akses Galeri" : settings.photoIndex ? "Teks dan isi foto · saat mengisi daya" : "Dijeda"}</span>}
            chevron
            onClick={() => navigate("/settings/tools/photos")}
          />
          <Row
            label={
              <span className="flex items-center gap-2.5">
                <History size={18} className="shrink-0" /> Riwayat aksi
              </span>
            }
            sub={<span className="ml-[28px] block">{actions ? `${actions} aksi minggu ini` : "Belum ada aksi minggu ini"}</span>}
            chevron
            onClick={() => navigate("/settings/tools/log")}
          />
          <Row
            label={
              <span className="flex items-center gap-2.5">
                <Trash2 size={18} className="shrink-0" /> Sampah Mei
              </span>
            }
            sub={<span className="ml-[28px] block">{trash?.length ? `${trash.length} file · ${fmtBytes(trashBytes)} · dibersihkan otomatis setelah 30 hari` : "Kosong"}</span>}
            chevron
            onClick={() => navigate("/settings/tools/trash")}
          />
          <Row label="Batas putaran per jawaban" sub="Satu putaran = satu giliran Mei, berapa pun alat yang dipakai sekaligus. Maksimal 30 langkah.">
            <Segmented<number>
              label="Batas putaran"
              value={settings.maxToolSteps}
              onChange={(v) => void setSetting("maxToolSteps", v)}
              options={[
                { value: 4, label: "4" },
                { value: 8, label: "8" },
                { value: 12, label: "12" },
              ]}
            />
          </Row>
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
    <div className="px-5 pb-5">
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
