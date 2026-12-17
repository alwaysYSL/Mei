import { getSettings, setSetting } from "../core/db/repositories/settings";
import { isIgnoringBatteryOptimizations } from "../core/platform/mei-system";
import { useUi } from "../stores/ui";

/** Menampilkan tawaran pengecualian optimasi baterai sekali saja (docs/BLUEPRINT.md 15.A). */
export async function offerBatteryException() {
  const s = await getSettings();
  if (s.batteryPromptShown || (await isIgnoringBatteryOptimizations())) return;
  await setSetting("batteryPromptShown", true);
  useUi.getState().setBatteryPrompt(true);
}
