import { SecureStoragePlugin } from "capacitor-secure-storage-plugin";
import { isNative } from ".";

// Penyimpanan API key (docs/BLUEPRINT.md 11.A).
// Android: Keystore lewat capacitor-secure-storage-plugin (terbukti di Phase 0).
// Browser (development): hanya di memori, hilang saat reload.
//
// Key tidak pernah disimpan di state global, log, atau pesan error.

const memory = new Map<string, string>();
const keyName = (providerId: string) => `provider:${providerId}:apiKey`;

export type SecretRead = { status: "ok"; value: string } | { status: "missing" } | { status: "unreadable"; error: string };

export async function saveApiKey(providerId: string, apiKey: string): Promise<void> {
  if (!isNative) {
    memory.set(keyName(providerId), apiKey);
    return;
  }
  await SecureStoragePlugin.set({ key: keyName(providerId), value: apiKey });
}

/**
 * Membaca API key tepat sebelum request dikirim.
 * "missing" berarti belum pernah disimpan, "unreadable" berarti ada tetapi gagal didekripsi
 * (misalnya setelah restore). Keduanya ditangani UI dengan meminta key dimasukkan ulang.
 */
export async function readApiKey(providerId: string): Promise<SecretRead> {
  if (!isNative) {
    const v = memory.get(keyName(providerId));
    return v ? { status: "ok", value: v } : { status: "missing" };
  }
  try {
    const { value } = await SecureStoragePlugin.get({ key: keyName(providerId) });
    return { status: "ok", value };
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    if (/does not exist/i.test(msg)) return { status: "missing" };
    return { status: "unreadable", error: msg };
  }
}

export async function deleteApiKey(providerId: string): Promise<void> {
  if (!isNative) {
    memory.delete(keyName(providerId));
    return;
  }
  try {
    await SecureStoragePlugin.remove({ key: keyName(providerId) });
  } catch {
    // Tidak ada key untuk dihapus.
  }
}

/** Untuk "Hapus semua data". */
export async function clearAllSecrets(): Promise<void> {
  memory.clear();
  if (isNative) await SecureStoragePlugin.clear();
}

/** Tampilan tersamar, misalnya `sk-…a1b2`. */
export function maskKey(apiKey: string): string {
  if (apiKey.length <= 8) return "••••";
  return `${apiKey.slice(0, 3)}…${apiKey.slice(-4)}`;
}
