import { KeepAwake } from "@capacitor-community/keep-awake";
import { isNative } from ".";

// Layar tetap menyala selama Mei menjawab (docs/BLUEPRINT.md 4.H). Dihitung per stream
// agar layar baru boleh mati setelah semua stream selesai.

let holders = 0;

export async function holdAwake() {
  holders++;
  if (isNative && holders === 1) await KeepAwake.keepAwake().catch(() => {});
}

export async function releaseAwake() {
  holders = Math.max(0, holders - 1);
  if (isNative && holders === 0) await KeepAwake.allowSleep().catch(() => {});
}
