/* Smart Cutout AI v2.0 — Animal Recognition + Neural Matte Isolation */
import { detectObjectsInCanvas, filterMaskByDetections } from "./object-segmentation.js";
import { runOnnxMatting } from "./onnx-engine.js";

export const ANIMAL_CLASSES = new Set([
  "bird", "cat", "dog", "horse", "sheep", "cow", "elephant", "bear", "zebra", "giraffe",
]);

export async function segmentAnimalImage(canvasEl, imageData, options) {
  const neuralModel = options.quality === "high" ? "birefnet-onnx-fp16" : "modnet-onnx-fp16";
  const matteRes = await runOnnxMatting(canvasEl, neuralModel, options);
  const { detections } = await detectObjectsInCanvas(canvasEl, options).catch(() => ({ detections: [] }));
  const animals = detections.filter((d) => ANIMAL_CLASSES.has(d.label.toLowerCase()));
  const selected = animals.length > 0 ? animals : detections;

  const alphaMask =
    selected.length > 0
      ? filterMaskByDetections(matteRes.alphaMask, imageData.width, imageData.height, selected)
      : matteRes.alphaMask;

  return {
    alphaMask,
    detections: selected,
    allDetections: detections,
    modelUsed: matteRes.modelUsed,
    diagnostics: matteRes.diagnostics,
    foundAnimal: animals.length > 0,
  };
}
