import { ApiError, listModels } from "../../core/api/client";
import { saveSyncedModels } from "../../core/db/repositories/providers";
import type { Provider } from "../../core/db/types";
import { readApiKey } from "../../core/platform/secrets";
import { mapModels } from "./mappers";

/** Mengambil daftar model dari gateway lalu menyimpannya (blueprint 4.E). */
export async function syncModels(provider: Provider) {
  const key = await readApiKey(provider.id);
  const raw = await listModels(provider.baseUrl, key.status === "ok" ? key.value : undefined);
  const list = Array.isArray(raw) ? raw : (raw as { data?: unknown } | null)?.data;
  // Format tak dikenal atau daftar kosong tidak boleh membuat semua model ditandai "tidak tersedia".
  if (!Array.isArray(list)) throw new ApiError({ code: "server", message: "Format daftar model tidak dikenali." });
  const models = mapModels(provider.preset, raw, provider.id);
  if (models.length === 0) throw new ApiError({ code: "server", message: `${provider.name} mengembalikan daftar model kosong.` });
  return saveSyncedModels(provider.id, models);
}
