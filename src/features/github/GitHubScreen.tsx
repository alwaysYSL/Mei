import { Code, ExternalLink, GitBranch, LoaderCircle, LogOut, RefreshCw, ShieldCheck, ShieldOff, SquareCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ScreenHeader } from "../../components/layout/ScreenHeader";
import { Button, IconButton, Toggle } from "../../components/ui/controls";
import { Group, Row } from "../../components/ui/list";
import { Sheet } from "../../components/ui/overlay";
import { setSetting, useSettings } from "../../core/db/repositories/settings";
import { isNative } from "../../core/platform";
import { copyText, haptic, openExternal } from "../../core/platform/native";
import { useUi } from "../../stores/ui";
import { initGitHub, logout, pollDeviceFlow, startDeviceFlow, useGitHub, type DeviceCode } from "./auth";
import { authorizationsUrl, BRANCH_PREFIX, installUrl } from "./config";
import { GithubIcon } from "./GithubIcon";
import { clearRepoCaches, listRepos, type GhRepo } from "./repo";

// Pengaturan → Alat → GitHub (v1.8, mockup v1.8 nomor 1–3): masuk dengan kode perangkat, repo yang
// diizinkan (diatur di GitHub saat memasang app), aturan, dan keluar.

type FlowState = { code: DeviceCode | null; error: string };

/**
 * Device flow di luar React: minta kode, cek tiap `interval` detik (slow_down menambah jeda), dan cek
 * segera saat Mei kembali ke depan (timer WebView berhenti di latar belakang).
 */
function runDeviceFlow(onState: (s: FlowState) => void, onDone: (login: string) => void): () => void {
  let alive = true;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let code: DeviceCode | null = null;
  let interval = 5;
  const schedule = (ms: number) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void check(), ms);
  };
  const check = async () => {
    timer = null;
    if (!alive || !code) return;
    try {
      const r = await pollDeviceFlow(code);
      if (!alive) return;
      if (r.state === "done") return onDone(r.login);
      if (r.state === "expired") return onState({ code: null, error: "Kode sudah kedaluwarsa. Minta kode baru." });
      if (r.state === "denied") return onState({ code: null, error: "Akses ditolak di GitHub." });
      interval = r.interval;
      schedule(interval * 1000);
    } catch (e) {
      if (alive) onState({ code, error: String((e as Error)?.message ?? e) });
    }
  };
  const onVis = () => {
    if (document.visibilityState === "visible" && code && timer) schedule(300);
  };
  document.addEventListener("visibilitychange", onVis);
  void startDeviceFlow()
    .then((c) => {
      if (!alive) return;
      code = c;
      interval = c.interval;
      onState({ code: c, error: "" });
      schedule(interval * 1000);
    })
    .catch((e) => alive && onState({ code: null, error: String((e as Error)?.message ?? e) }));
  return () => {
    alive = false;
    if (timer) clearTimeout(timer);
    document.removeEventListener("visibilitychange", onVis);
  };
}

function DeviceSheet({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const showToast = useUi((s) => s.showToast);
  const [flow, setFlow] = useState<FlowState>({ code: null, error: "" });
  const [attempt, setAttempt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });

  useEffect(() => {
    if (!open) return;
    const stop = runDeviceFlow(setFlow, (login) => {
      haptic.tap();
      showToast(`Terhubung sebagai @${login}`);
      done.current();
    });
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      stop();
      clearInterval(tick);
    };
  }, [open, attempt, showToast]);

  const { code, error } = flow;
  const start = () => {
    setFlow({ code: null, error: "" });
    setAttempt((n) => n + 1);
  };
  const left = code ? Math.max(0, Math.round((code.expiresAt - now) / 1000)) : 0;
  return (
    <Sheet open={open} onClose={onClose} title="Masuk ke GitHub">
      <div className="text-[13.5px] leading-[1.5]">
        <div className="flex gap-2.5">
          <span className="grid size-[22px] shrink-0 place-items-center rounded-full bg-surface-2 text-[11.5px] font-bold">1</span>
          Salin kode ini.
        </div>
        <div className="my-2.5 rounded-[20px] bg-surface py-4 text-center font-mono text-[26px] font-semibold tracking-[0.12em] select-text">
          {code ? code.userCode : error ? "—" : <LoaderCircle size={22} className="mx-auto animate-spin text-muted" />}
        </div>
        <div className="flex gap-2.5">
          <span className="grid size-[22px] shrink-0 place-items-center rounded-full bg-surface-2 text-[11.5px] font-bold">2</span>
          <span>
            Buka <b>github.com/login/device</b>, tempel kodenya, lalu izinkan <b>Mei</b>.
          </span>
        </div>
        <div className="mt-2.5 flex gap-2.5">
          <span className="grid size-[22px] shrink-0 place-items-center rounded-full bg-surface-2 text-[11.5px] font-bold">3</span>
          Kembali ke Mei. Kalau belum memasang Mei di repo, pasang setelah masuk.
        </div>
        {error ? (
          <div className="mt-4">
            <p className="mb-2.5 text-[13px] text-warn">{error}</p>
            <Button variant="primary" className="w-full" onClick={() => void start()}>
              Minta kode baru
            </Button>
          </div>
        ) : (
          <>
            <Button
              variant="primary"
              className="mt-4 w-full"
              disabled={!code}
              onClick={() => {
                if (!code) return;
                void copyText(code.userCode).then(() => openExternal(code.verificationUri));
              }}
            >
              Salin & buka GitHub
            </Button>
            {code && (
              <div className="mt-3 flex items-center gap-2 text-[12.5px] text-muted">
                <LoaderCircle size={13} className="animate-spin" /> Menunggu persetujuan di GitHub · kode berlaku {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
              </div>
            )}
          </>
        )}
      </div>
    </Sheet>
  );
}

export function GitHubScreen() {
  const settings = useSettings();
  const gh = useGitHub();
  const showToast = useUi((s) => s.showToast);
  const [signing, setSigning] = useState(false);
  const [repos, setRepos] = useState<GhRepo[] | null>(null);
  const [repoError, setRepoError] = useState("");
  const [loading, setLoading] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (gh.status === "loading") void initGitHub();
  }, [gh.status]);

  useEffect(() => {
    if (gh.status !== "in") return;
    let alive = true;
    void Promise.resolve()
      .then(() => {
        setLoading(true);
        return listRepos(true);
      })
      .then((r) => {
        if (!alive) return;
        setRepos(r);
        setRepoError("");
      })
      .catch((e) => alive && setRepoError(String((e as Error)?.message ?? e)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [gh.status, reload]);

  useEffect(() => {
    // Kembali dari halaman pemasangan di browser: muat ulang daftar repo.
    const onVis = () => document.visibilityState === "visible" && setReload((n) => n + 1);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);
  const load = () => setReload((n) => n + 1);

  if (!settings) return null;
  const signedIn = gh.status === "in";

  return (
    <div className="flex h-full flex-col">
      <ScreenHeader
        title="GitHub"
        right={
          signedIn ? (
            <IconButton label="Muat ulang repo" onClick={() => void load()} className="text-muted">
              <RefreshCw size={20} className={loading ? "animate-spin" : ""} />
            </IconButton>
          ) : undefined
        }
      />
      <main className="pb-safe min-h-0 flex-1 overflow-y-auto pb-6">
        {!signedIn ? (
          <div className="px-5">
            <div className="mt-6 mb-4 grid place-items-center">
              <span className="grid size-16 place-items-center rounded-[20px] bg-surface">
                <GithubIcon size={32} />
              </span>
            </div>
            <h1 className="text-center text-[18px] font-bold">{gh.status === "expired" ? "Sesi GitHub habis" : "Hubungkan GitHub"}</h1>
            <p className="mx-2 mt-2 text-center text-[13.5px] leading-[1.55] text-fg/80">
              Mei bisa membaca kode, mengubah file, membuat commit di branch baru, membuka PR, dan membaca hasil CI di repo yang kamu pilih.
            </p>
            <Button variant="primary" className="mt-4 flex w-full items-center justify-center gap-2" disabled={!isNative || gh.status === "loading"} onClick={() => setSigning(true)}>
              <GithubIcon size={16} /> {gh.status === "expired" ? "Masuk lagi" : "Masuk dengan GitHub"}
            </Button>
            {!isNative && <p className="mt-2 text-center text-[12px] text-muted">Masuk ke GitHub hanya tersedia di aplikasi Android.</p>}
            <div className="mt-5 -mx-4">
              <Group hint="Isi kode, issue, dan log yang dibaca Mei ikut terkirim ke provider AI.">
                <Row icon={<ShieldCheck size={20} />} label="Hanya repo yang kamu pilih" sub="Dipilih di GitHub saat memasang Mei" />
                <Row icon={<GitBranch size={20} />} label="Selalu branch baru + PR" sub="Tidak pernah push ke branch utama" />
                <Row icon={<SquareCheck size={20} />} label="Mengubah lewat persetujuan" sub="Commit, PR, dan merge menunggu Setujui" />
              </Group>
            </div>
          </div>
        ) : (
          <>
            <Group className="mt-1">
              <Row
                icon={
                  <span className="grid size-9 place-items-center rounded-full bg-gradient-to-br from-[#2563eb] to-[#7c3aed] text-[14px] font-bold text-white">
                    {gh.login.slice(0, 1).toUpperCase()}
                  </span>
                }
                label={`@${gh.login}`}
                sub={settings.githubTools ? "GitHub App Mei" : "Alat GitHub dimatikan"}
              >
                <Toggle label="Alat GitHub" checked={settings.githubTools} onChange={(v) => void setSetting("githubTools", v)} />
              </Row>
            </Group>
            <Group label={`Repo${repos ? ` · ${repos.length}` : ""}`} hint="Tambah atau kurangi repo di GitHub. Daftar dimuat ulang saat kamu kembali ke Mei.">
              {repoError ? (
                <Row label={<span className="text-warn">{repoError}</span>} />
              ) : !repos ? (
                <Row icon={<LoaderCircle size={20} className="animate-spin" />} label={<span className="text-muted">Memuat…</span>} />
              ) : !repos.length ? (
                <Row label="Belum ada repo" sub="Pasang Mei di satu atau beberapa repo dulu" />
              ) : (
                repos.map((r) => (
                  <Row
                    key={r.fullName}
                    icon={<Code size={20} />}
                    label={<span className="block truncate">{r.fullName}</span>}
                    sub={[r.private ? "Privat" : "Publik", r.defaultBranch, r.canPush ? null : "hanya baca"].filter(Boolean).join(" · ")}
                    onClick={() => void openExternal(`https://github.com/${r.fullName}`)}
                  />
                ))
              )}
              <Row icon={<ExternalLink size={20} />} label={repos && !repos.length ? "Pasang Mei di repo" : "Atur repo di GitHub"} onClick={() => void openExternal(installUrl())} />
            </Group>
            <Group label="Aturan" hint="Tidak bisa push ke branch utama, force push, atau mengubah .github/workflows. Aturan ini ada di kode aplikasi.">
              <Row icon={<GithubIcon size={20} />} label="Branch baru" value={<span className="font-mono text-[13px]">{BRANCH_PREFIX}…</span>} />
              <Row icon={<RefreshCw size={20} />} label="Status CI" sub="Saat aplikasi terbuka, sampai 30 menit" />
            </Group>
            <Group hint="Keluar menghapus token dari HP. Cabut akses untuk memutus sepenuhnya.">
              <Row
                icon={<LogOut size={20} />}
                danger
                label="Keluar dari GitHub"
                onClick={() => {
                  haptic.tap();
                  void logout().then(() => {
                    clearRepoCaches();
                    setRepos(null);
                    showToast("Keluar dari GitHub");
                  });
                }}
              />
              <Row icon={<ShieldOff size={20} />} label="Cabut akses di GitHub" onClick={() => void openExternal(authorizationsUrl())} />
            </Group>
          </>
        )}
      </main>
      <DeviceSheet
        open={signing}
        onClose={() => setSigning(false)}
        onDone={() => {
          setSigning(false);
          clearRepoCaches();
        }}
      />
    </div>
  );
}
