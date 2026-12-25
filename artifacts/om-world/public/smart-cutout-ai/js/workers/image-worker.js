/* Smart Cutout AI — Off-Thread Image Refinement Worker */
import { refineMask } from "../ai/mask-refinement.js";

self.onmessage = (event) => {
  const { id, alphaMask, width, height, feather = 0, choke = 0 } = event.data;
  try {
    const refined = refineMask(new Uint8ClampedArray(alphaMask), width, height, { feather, choke });
    self.postMessage({ id, ok: true, alphaMask: refined.buffer }, [refined.buffer]);
  } catch (err) {
    self.postMessage({ id, ok: false, error: err?.message || String(err) });
  }
};
