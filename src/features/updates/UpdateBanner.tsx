import { Download, X } from "lucide-react";
import { Button, IconButton } from "../../components/ui/controls";
import { setSetting, useSettings } from "../../core/db/repositories/settings";
import { openExternal } from "../../core/platform/native";
import { useUi } from "../../stores/ui";
import { isNewer } from "./updates";

// Banner update di layar sambutan (docs/BLUEPRINT.md 4.H). Diletakkan melayang di atas isi
// (absolute) agar munculnya tidak menggeser sapaan atau target intro.

export function UpdateBanner() {
  const settings = useSettings();
  const intro = useUi((s) => s.intro);
  const u = settings?.availableUpdate;
  if (!settings || !u || intro !== "done" || !settings.checkUpdates || settings.dismissedUpdate === u.version || !isNewer(u)) return null;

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
      {u.notes && <p className="mb-2.5 line-clamp-3 text-[13px] leading-[1.45] whitespace-pre-line text-muted">{u.notes}</p>}
      <div className="mt-2 flex gap-2">
        <Button variant="primary" className="flex items-center gap-1.5 px-3.5 py-2 text-[13.5px]" onClick={() => void openExternal(u.apkUrl ?? u.pageUrl)}>
          <Download size={15} /> Unduh APK
        </Button>
        <Button className="px-3.5 py-2 text-[13.5px]" onClick={() => void openExternal(u.pageUrl)}>
          Catatan rilis
        </Button>
      </div>
    </div>
  );
}
