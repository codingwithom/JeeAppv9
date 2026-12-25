/* Smart Cutout AI — Off-Thread AI Logo/Edge Extraction Worker */
import { extractLogoMask } from "../ai/logo-extraction.js";

self.onmessage = (event) => {
  const { id, data, width, height, tolerance = 32, removeInnerHoles = true } = event.data;
  try {
    const imageData = new ImageData(new Uint8ClampedArray(data), width, height);
    const mask = extractLogoMask(imageData, { tolerance, removeInnerHoles });
    self.postMessage({ id, ok: true, alphaMask: mask.buffer }, [mask.buffer]);
  } catch (err) {
    self.postMessage({ id, ok: false, error: err?.message || String(err) });
  }
};
