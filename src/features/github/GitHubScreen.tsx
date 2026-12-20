import { ExternalLink, FolderGit2, GitBranch, LoaderCircle, RefreshCw, ShieldCheck, SquareCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ScreenHeader } from "../../components/layout/ScreenHeader";
import { Button, Toggle } from "../../components/ui/controls";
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
        <div className="my-2.5 rounded-[16px] border border-line bg-surface py-4 text-center font-mono text-[26px] font-semibold tracking-[0.12em] select-text">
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
      <ScreenHeader title="GitHub" />
      <main className="pb-safe min-h-0 flex-1 overflow-y-auto pb-6">
        {!signedIn ? (
          <div className="px-5">
            <div className="mt-6 mb-4 grid place-items-center">
              <span className="grid size-16 place-items-center rounded-[20px] border border-line bg-surface">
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
                <Row label={<span className="flex items-center gap-2.5"><ShieldCheck size={18} className="shrink-0" /> Hanya repo yang kamu pilih</span>} sub={<span className="ml-[28px] block">Dipilih di GitHub saat memasang Mei. Bisa diubah kapan saja.</span>} />
                <Row label={<span className="flex items-center gap-2.5"><GitBranch size={18} className="shrink-0" /> Selalu branch baru + PR</span>} sub={<span className="ml-[28px] block">Mei tidak pernah push langsung ke branch utama.</span>} />
                <Row label={<span className="flex items-center gap-2.5"><SquareCheck size={18} className="shrink-0" /> Mengubah lewat persetujuan</span>} sub={<span className="ml-[28px] block">Commit, PR, merge, dan issue baru menunggu tombol Setujui.</span>} />
              </Group>
            </div>
          </div>
        ) : (
          <>
            <Group>
              <Row
                label={<span className="flex items-center gap-2.5"><GithubIcon size={18} /> @{gh.login}</span>}
                sub={<span className="ml-[28px] block">{settings.githubTools ? "Terhubung lewat GitHub App Mei" : "Alat GitHub dimatikan"}</span>}
              >
                <Toggle label="Alat GitHub" checked={settings.githubTools} onChange={(v) => void setSetting("githubTools", v)} />
              </Row>
            </Group>
            <Group
              label={`Repo yang bisa dibuka${repos ? ` · ${repos.length}` : ""}`}
              hint="Tambah atau kurangi repo di GitHub (Install App → pilih repo). Daftar ini dimuat ulang saat kamu kembali ke Mei."
            >
              {repoError ? (
                <Row label={<span className="text-warn">{repoError}</span>} />
              ) : !repos ? (
                <Row label={<span className="flex items-center gap-2 text-muted"><LoaderCircle size={15} className="animate-spin" /> Memuat…</span>} />
              ) : !repos.length ? (
                <Row label="Belum ada repo" sub="Pasang Mei di satu atau beberapa repo dulu." />
              ) : (
                repos.map((r) => (
                  <Row
                    key={r.fullName}
                    label={<span className="flex items-center gap-2.5 font-mono text-[13px]"><FolderGit2 size={17} className="shrink-0 text-muted" /> {r.fullName}</span>}
                    sub={<span className="ml-[27px] block">{[r.private ? "Privat" : "Publik", r.defaultBranch, r.language, r.canPush ? null : "hanya baca"].filter(Boolean).join(" · ")}</span>}
                    onClick={() => void openExternal(`https://github.com/${r.fullName}`)}
                  />
                ))
              )}
              <Row label={<span className="flex items-center gap-2.5"><ExternalLink size={17} className="shrink-0" /> {repos && !repos.length ? "Pasang Mei di repo" : "Atur repo di GitHub"}</span>} onClick={() => void openExternal(installUrl())} />
              <Row label={<span className="flex items-center gap-2.5"><RefreshCw size={17} className={`shrink-0 ${loading ? "animate-spin" : ""}`} /> Muat ulang</span>} onClick={() => void load()} />
            </Group>
            <Group label="Aturan" hint="Mei tidak bisa mengubah .github/workflows, force push, atau menghapus branch utama. Aturan ini ada di kode aplikasi, bukan hanya instruksi untuk model.">
              <Row label="Awalan nama branch" value={<span className="font-mono">{BRANCH_PREFIX}…</span>} />
              <Row label="Status CI" sub="Dipantau saat aplikasi terbuka, tiap 30 detik, sampai 30 menit setelah commit." />
            </Group>
            <Group hint="Keluar menghapus token dari HP. Untuk mencabut akses sepenuhnya, buka halaman otorisasi GitHub.">
              <Row
                label={<span className="text-danger">Keluar dari GitHub</span>}
                onClick={() => {
                  haptic.tap();
                  void logout().then(() => {
                    clearRepoCaches();
                    setRepos(null);
                    showToast("Keluar dari GitHub");
                  });
                }}
              />
              <Row label={<span className="flex items-center gap-2.5"><ExternalLink size={17} className="shrink-0" /> Cabut akses di GitHub</span>} onClick={() => void openExternal(authorizationsUrl())} />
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
