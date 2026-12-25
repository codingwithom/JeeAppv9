/* Smart Cutout AI v2.0 — Segmentation Quality & Benchmark Metrics */

export function computeMaskIoU(predMask, gtMask, threshold = 128) {
  let inter = 0, union = 0;
  for (let i = 0; i < predMask.length; i++) {
    const p = predMask[i] >= threshold;
    const g = gtMask[i] >= threshold;
    if (p && g) inter++;
    if (p || g) union++;
  }
  return union === 0 ? 1 : inter / union;
}

export function computeDiceScore(predMask, gtMask, threshold = 128) {
  let inter = 0, pCount = 0, gCount = 0;
  for (let i = 0; i < predMask.length; i++) {
    const p = predMask[i] >= threshold;
    const g = gtMask[i] >= threshold;
    if (p) pCount++;
    if (g) gCount++;
    if (p && g) inter++;
  }
  return pCount + gCount === 0 ? 1 : (2 * inter) / (pCount + gCount);
}

export function computeAlphaMAE(predMask, gtMask) {
  let err = 0;
  for (let i = 0; i < predMask.length; i++) {
    err += Math.abs(predMask[i] - gtMask[i]) / 255;
  }
  return predMask.length === 0 ? 0 : err / predMask.length;
}

export function computeTemporalFlicker(prevMask, currMask) {
  if (!prevMask || prevMask.length !== currMask.length) return 0;
  let diff = 0;
  for (let i = 0; i < currMask.length; i++) {
    diff += Math.abs(currMask[i] - prevMask[i]) / 255;
  }
  return diff / currMask.length;
}
