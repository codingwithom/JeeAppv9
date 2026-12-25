/* Smart Cutout AI v2.0 — Temporally Consistent Video Background Removal Engine
 * Uses MODNet ONNX (Apache-2.0) + Fast Guided Filter + Temporal EMA smoothing + Scene-Cut Reset.
 * Reports REAL provider, inference latency, FPS, and temporal flicker metric.
 * Never silently falls back to a flat-color flood fill on human video!
 */
import { TemporalMaskSmoother } from "./temporal-smoothing.js";
import { attachOriginalAudioIfSupported } from "./audio-preservation.js";
import { createVideoRecorder } from "./video-encoder.js";
import { processVideoFrame } from "./frame-processor.js";
import { runOnnxMatting } from "../ai/onnx-engine.js";
import { segmentHumanImage } from "../ai/human-segmentation.js";
import { computeTemporalFlicker } from "../ai/metrics.js";

export async function runVideoCutout({
  videoMeta,
  outCanvas,
  startTime = 0,
  endTime,
  fps = 12,
  quality = "balanced",
  background = { type: "transparent" },
  preserveAudio = true,
  smoothingAlpha = 0.6,
  preferredDelegate = "CPU",
  registry,
  signal,
  onProgress,
}) {
  const video = videoMeta.element;
  const end = Math.min(videoMeta.duration, endTime ?? videoMeta.duration);
  const totalFrames = Math.max(1, Math.floor((end - startTime) * fps));
  const modelId = quality === "high" ? "modnet-onnx-fp16" : "modnet-onnx-q8";

  const workCanvas = document.createElement("canvas");
  workCanvas.width = videoMeta.width;
  workCanvas.height = videoMeta.height;
  const workCtx = workCanvas.getContext("2d");

  const smoother = new TemporalMaskSmoother({ alpha: smoothingAlpha, sceneChangeThreshold: 38 });
  smoother.reset();

  const stream = outCanvas.captureStream(fps);
  const { stream: finalStream, audioPreserved } = attachOriginalAudioIfSupported(video, stream, { preserveAudio });
  const { recorder, mimeType, stopAndGetBlob } = createVideoRecorder(finalStream, {
    preferAlpha: background.type === "transparent",
  });

  recorder.start();
  let engineMode = "onnx-modnet";
  let providerUsed = "wasm";
  let modelUsed = modelId;
  let totalInferMs = 0;
  let prevSmoothed = null;
  let flickerSum = 0;
  let sceneCuts = 0;
  let framesDone = 0;

  try {
    for (let i = 0; i < totalFrames; i++) {
      if (signal?.aborted) break;
      const t = Math.min(end, startTime + i / fps);
      video.currentTime = t;
      await new Promise((resolve) => {
        const onSeek = () => { video.removeEventListener("seeked", onSeek); resolve(); };
        video.addEventListener("seeked", onSeek, { once: true });
      });

      workCtx.drawImage(video, 0, 0, workCanvas.width, workCanvas.height);
      const rawFrame = workCtx.getImageData(0, 0, workCanvas.width, workCanvas.height);

      let frameMask;
      const fStart = performance.now();
      if (engineMode === "onnx-modnet") {
        try {
          const res = await runOnnxMatting(workCanvas, modelId, {
            registry,
            preferredDelegate,
            useGuidedFilter: quality !== "fast",
          });
          frameMask = res.alphaMask;
          modelUsed = res.modelUsed;
          providerUsed = res.diagnostics.provider;
        } catch {
          // Honest local fallback to MediaPipe Multiclass (fixed mask resampling!)
          engineMode = "mediapipe";
          const mp = await segmentHumanImage(workCanvas, { registry, delegate: preferredDelegate });
          frameMask = mp.alphaMask;
          modelUsed = `${mp.modelUsed} (fallback)`;
          providerUsed = mp.diagnostics.provider;
        }
      } else {
        const mp = await segmentHumanImage(workCanvas, { registry, delegate: preferredDelegate });
        frameMask = mp.alphaMask;
        modelUsed = `${mp.modelUsed} (fallback)`;
        providerUsed = mp.diagnostics.provider;
      }
      totalInferMs += performance.now() - fStart;

      const smoothedRes = smoother.smooth(frameMask, rawFrame.data);
      if (smoothedRes.sceneCut) sceneCuts++;
      if (prevSmoothed) flickerSum += computeTemporalFlicker(prevSmoothed, smoothedRes.mask);
      prevSmoothed = smoothedRes.mask;

      processVideoFrame({
        srcCanvas: workCanvas,
        outCanvas,
        alphaMask: smoothedRes.mask,
        background,
        feather: 0,
      });

      framesDone++;
      const avgMs = Math.round(totalInferMs / framesDone);
      onProgress?.({
        stage: `Frame ${framesDone}/${totalFrames} • ${modelUsed} (${providerUsed}) • ${avgMs}ms/frame`,
        pct: Math.min(99, Math.round((framesDone / totalFrames) * 100)),
        framesDone,
        totalFrames,
        avgMs,
      });
    }
  } finally {
    const blob = await stopAndGetBlob();
    const avgMs = framesDone > 0 ? Math.round(totalInferMs / framesDone) : 0;
    const avgFlicker = framesDone > 1 ? +(flickerSum / (framesDone - 1)).toFixed(4) : 0;
    onProgress?.({ stage: "Export complete", pct: 100, framesDone, totalFrames });
    return {
      blob,
      mimeType,
      framesDone,
      audioPreserved,
      modelUsed,
      providerUsed,
      avgMs,
      avgFlicker,
      sceneCuts,
    };
  }
}
