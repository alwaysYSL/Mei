import { Download, X } from "lucide-react";
import { Button, IconButton } from "../../components/ui/controls";
import { setSetting, useSettings } from "../../core/db/repositories/settings";
import { openExternal } from "../../core/platform/native";
import { updaterAvailable } from "../../core/platform/updater";
import { useLive } from "../../stores/live";
import { useUi } from "../../stores/ui";
import { cancelUpdate, startUpdate, useUpdater } from "./in-app";
import { isNewer } from "./updates";

// Banner update di layar sambutan (docs/BLUEPRINT.md 4.H, 15.V). Diletakkan melayang di atas isi
// (absolute) agar munculnya tidak menggeser sapaan atau target intro.

export function UpdateBanner() {
  const settings = useSettings();
  const intro = useUi((s) => s.intro);
  const { phase, progress, error, info } = useUpdater();
  const busy = useLive((s) => Object.keys(s.active).length > 0);
  const u = settings?.availableUpdate;
  if (!settings || !u || intro !== "done" || !settings.checkUpdates || settings.dismissedUpdate === u.version || !isNewer(u)) return null;

  const inApp = updaterAvailable && !!u.apkUrl && !!u.versionCode;
  const pct = progress !== null ? `${Math.round(progress * 100)}%` : "";
  const status =
    phase === "downloading"
      ? `Mengunduh… ${pct}`
      : phase === "ready"
        ? busy
          ? "Siap dipasang setelah Mei selesai menjawab."
          : "Siap dipasang."
        : phase === "installing"
          ? info?.silent
            ? "Memasang… Mei akan tertutup sebentar, lalu muncul notifikasi untuk membukanya lagi."
            : "Memasang… ikuti dialog Android."
          : phase === "permission"
            ? 'Izinkan Mei memasang update: nyalakan "Izinkan dari sumber ini", lalu kembali ke Mei.'
            : phase === "error"
              ? (error ?? "Update gagal.")
              : null;
  const primary =
    phase === "downloading" ? "Batal" : phase === "ready" ? "Pasang" : phase === "permission" ? "Buka izin" : phase === "error" ? "Coba lagi" : inApp ? "Perbarui" : "Unduh APK";

  return (
    <div className="anim-msg absolute inset-x-4 top-2 z-10 rounded-md border border-line bg-surface p-3.5 shadow-[0_6px_20px_rgb(0_0_0/0.25)]" role="status">
      <div className="mb-1 flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-[14.5px] font-semibold">{u.label} tersedia</div>
          <div className="text-[12.5px] text-muted">Versi terpasang: {__CHANNEL__ === "dev" ? `build ${__BUILD__}` : __APP_VERSION__}</div>
        </div>
        <IconButton label="Nanti" className="-mt-1.5 -mr-1.5 size-8 text-muted" onClick={() => void setSetting("dismissedUpdate", u.version)}>
          <X size={17} />
        </IconButton>
      </div>
      {status ? (
        <p className={`mb-2.5 text-[13px] leading-[1.45] ${phase === "error" ? "text-danger" : "text-muted"}`}>{status}</p>
      ) : (
        u.notes && <p className="mb-2.5 line-clamp-3 text-[13px] leading-[1.45] whitespace-pre-line text-muted">{u.notes}</p>
      )}
      {phase === "downloading" && (
        <div className="mb-2.5 h-1.5 overflow-hidden rounded-full bg-line" aria-hidden>
          <div className="h-full bg-ac-ctrl transition-[width] duration-300" style={{ width: progress !== null ? `${Math.round(progress * 100)}%` : "30%" }} />
        </div>
      )}
      <div className="mt-2 flex gap-2">
        <Button
          variant="primary"
          className="flex items-center gap-1.5 px-3.5 py-2 text-[13.5px]"
          disabled={phase === "installing" || (phase === "ready" && busy)}
          onClick={() => void (phase === "downloading" ? cancelUpdate() : startUpdate(u))}
        >
          {phase !== "downloading" && <Download size={15} />} {primary}
        </Button>
        {phase === "error" && u.apkUrl ? (
          <Button className="px-3.5 py-2 text-[13.5px]" onClick={() => void openExternal(u.apkUrl!)}>
            Unduh lewat browser
          </Button>
        ) : (
          <Button className="px-3.5 py-2 text-[13.5px]" onClick={() => void openExternal(u.pageUrl)}>
            Catatan rilis
          </Button>
        )}
      </div>
    </div>
  );
}
