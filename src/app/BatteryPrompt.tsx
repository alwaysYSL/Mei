import { Button } from "../components/ui/controls";
import { Dialog } from "../components/ui/overlay";
import { getSettings, setSetting } from "../core/db/repositories/settings";
import { isIgnoringBatteryOptimizations, requestIgnoreBatteryOptimizations } from "../core/platform/mei-system";
import { useUi } from "../stores/ui";

// Tawaran sekali untuk mengecualikan Mei dari optimasi baterai, setelah jawaban terputus saat
// Mei di latar belakang (docs/BLUEPRINT.md 15.A). Bisa diatur lagi di Pengaturan → Chat.

export async function offerBatteryException() {
  const s = await getSettings();
  if (s.batteryPromptShown || (await isIgnoringBatteryOptimizations())) return;
  await setSetting("batteryPromptShown", true);
  useUi.getState().setBatteryPrompt(true);
}

export function BatteryPrompt() {
  const open = useUi((s) => s.batteryPromptOpen);
  const setOpen = useUi((s) => s.setBatteryPrompt);
  const close = () => setOpen(false);
  return (
    <Dialog open={open} onClose={close} title="Jawaban terputus di latar belakang">
      <p className="mb-4 text-[14px] leading-[1.5] text-muted">
        HP ini membatasi aplikasi yang berjalan di latar belakang untuk menghemat baterai. Izinkan Mei tetap berjalan agar jawaban tidak putus saat kamu
        membuka aplikasi lain.
      </p>
      <div className="flex justify-end gap-2">
        <Button onClick={close}>Nanti</Button>
        <Button
          variant="primary"
          onClick={() => {
            close();
            void requestIgnoreBatteryOptimizations().catch(() => {});
          }}
        >
          Izinkan
        </Button>
      </div>
    </Dialog>
  );
}
