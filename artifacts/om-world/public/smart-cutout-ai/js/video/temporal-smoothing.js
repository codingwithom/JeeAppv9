/* Smart Cutout AI — Temporal Mask Smoothing (EMA + Scene-Change Reset)
 * Eliminates flickering edges and mask jumping between consecutive video frames.
 */

export class TemporalMaskSmoother {
  constructor({ alpha = 0.65, sceneChangeThreshold = 42 } = {}) {
    this.alpha = alpha; // weight on current frame (0..1)
    this.sceneChangeThreshold = sceneChangeThreshold;
    this.prevMask = null;
    this.prevLumaMean = null;
  }

  reset() {
    this.prevMask = null;
    this.prevLumaMean = null;
  }

  computeLumaMean(rgbaData) {
    let sum = 0;
    const step = Math.max(16, Math.floor(rgbaData.length / 2048) * 4);
    let n = 0;
    for (let i = 0; i < rgbaData.length; i += step) {
      sum += rgbaData[i] * 0.299 + rgbaData[i + 1] * 0.587 + rgbaData[i + 2] * 0.114;
      n++;
    }
    return n > 0 ? sum / n : 0;
  }

  smooth(currentMask, rgbaData) {
    const luma = rgbaData ? this.computeLumaMean(rgbaData) : null;
    const sceneCut =
      this.prevLumaMean !== null &&
      luma !== null &&
      Math.abs(luma - this.prevLumaMean) > this.sceneChangeThreshold;

    if (!this.prevMask || this.prevMask.length !== currentMask.length || sceneCut) {
      this.prevMask = new Float32Array(currentMask);
      this.prevLumaMean = luma;
      return { mask: new Uint8ClampedArray(currentMask), sceneCut };
    }

    const out = new Uint8ClampedArray(currentMask.length);
    const a = this.alpha;
    const inv = 1 - a;
    for (let i = 0; i < currentMask.length; i++) {
      const blended = currentMask[i] * a + this.prevMask[i] * inv;
      this.prevMask[i] = blended;
      out[i] = Math.round(blended);
    }
    this.prevLumaMean = luma;
    return { mask: out, sceneCut: false };
  }
}
