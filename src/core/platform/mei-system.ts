import { registerPlugin } from "@capacitor/core";
import { isNative } from ".";

// Plugin native milik Mei (android/app/src/main/java/com/alwaysysl/mei/MeiSystemPlugin.java).

interface MeiSystemPlugin {
  isIgnoringBatteryOptimizations(): Promise<{ ignoring: boolean }>;
  requestIgnoreBatteryOptimizations(): Promise<void>;
  openAppSettings(): Promise<void>;
}

const MeiSystem = registerPlugin<MeiSystemPlugin>("MeiSystem");

/** True jika Mei sudah dikecualikan dari optimasi baterai. Di browser selalu true. */
export async function isIgnoringBatteryOptimizations(): Promise<boolean> {
  if (!isNative) return true;
  try {
    return (await MeiSystem.isIgnoringBatteryOptimizations()).ignoring;
  } catch {
    return true;
  }
}

export async function requestIgnoreBatteryOptimizations(): Promise<void> {
  if (isNative) await MeiSystem.requestIgnoreBatteryOptimizations();
}

export async function openAppSettings(): Promise<void> {
  if (isNative) await MeiSystem.openAppSettings();
}
