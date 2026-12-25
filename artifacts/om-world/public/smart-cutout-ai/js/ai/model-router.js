/* Smart Cutout AI v2.0 — Intelligent Multi-Model Router
 * Routes each task to the strongest compatible LOCAL browser model:
 *  - Human (Fast/Balanced): MODNet ONNX (Q8 / FP16, Apache-2.0) -> fallback MediaPipe Multiclass (fixed)
 *  - Human (High / Ultra):  BiRefNet ONNX (FP16, MIT) -> fallback MODNet FP16
 *  - Animal / Object:       BiRefNet / MODNet neural matte + EfficientDet-Lite0 box filtering
 *  - Logo / Graphics:       Built-in CIELAB Edge & Negative-Space Extractor (zero download)
 */
import { resolveExecutionDelegate } from "../hardware-detection.js";
import { runOnnxMatting } from "./onnx-engine.js";
import { segmentHumanImage } from "./human-segmentation.js";
import { detectObjectsInCanvas, filterMaskByDetections } from "./object-segmentation.js";
import { segmentAnimalImage } from "./animal-segmentation.js";
import { extractLogoMask } from "./logo-extraction.js";
import { refineMask } from "./mask-refinement.js";

export function chooseRoute({ subject, mediaType = "image", quality = "balanced", preferredMode = "auto", hardware }) {
  const delegate = resolveExecutionDelegate(preferredMode, hardware);
  if (subject === "logo") {
    return { engine: "logo-cv", delegate: "CPU", modelId: "logo-cielab-edge-engine", modelName: "CIELAB Edge & Negative-Space Extractor", reason: "Flat graphic / logo extraction" };
  }
  if (mediaType === "video") {
    const modelId = quality === "high" ? "modnet-onnx-fp16" : "modnet-onnx-q8";
    return { engine: "onnx-video", delegate, modelId, modelName: modelId, reason: "Temporal MODNet ONNX matting + EMA stabilization" };
  }
  if (subject === "animal") {
    const modelId = quality === "high" ? "birefnet-onnx-fp16" : "modnet-onnx-fp16";
    return { engine: "animal", delegate, modelId, modelName: modelId, reason: "Animal detection + neural matte isolation" };
  }
  if (subject === "object") {
    const modelId = quality === "high" ? "birefnet-onnx-fp16" : "modnet-onnx-fp16";
    return { engine: "object", delegate, modelId, modelName: modelId, reason: "Universal object detection + neural foreground matte" };
  }
  // Human / default
  const modelId = quality === "high" ? "birefnet-onnx-fp16" : quality === "fast" ? "modnet-onnx-q8" : "modnet-onnx-fp16";
  return { engine: "human", delegate, modelId, modelName: modelId, reason: quality === "high" ? "BiRefNet Ultra-HQ hair & edge matting" : "MODNet ONNX portrait & hair matting" };
}

export async function runImageSegmentation({
  canvasEl,
  imageData,
  subject = "human",
  prompt = "",
  quality = "balanced",
  tolerance = 34,
  removeInnerHoles = false,
  feather = 0,
  choke = 0,
  preferredMode = "auto",
  hardware,
  registry,
  onProgress,
}) {
  const route = chooseRoute({ subject, mediaType: "image", quality, preferredMode, hardware });
  let rawMask;
  let detections = [];
  let modelUsed = route.modelName;
  let note = route.reason;
  let diagnostics = null;

  if (route.engine === "logo-cv") {
    onProgress?.({ stage: "Extracting logo & preserving fine edges...", pct: 45 });
    rawMask = extractLogoMask(imageData, { tolerance, removeInnerHoles });
    diagnostics = {
      model: route.modelName,
      provider: "cpu (built-in)",
      processingResolution: `${imageData.width}x${imageData.height}`,
      originalResolution: `${imageData.width}x${imageData.height}`,
    };
  } else if (route.engine === "human") {
    try {
      const res = await runOnnxMatting(canvasEl, route.modelId, {
        registry,
        preferredDelegate: route.delegate,
        onProgress,
      });
      rawMask = res.alphaMask;
      modelUsed = res.modelUsed;
      diagnostics = res.diagnostics;
    } catch (onnxErr) {
      // Honest local fallback to MediaPipe Multiclass (fixed mask resampling!)
      const mp = await segmentHumanImage(canvasEl, { registry, delegate: route.delegate, onProgress });
      rawMask = mp.alphaMask;
      modelUsed = `${mp.modelUsed} (fallback)`;
      note = `Fallback used (${onnxErr?.message || "ONNX unavailable"}).`;
      diagnostics = mp.diagnostics;
    }
  } else if (route.engine === "animal") {
    const res = await segmentAnimalImage(canvasEl, imageData, {
      registry,
      preferredDelegate: route.delegate,
      quality,
      onProgress,
    });
    rawMask = res.alphaMask;
    detections = res.detections;
    modelUsed = res.modelUsed;
    diagnostics = res.diagnostics;
    note = res.foundAnimal ? `Animal detected: ${detections.map((d) => d.label).join(", ")}` : "Segmented main foreground subject with neural matte.";
  } else {
    const matteRes = await runOnnxMatting(canvasEl, route.modelId, {
      registry,
      preferredDelegate: route.delegate,
      onProgress,
    });
    const detRes = await detectObjectsInCanvas(canvasEl, { registry, delegate: route.delegate, onProgress }).catch(() => ({ detections: [] }));
    detections = detRes.detections;
    const p = prompt.trim().toLowerCase();
    const matched = p ? detections.filter((d) => d.label.toLowerCase().includes(p)) : detections;
    rawMask = matched.length > 0 ? filterMaskByDetections(matteRes.alphaMask, imageData.width, imageData.height, matched) : matteRes.alphaMask;
    modelUsed = matteRes.modelUsed;
    diagnostics = matteRes.diagnostics;
    if (p && matched.length === 0) {
      note = `Prompt "${prompt}" did not match COCO boxes (${detections.map((d) => d.label).join(", ") || "none"}). Kept full neural foreground matte.`;
    }
  }

  const alphaMask = refineMask(rawMask, imageData.width, imageData.height, { feather, choke });
  return { rawMask, alphaMask, detections, modelUsed, delegate: route.delegate, note, diagnostics };
}
