/* Smart Cutout AI v2.0 — Real ONNX Runtime Web Engine (BiRefNet + MODNet)
 * Handles:
 *  - Exact NCHW Float32 tensor preprocessing with verified model mean/std
 *  - Multiple-of-32 aspect-ratio-preserving sizing for MODNet & 1024x1024 for BiRefNet
 *  - Real WebGPU execution provider with honest fallback to WASM CPU
 *  - Automatic logit -> sigmoid probability conversion (never premature binary thresholding)
 *  - Bilinear resampling to original full resolution + O(N) Guided Filter edge recovery
 */
import { ensureModelBlob } from "../model-manager.js";
import { findModelById } from "../model-registry.js";
import { guidedFilterAlpha, resampleMaskBilinear } from "./guided-filter.js";

const ORT_WEBGPU_CDN = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.21.0/dist/ort.webgpu.min.mjs";
const ORT_WASM_CDN = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.21.0/dist/ort.wasm.min.mjs";
const ORT_WASM_DIR = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.21.0/dist/";

const ortModules = new Map();
const sessionCache = new Map();

// Learned from imgly/background-removal-js capabilities.js:
// Only enable multi-threaded WASM when SharedArrayBuffer works (COOP/COEP enabled).
// On static hosts like InfinityFree without COOP/COEP headers, forcing numThreads > 1 fails silently!
export function supportsWasmThreads() {
  try {
    if (typeof crossOriginIsolated !== "undefined" && !crossOriginIsolated) return false;
    if (typeof SharedArrayBuffer === "undefined" || typeof MessageChannel === "undefined") return false;
    new MessageChannel().port1.postMessage(new SharedArrayBuffer(1));
    return true;
  } catch {
    return false;
  }
}

export async function loadOrt(useWebGPU = false) {
  const key = useWebGPU ? "webgpu" : "wasm";
  if (ortModules.has(key)) return ortModules.get(key);
  const mod = await import(/* @vite-ignore */ (useWebGPU ? ORT_WEBGPU_CDN : ORT_WASM_CDN));
  const ort = mod.default || mod;
  if (ort.env?.wasm) {
    ort.env.wasm.wasmPaths = ORT_WASM_DIR;
    const threadsOk = supportsWasmThreads();
    ort.env.wasm.numThreads = threadsOk ? Math.min(4, Math.max(1, navigator.hardwareConcurrency || 2)) : 1;
    // Per imgly/background-removal-js: proxyToWorker is reliable on WebGPU, skip on plain WASM
    ort.env.wasm.proxy = false;
  }
  ortModules.set(key, ort);
  return ort;
}

export function computeModnetSize(srcW, srcH, shortestEdge = 512, mult = 32) {
  const scale = shortestEdge / Math.min(srcW, srcH);
  let tw = Math.max(mult, Math.round((srcW * scale) / mult) * mult);
  let th = Math.max(mult, Math.round((srcH * scale) / mult) * mult);
  // Keep working size bounded on memory-constrained devices
  const maxEdge = 1024;
  if (Math.max(tw, th) > maxEdge) {
    const cap = maxEdge / Math.max(tw, th);
    tw = Math.max(mult, Math.round((tw * cap) / mult) * mult);
    th = Math.max(mult, Math.round((th * cap) / mult) * mult);
  }
  return { w: tw, h: th };
}

export function preprocessImageToNCHW(imageData, mean, std) {
  const { data, width: w, height: h } = imageData;
  const plane = w * h;
  const tensor = new Float32Array(3 * plane);
  for (let i = 0, p = 0; i < plane; i++, p += 4) {
    tensor[i] = (data[p] / 255 - mean[0]) / std[0];
    tensor[plane + i] = (data[p + 1] / 255 - mean[1]) / std[1];
    tensor[2 * plane + i] = (data[p + 2] / 255 - mean[2]) / std[2];
  }
  return tensor;
}

export function postprocessOutputToAlpha(rawValues, outW, outH) {
  const n = outW * outH;
  // Detect whether model emitted raw logits (outside [0, 1]) vs probabilities
  let minV = Infinity;
  let maxV = -Infinity;
  const sampleStep = Math.max(1, Math.floor(n / 2048));
  for (let i = 0; i < n; i += sampleStep) {
    const v = rawValues[i];
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  const applySigmoid = minV < -0.05 || maxV > 1.05;

  const alpha = new Uint8ClampedArray(n);
  for (let i = 0; i < n; i++) {
    let v = rawValues[i];
    if (applySigmoid) v = 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, v))));
    alpha[i] = Math.round(Math.min(1, Math.max(0, v)) * 255);
  }
  return { alpha, applySigmoid, minV: +minV.toFixed(3), maxV: +maxV.toFixed(3) };
}

export async function getOnnxSession(modelId, { registry, preferredDelegate = "CPU", onProgress }) {
  const modelMeta = findModelById(registry, modelId);
  if (!modelMeta) throw new Error(`Model ${modelId} not found in registry.`);

  const cacheKey = `${modelId}:${preferredDelegate}`;
  if (sessionCache.has(cacheKey)) return sessionCache.get(cacheKey);

  const t0 = performance.now();
  const blob = await ensureModelBlob(modelMeta, onProgress);
  const bytes = new Uint8Array(await blob.arrayBuffer());

  onProgress?.({ stage: `Initializing ONNX Runtime (${preferredDelegate})...`, pct: 86 });
  const tryWebGPU = preferredDelegate === "GPU" && modelMeta.webgpuCompatible && "gpu" in navigator;
  let ort = await loadOrt(tryWebGPU);

  const baseSessionOpts = {
    graphOptimizationLevel: "all",
    executionMode: "parallel",
    enableCpuMemArena: true,
  };

  let session;
  let activeProvider = "wasm";
  if (tryWebGPU) {
    try {
      session = await ort.InferenceSession.create(bytes, {
        ...baseSessionOpts,
        executionProviders: ["webgpu"],
      });
      activeProvider = "webgpu";
    } catch {
      ort = await loadOrt(false);
      session = await ort.InferenceSession.create(bytes, {
        ...baseSessionOpts,
        executionProviders: ["wasm"],
      });
      activeProvider = "wasm (webgpu fallback)";
    }
  } else {
    session = await ort.InferenceSession.create(bytes, {
      ...baseSessionOpts,
      executionProviders: ["wasm"],
    });
  }

  const loadMs = Math.round(performance.now() - t0);
  const entry = { session, modelMeta, activeProvider, loadMs, ort };
  sessionCache.set(cacheKey, entry);
  return entry;
}

export async function runOnnxMatting(canvasEl, modelId, options) {
  const { session, modelMeta, activeProvider, loadMs, ort } = await getOnnxSession(modelId, options);
  const origW = canvasEl.width;
  const origH = canvasEl.height;

  const isBiRefNet = modelMeta.runtimeType === "onnx-birefnet";
  const target = isBiRefNet ? { w: 1024, h: 1024 } : computeModnetSize(origW, origH, 512, 32);

  // Resize input cleanly on temporary canvas (preserving aspect ratio for MODNet)
  const tmp = document.createElement("canvas");
  tmp.width = target.w;
  tmp.height = target.h;
  const tctx = tmp.getContext("2d");
  tctx.drawImage(canvasEl, 0, 0, target.w, target.h);
  const smallImg = tctx.getImageData(0, 0, target.w, target.h);

  const inputData = preprocessImageToNCHW(smallImg, modelMeta.mean, modelMeta.std);
  const inputName = session.inputNames[0];
  const tensor = new ort.Tensor("float32", inputData, [1, 3, target.h, target.w]);

  const t1 = performance.now();
  options.onProgress?.({ stage: `Running ${modelMeta.name} on ${activeProvider.toUpperCase()}...`, pct: 92 });
  const results = await session.run({ [inputName]: tensor });
  const inferenceMs = Math.round(performance.now() - t1);

  const outputName = session.outputNames[session.outputNames.length - 1];
  const outTensor = results[outputName];
  const dims = outTensor.dims;
  const outH = dims[dims.length - 2] || target.h;
  const outW = dims[dims.length - 1] || target.w;

  const { alpha: rawAlpha, applySigmoid } = postprocessOutputToAlpha(outTensor.data, outW, outH);
  // Resample softly back to ORIGINAL full resolution
  let fullAlpha = resampleMaskBilinear(rawAlpha, outW, outH, origW, origH);

  // Edge-aware Fast Guided Filter against original full-res luminance for crisp hair/fur edges
  if (options.useGuidedFilter !== false) {
    const origImg = canvasEl.getContext("2d").getImageData(0, 0, origW, origH);
    fullAlpha = guidedFilterAlpha(origImg.data, fullAlpha, origW, origH, 3, 0.0025);
  }

  return {
    alphaMask: fullAlpha,
    modelUsed: modelMeta.name,
    diagnostics: {
      modelId,
      model: modelMeta.name,
      provider: activeProvider,
      loadMs,
      inferenceMs,
      processingResolution: `${target.w}x${target.h}`,
      originalResolution: `${origW}x${origH}`,
      sigmoidApplied: applySigmoid,
    },
  };
}
