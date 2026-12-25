/* Smart Cutout AI — Off-Thread Video Temporal Smoothing Worker */
import { TemporalMaskSmoother } from "../video/temporal-smoothing.js";

const smoother = new TemporalMaskSmoother({ alpha: 0.62 });

self.onmessage = (event) => {
  const { id, action, mask, rgbaData } = event.data;
  if (action === "reset") {
    smoother.reset();
    self.postMessage({ id, ok: true });
    return;
  }
  const result = smoother.smooth(new Uint8ClampedArray(mask), rgbaData ? new Uint8ClampedArray(rgbaData) : null);
  self.postMessage({ id, ok: true, mask: result.mask.buffer, sceneCut: result.sceneCut }, [result.mask.buffer]);
};
