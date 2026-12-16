import { Network } from "@capacitor/network";
import { useSyncExternalStore } from "react";
import { isNative } from ".";

// Status jaringan (docs/BLUEPRINT.md 4.H).
// Di Android, navigator.onLine milik WebView TIDAK mengikuti koneksi HP (selalu true kecuali
// aplikasi memanggil WebView.setNetworkAvailable), sehingga mode pesawat tidak terdeteksi.
// Karena itu di native status dibaca dari plugin @capacitor/network (ConnectivityManager).
// Di browser tetap memakai navigator.onLine dan event online/offline.

// `!== false`: di luar browser (test Node) onLine bisa undefined; anggap online.
let online = typeof navigator === "undefined" || navigator.onLine !== false;
const listeners = new Set<() => void>();
/** Dipanggil saat koneksi kembali (offline → online). */
const reconnectListeners = new Set<() => void>();
let installed = false;

function set(next: boolean) {
  if (next === online) return;
  const back = next && !online;
  online = next;
  for (const l of listeners) l();
  if (back) for (const l of reconnectListeners) l();
}

/** Mulai memantau jaringan. Aman dipanggil berulang. */
export function installNetworkWatch() {
  if (installed) return;
  installed = true;
  if (isNative) {
    void Network.getStatus()
      .then((s) => set(s.connected))
      .catch(() => {});
    void Network.addListener("networkStatusChange", (s) => set(s.connected)).catch(() => {});
  } else {
    window.addEventListener("online", () => set(true));
    window.addEventListener("offline", () => set(false));
  }
}

export function isOnline(): boolean {
  return online;
}

/**
 * Status terkini langsung dari sistem, untuk menggolongkan error request (offline vs jaringan).
 * Event perubahan jaringan bisa sedikit terlambat dari kegagalan fetch.
 */
export async function checkOnline(): Promise<boolean> {
  if (!isNative) return typeof navigator === "undefined" || navigator.onLine !== false;
  try {
    const s = await Network.getStatus();
    set(s.connected);
    return s.connected;
  } catch {
    return online;
  }
}

/** Callback setiap kali koneksi kembali. Mengembalikan fungsi pelepas. */
export function onReconnect(cb: () => void): () => void {
  installNetworkWatch();
  reconnectListeners.add(cb);
  return () => reconnectListeners.delete(cb);
}

const subscribe = (cb: () => void) => {
  installNetworkWatch();
  listeners.add(cb);
  return () => listeners.delete(cb);
};

export function useOnline(): boolean {
  return useSyncExternalStore(subscribe, isOnline, () => true);
}
