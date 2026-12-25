/* Smart Cutout AI — Real Hardware & Browser Capability Detection
 * Never fabricates exact free VRAM when the browser does not expose it.
 */

export async function detectHardware() {
  const report = {
    webgpuAvailable: false,
    gpuAdapterName: "Not exposed / unavailable",
    wasmSupported: typeof WebAssembly === "object",
    wasmThreadsSupported: Boolean(typeof crossOriginIsolated !== "undefined" && crossOriginIsolated && typeof SharedArrayBuffer !== "undefined"),
    offscreenCanvas: typeof OffscreenCanvas !== "undefined",
    webCodecsVideo: typeof VideoDecoder !== "undefined" && typeof VideoEncoder !== "undefined",
    mediaRecorderWebmAlpha: false,
    mediaRecorderWebm: false,
    mediaRecorderMp4: false,
    opfsSupported: Boolean(navigator.storage && typeof navigator.storage.getDirectory === "function"),
    cpuCores: navigator.hardwareConcurrency || null,
    deviceMemoryGB: navigator.deviceMemory || null, // approximate GB if exposed
    storageQuotaMB: null,
    storageUsageMB: null,
    recommendedMode: "cpu",
    browserOnline: navigator.onLine,
  };

  // WebGPU adapter check
  if (typeof navigator !== "undefined" && "gpu" in navigator && navigator.gpu) {
    try {
      const adapter = await navigator.gpu.requestAdapter();
      if (adapter) {
        report.webgpuAvailable = true;
        report.recommendedMode = "gpu";
        const info = adapter.info || (typeof adapter.requestAdapterInfo === "function" ? await adapter.requestAdapterInfo().catch(() => null) : null);
        if (info) {
          report.gpuAdapterName = [info.vendor, info.architecture, info.description].filter(Boolean).join(" • ") || "WebGPU Adapter";
        } else {
          report.gpuAdapterName = "WebGPU Adapter (details restricted by browser)";
        }
      }
    } catch {
      report.webgpuAvailable = false;
    }
  }

  // MediaRecorder codec support check
  if (typeof MediaRecorder !== "undefined" && typeof MediaRecorder.isTypeSupported === "function") {
    report.mediaRecorderWebmAlpha = MediaRecorder.isTypeSupported("video/webm;codecs=vp9");
    report.mediaRecorderWebm = MediaRecorder.isTypeSupported("video/webm;codecs=vp8") || MediaRecorder.isTypeSupported("video/webm");
    report.mediaRecorderMp4 = MediaRecorder.isTypeSupported("video/mp4");
  }

  // Storage estimate
  if (navigator.storage && typeof navigator.storage.estimate === "function") {
    try {
      const est = await navigator.storage.estimate();
      if (typeof est.quota === "number") report.storageQuotaMB = Math.round(est.quota / (1024 * 1024));
      if (typeof est.usage === "number") report.storageUsageMB = Math.round(est.usage / (1024 * 1024));
    } catch {
      // Ignore restricted environments
    }
  }

  return report;
}

export function resolveExecutionDelegate(preferredMode, hardware) {
  if (preferredMode === "gpu" && hardware?.webgpuAvailable) return "GPU";
  if (preferredMode === "cpu") return "CPU";
  return hardware?.webgpuAvailable ? "GPU" : "CPU";
}
