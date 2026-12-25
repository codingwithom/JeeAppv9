/* Smart Cutout AI v2.0 — Human Segmentation (Fixed Mask Resampling + Guided Filter)
 * Uses MediaPipe ImageSegmenter properly resampling from masks[0].width × masks[0].height
 * to canvas.width × canvas.height (fixes the v1 stride/dimension mismatch bug!).
 */
import { ensureModelBlob } from "../model-manager.js";
import { findModelById } from "../model-registry.js";
import { guidedFilterAlpha, resampleMaskBilinear } from "./guided-filter.js";

const WASM_CDN = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm";
const ESM_CDN = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304";
const segmenterCache = new Map();

export async function getHumanSegmenter({ registry, delegate = "CPU", onProgress }) {
  const modelId = "mediapipe-selfie-multiclass";
  const cacheKey = `${modelId}:${delegate}`;
  if (segmenterCache.has(cacheKey)) return segmenterCache.get(cacheKey);

  const modelMeta = findModelById(registry, modelId);
  if (!modelMeta) throw new Error(`Model ${modelId} missing from registry`);

  const blob = await ensureModelBlob(modelMeta, onProgress);
  const modelBytes = new Uint8Array(await blob.arrayBuffer());

  onProgress?.({ stage: `Initializing ${modelMeta.name} (${delegate})...`, pct: 85 });
  const { FilesetResolver, ImageSegmenter } = await import(/* @vite-ignore */ ESM_CDN);
  const vision = await FilesetResolver.forVisionTasks(WASM_CDN);

  let segmenter;
  let actualProvider = delegate === "GPU" ? "webgpu" : "wasm";
  try {
    segmenter = await ImageSegmenter.createFromOptions(vision, {
      baseOptions: { modelAssetBuffer: modelBytes, delegate: delegate === "GPU" ? "GPU" : "CPU" },
      runningMode: "IMAGE",
      outputCategoryMask: false,
      outputConfidenceMasks: true,
    });
  } catch {
    segmenter = await ImageSegmenter.createFromOptions(vision, {
      baseOptions: { modelAssetBuffer: modelBytes, delegate: "CPU" },
      runningMode: "IMAGE",
      outputCategoryMask: false,
      outputConfidenceMasks: true,
    });
    actualProvider = "wasm (fallback)";
  }

  const entry = { segmenter, modelMeta, actualProvider };
  segmenterCache.set(cacheKey, entry);
  return entry;
}

export async function segmentHumanImage(canvasEl, options) {
  const t0 = performance.now();
  const { segmenter, modelMeta, actualProvider } = await getHumanSegmenter(options);
  const result = segmenter.segment(canvasEl);
  const inferenceMs = Math.round(performance.now() - t0);
  const dstW = canvasEl.width;
  const dstH = canvasEl.height;

  const masks = result.confidenceMasks;
  if (!masks || masks.length === 0) {
    const full = new Uint8ClampedArray(dstW * dstH).fill(255);
    return { alphaMask: full, modelUsed: modelMeta.name };
  }

  // CRITICAL v2 FIX: read ACTUAL mask width/height and bilinearly resample!
  const bgMask = masks[0];
  const srcW = bgMask.width;
  const srcH = bgMask.height;
  const bgData = bgMask.getAsFloat32Array();
  const smallAlpha = new Uint8ClampedArray(srcW * srcH);

  if (masks.length === 1) {
    for (let i = 0; i < srcW * srcH; i++) {
      smallAlpha[i] = Math.round(Math.min(1, Math.max(0, bgData[i])) * 255);
    }
  } else {
    for (let i = 0; i < srcW * srcH; i++) {
      smallAlpha[i] = Math.round((1 - Math.min(1, Math.max(0, bgData[i]))) * 255);
    }
  }
  masks.forEach((m) => m.close?.());

  let alpha = resampleMaskBilinear(smallAlpha, srcW, srcH, dstW, dstH);
  const origImg = canvasEl.getContext("2d").getImageData(0, 0, dstW, dstH);
  alpha = guidedFilterAlpha(origImg.data, alpha, dstW, dstH, 3, 0.0025);

  return {
    alphaMask: alpha,
    modelUsed: modelMeta.name,
    diagnostics: {
      modelId: modelMeta.id,
      model: modelMeta.name,
      provider: actualProvider,
      inferenceMs,
      processingResolution: `${srcW}x${srcH}`,
      originalResolution: `${dstW}x${dstH}`,
    },
  };
}
