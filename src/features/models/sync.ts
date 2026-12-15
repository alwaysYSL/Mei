import { listModels } from "../../core/api/client";
import { saveSyncedModels } from "../../core/db/repositories/providers";
import type { Provider } from "../../core/db/types";
import { readApiKey } from "../../core/platform/secrets";
import { mapModels } from "./mappers";

/** Mengambil daftar model dari gateway lalu menyimpannya (blueprint 4.E). */
export async function syncModels(provider: Provider) {
  const key = await readApiKey(provider.id);
  const raw = await listModels(provider.baseUrl, key.status === "ok" ? key.value : undefined);
  const models = mapModels(provider.preset, raw, provider.id);
  return saveSyncedModels(provider.id, models);
}
