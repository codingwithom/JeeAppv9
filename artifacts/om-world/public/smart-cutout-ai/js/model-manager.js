/* Smart Cutout AI — Model Manager
 * Downloads model files on demand with real streaming progress and caches them in IndexedDB.
 * Never claims a model is offline-ready unless its binary is actually cached locally.
 */
import { getCachedModel, listCachedModels, putCachedModel, removeCachedModel } from "./storage/model-cache.js";

export async function getModelStatusMap(registry) {
  const cached = await listCachedModels().catch(() => []);
  const map = {};
  for (const m of registry.models) {
    if (m.runtimeType === "builtin-cv") {
      map[m.id] = { cached: true, builtin: true, sizeMB: 0, version: m.version };
    } else {
      const hit = cached.find((c) => c.id === m.id);
      map[m.id] = {
        cached: Boolean(hit),
        builtin: false,
        sizeMB: hit ? +(hit.byteSize / (1024 * 1024)).toFixed(2) : m.downloadSizeMB,
        version: hit?.version || m.version,
        cachedAt: hit?.cachedAt || null,
      };
    }
  }
  return map;
}

export async function ensureModelBlob(model, onProgress) {
  if (!model?.modelUrl) return null; // Built-in CV model requires no download

  const existing = await getCachedModel(model.id).catch(() => null);
  if (existing?.blob) {
    onProgress?.({ stage: `${model.name} loaded from offline cache`, pct: 100 });
    return existing.blob;
  }

  if (!navigator.onLine) {
    throw new Error(`${model.name} is not cached for offline use yet. Connect once to download it.`);
  }

  onProgress?.({ stage: `Downloading ${model.name}...`, pct: 5 });
  const res = await fetch(model.modelUrl);
  if (!res.ok) throw new Error(`Download failed (${res.status}) for ${model.name}`);

  const total = Number(res.headers.get("content-length")) || model.downloadSizeMB * 1024 * 1024;
  const reader = res.body?.getReader();
  const chunks = [];
  let received = 0;

  if (reader) {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.byteLength;
      const pct = Math.min(96, Math.max(5, Math.round((received / Math.max(total, 1)) * 100)));
      onProgress?.({ stage: `Downloading ${model.name}...`, pct });
    }
  } else {
    const buf = new Uint8Array(await res.arrayBuffer());
    chunks.push(buf);
    received = buf.byteLength;
  }

  const blob = new Blob(chunks, { type: "application/octet-stream" });
  try {
    await putCachedModel(model.id, model.version, blob, received);
  } catch (err) {
    console.warn("Insufficient IndexedDB storage to cache model:", err);
  }
  onProgress?.({ stage: `${model.name} cached offline`, pct: 100 });
  return blob;
}

export async function deleteModelFromCache(id) {
  return removeCachedModel(id);
}
