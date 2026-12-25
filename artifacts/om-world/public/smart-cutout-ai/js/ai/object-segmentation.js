/* Smart Cutout AI v2.0 — Object Detection + Neural Foreground Mask Isolation
 * Fixes v1 defect: combines EfficientDet-Lite0 detections with a real neural matte
 * (BiRefNet / MODNet ONNX) instead of flat-color border flood-fill!
 */
import { ensureModelBlob } from "../model-manager.js";
import { findModelById } from "../model-registry.js";

const WASM_CDN = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm";
const ESM_CDN = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304";
let detectorCache = null;

export async function getObjectDetector({ registry, delegate = "CPU", onProgress }) {
  if (detectorCache) return detectorCache;
  const modelMeta = findModelById(registry, "mediapipe-efficientdet-lite0");
  const blob = await ensureModelBlob(modelMeta, onProgress);
  const modelBytes = new Uint8Array(await blob.arrayBuffer());

  onProgress?.({ stage: `Initializing ${modelMeta.name}...`, pct: 85 });
  const { FilesetResolver, ObjectDetector } = await import(/* @vite-ignore */ ESM_CDN);
  const vision = await FilesetResolver.forVisionTasks(WASM_CDN);

  let detector;
  try {
    detector = await ObjectDetector.createFromOptions(vision, {
      baseOptions: { modelAssetBuffer: modelBytes, delegate: delegate === "GPU" ? "GPU" : "CPU" },
      scoreThreshold: 0.3,
      runningMode: "IMAGE",
    });
  } catch {
    detector = await ObjectDetector.createFromOptions(vision, {
      baseOptions: { modelAssetBuffer: modelBytes, delegate: "CPU" },
      scoreThreshold: 0.3,
      runningMode: "IMAGE",
    });
  }
  detectorCache = { detector, modelMeta };
  return detectorCache;
}

export async function detectObjectsInCanvas(canvasEl, options) {
  const { detector, modelMeta } = await getObjectDetector(options);
  const res = detector.detect(canvasEl);
  const detections = (res.detections || []).map((d, idx) => ({
    id: `det_${idx}`,
    label: d.categories?.[0]?.categoryName || "object",
    score: +(d.categories?.[0]?.score || 0).toFixed(2),
    bbox: d.boundingBox || { originX: 0, originY: 0, width: canvasEl.width, height: canvasEl.height },
  }));
  return { detections, modelUsed: modelMeta.name };
}

/**
 * Intersect a real neural foreground alpha mask with selected detection bounding boxes.
 * Preserves soft hair/fur alpha probabilities inside the selected subject regions.
 */
export function filterMaskByDetections(neuralMask, width, height, detections) {
  if (!detections || detections.length === 0) return new Uint8ClampedArray(neuralMask);
  const out = new Uint8ClampedArray(width * height);
  for (const det of detections) {
    const padX = det.bbox.width * 0.1;
    const padY = det.bbox.height * 0.1;
    const x0 = Math.max(0, Math.floor(det.bbox.originX - padX));
    const y0 = Math.max(0, Math.floor(det.bbox.originY - padY));
    const x1 = Math.min(width - 1, Math.ceil(det.bbox.originX + det.bbox.width + padX));
    const y1 = Math.min(height - 1, Math.ceil(det.bbox.originY + det.bbox.height + padY));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const idx = y * width + x;
        out[idx] = Math.max(out[idx], neuralMask[idx]);
      }
    }
  }
  return out;
}
