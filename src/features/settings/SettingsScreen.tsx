import { useLiveQuery } from "dexie-react-hooks";
import { Aperture, Bell, Brain, Cpu, Database, FlaskConical, Globe, Info, MessageSquare, RefreshCw, Server, ShieldCheck, Smartphone, SunMoon, User } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { db } from "../../core/db/db";
import { ScreenHeader } from "../../components/layout/ScreenHeader";
import { Group, Row } from "../../components/ui/list";
import { accentLabel } from "../../core/theme/accent";
import { MeiMark } from "../../components/ui/MeiMark";
import { removeSampleConversations, seedSampleConversations } from "../../core/db/repositories/conversations";
import { useModel, useProviders } from "../../core/db/repositories/providers";
import { useSettings, type Settings } from "../../core/db/repositories/settings";
import { isNative } from "../../core/platform";
import { deleteApiKey, readApiKey, readSecret, saveApiKey } from "../../core/platform/secrets";
import { useUi } from "../../stores/ui";
import { exportAgo } from "../persona/microcopy";
import { GithubIcon } from "../github/GithubIcon";
import { initGitHub, useGitHub } from "../github/auth";
import { SEARCH_PROVIDERS, searchKeyName } from "../tools/search";
import { PrivacySheet } from "./PreferenceScreens";
import { scaleLabel, THEME_LABEL, updateSub, useAppVersion, useUpdateCheck } from "./settings-shared";

// Pengaturan utama (v1.9, mockup "Pengaturan baru" nomor 1–2): hanya navigasi. Setiap baris ikon,
// judul, dan nilai yang sedang dipakai; sakelar dan penjelasan ada di halaman masing-masing.

const PHONE_NAMES: [keyof Settings, string][] = [
  ["phoneFiles", "File"],
  ["phoneGallery", "Galeri"],
  ["phoneCalendar", "Kalender"],
  ["phoneContacts", "Kontak"],
];

function chatSummary(s: Settings): string {
  const on = [s.keepAwake && "Layar menyala", s.inlineImages && "gambar di jawaban", s.autoTitle && "judul otomatis"].filter(Boolean) as string[];
  return on.length ? on.join(", ").replace(/^./, (c) => c.toUpperCase()) : `Batas ${s.maxToolSteps} putaran`;
}

export function SettingsScreen() {
  const navigate = useNavigate();
  const settings = useSettings();
  const providers = useProviders();
  const defaultModel = useModel(settings?.defaultModelRef);
  const version = useAppVersion();
  const update = useUpdateCheck();
  const [privacy, setPrivacy] = useState(false);
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const gh = useGitHub();
  const memoryCount = useLiveQuery(() => db.memories.count(), []);
  const reminderCount = useLiveQuery(() => db.reminders.where("status").equals("pending").filter((r) => r.repeat !== "none" || r.at > Date.now()).count(), []);
  const searchProvider = settings?.searchProvider ?? "tavily";

  useEffect(() => {
    if (gh.status === "loading") void initGitHub();
  }, [gh.status]);
  useEffect(() => {
    // Kunci dibaca dari secure storage (sistem luar), lalu disimpan di state.
    let alive = true;
    void readSecret(searchKeyName(searchProvider)).then((r) => alive && setHasKey(r.status === "ok"));
    return () => {
      alive = false;
    };
  }, [searchProvider]);

  if (!settings) return null;
  const phoneOn = PHONE_NAMES.filter(([k]) => settings[k]).map(([, n]) => n);

  return (
    <div className="flex h-full flex-col">
      <ScreenHeader title="Pengaturan" close />

      <main className="pb-safe min-h-0 flex-1 overflow-y-auto pb-8">
        <Group label="Aplikasi" className="[&>h2]:mt-1.5">
          <Row icon={<SunMoon size={20} />} label="Tampilan" sub={[THEME_LABEL[settings.theme], settings.accent ? accentLabel(settings.accent).toLowerCase() : "", `teks ${scaleLabel(settings.textScale).toLowerCase()}`].filter(Boolean).join(" · ")} onClick={() => navigate("/settings/appearance")} />
          <Row icon={<MessageSquare size={20} />} label="Chat" sub={chatSummary(settings)} onClick={() => navigate("/settings/chat")} />
        </Group>

        <Group label="Mei">
          <Row icon={<User size={20} />} label="Kamu dan Mei" sub={`${settings.address || "Tanpa sapaan"} · persona ${settings.defaultPersona === "mei" ? "Mei" : "netral"}`} onClick={() => navigate("/settings/personal")} />
          <Row icon={<Brain size={20} />} label="Ingatan" sub={memoryCount === undefined ? "…" : memoryCount ? `${memoryCount} ingatan` : "Belum ada"} onClick={() => navigate("/settings/memory")} />
          {isNative && <Row icon={<Bell size={20} />} label="Pengingat" sub={reminderCount ? `${reminderCount} akan datang` : "Belum ada"} onClick={() => navigate("/settings/reminders")} />}
        </Group>

        <Group label="AI">
          <Row
            icon={<Server size={20} />}
            label="Provider"
            sub={providers?.length ? providers.map((p) => p.name).join(", ") : "Belum ada · tambah provider"}
            onClick={() => navigate(providers?.length ? "/settings/providers" : "/settings/providers/new")}
          />
          <Row icon={<Cpu size={20} />} label="Model default" sub={defaultModel?.name ?? "Belum dipilih"} onClick={() => navigate("/settings/models")} />
        </Group>

        <Group label="Alat">
          <Row
            icon={<Globe size={20} />}
            label="Internet"
            sub={hasKey === null ? "…" : hasKey ? SEARCH_PROVIDERS[searchProvider].name : "Belum ada kunci"}
            onClick={() => navigate("/settings/tools/web")}
          />
          <Row icon={<Aperture size={20} />} label="Imagine" sub="Gambar dan video: kie.ai dan model provider" onClick={() => navigate("/settings/tools/imagine")} />
          <Row icon={<Smartphone size={20} />} label="Akses HP" sub={!isNative ? "Hanya di Android" : phoneOn.length ? phoneOn.join(", ") : "Mati"} onClick={() => navigate("/settings/tools")} />
          <Row
            icon={<GithubIcon size={20} />}
            label="GitHub"
            sub={gh.status === "in" ? `@${gh.login}${settings.githubTools ? "" : " · dimatikan"}` : gh.status === "expired" ? "Perlu masuk lagi" : "Belum terhubung"}
            onClick={() => navigate("/settings/tools/github")}
          />
        </Group>

        <Group label="Data">
          <Row icon={<Database size={20} />} label="Data dan cadangan" sub={exportAgo(settings.lastExportAt)} onClick={() => navigate("/settings/data")} />
        </Group>

        <Group className="mt-5">
          <Row icon={<RefreshCw size={20} className={update.checking ? "animate-spin" : ""} />} label="Cek update" sub={updateSub(settings, update.checking)} onClick={() => void update.run()} />
          <Row icon={<ShieldCheck size={20} />} label="Privasi" onClick={() => setPrivacy(true)} />
          <Row icon={<Info size={20} />} label="Tentang Mei" onClick={() => navigate("/settings/about")} />
        </Group>

        {__CHANNEL__ === "dev" && <DevTools />}

        <div className="mt-8 flex flex-col items-center gap-2 text-muted/70">
          <MeiMark size={30} state="static" />
          <span className="font-mono text-[12px]">
            Versi {version}
            {__CHANNEL__ === "dev" ? ` · dev ${__BUILD__}` : ""}
          </span>
        </div>
      </main>
      <PrivacySheet open={privacy} onClose={() => setPrivacy(false)} />
    </div>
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
    <Group label="Pengembang">
      <Row icon={<FlaskConical size={20} />} label="Pratinjau ikon Mei" onClick={() => navigate("/settings/mei-mark")} />
      <Row icon={<FlaskConical size={20} />} label="Isi chat contoh" sub="9 percakapan" onClick={() => run(async () => (await seedSampleConversations(), "Chat contoh ditambahkan"))} />
      <Row icon={<FlaskConical size={20} />} label="Hapus chat contoh" onClick={() => run(async () => (await removeSampleConversations(), "Chat contoh dihapus"))} />
      <Row
        icon={<FlaskConical size={20} />}
        label="Uji secure storage"
        onClick={() =>
          run(async () => {
            await saveApiKey("devtest", "mei-dev-test-value");
            const r = await readApiKey("devtest");
            await deleteApiKey("devtest");
            return r.status === "ok" && r.value === "mei-dev-test-value" ? "Secure storage berjalan" : `Secure storage: ${r.status}`;
          })
        }
      />
    </Group>
  );
}
