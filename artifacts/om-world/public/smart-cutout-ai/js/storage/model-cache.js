/* Smart Cutout AI — Offline Model Binary Cache (IndexedDB) */
import { idbDelete, idbGet, idbGetAll, idbPut } from "./database.js";

export async function getCachedModel(id) {
  return idbGet("models", id);
}

export async function putCachedModel(id, version, blob, byteSize) {
  return idbPut("models", {
    id,
    version,
    blob,
    byteSize,
    cachedAt: new Date().toISOString(),
  });
}

export async function listCachedModels() {
  return idbGetAll("models");
}

export async function removeCachedModel(id) {
  return idbDelete("models", id);
}

export async function clearAllCachedModels() {
  const all = await listCachedModels();
  await Promise.all(all.map((m) => removeCachedModel(m.id)));
  return all.length;
}
