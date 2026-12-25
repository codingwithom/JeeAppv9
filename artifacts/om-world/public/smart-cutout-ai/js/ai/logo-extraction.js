/* Smart Cutout AI — Logo & Graphic Extraction Engine (Zero Download, 100% Local)
 * Preserves fine edges, original colors, thin lines, and optional negative spaces (O, A, R).
 */
import { labDistance, rgbToLab } from "./mask-refinement.js";

export function extractLogoMask(imageData, { tolerance = 32, removeInnerHoles = true } = {}) {
  const { data, width: w, height: h } = imageData;
  const total = w * h;

  // Cluster dominant border color in CIELAB space
  const counts = new Map();
  const sample = (x, y) => {
    const i = (y * w + x) * 4;
    if (data[i + 3] < 32) return;
    const k = `${Math.round(data[i] / 18)},${Math.round(data[i + 1] / 18)},${Math.round(data[i + 2] / 18)}`;
    const e = counts.get(k);
    if (e) { e.c++; e.r += data[i]; e.g += data[i + 1]; e.b += data[i + 2]; }
    else counts.set(k, { c: 1, r: data[i], g: data[i + 1], b: data[i + 2] });
  };
  const step = Math.max(1, Math.floor(Math.min(w, h) / 120));
  for (let x = 0; x < w; x += step) { sample(x, 0); sample(x, h - 1); }
  for (let y = 0; y < h; y += step) { sample(0, y); sample(w - 1, y); }
  const top = [...counts.values()].sort((a, b) => b.c - a.c).slice(0, 3);
  const bgLabs = top.length
    ? top.map((t) => rgbToLab(t.r / t.c, t.g / t.c, t.b / t.c))
    : [rgbToLab(255, 255, 255)];

  const threshold = 6 + (tolerance / 100) * 56;
  const softBand = Math.max(4, threshold * 0.3);

  const dists = new Float32Array(total);
  for (let p = 0, i = 0; p < total; p++, i += 4) {
    const lab = rgbToLab(data[i], data[i + 1], data[i + 2]);
    let minD = 999;
    for (let k = 0; k < bgLabs.length; k++) {
      const d = labDistance(lab, bgLabs[k]);
      if (d < minD) minD = d;
    }
    dists[p] = minD;
  }

  const alpha = new Uint8ClampedArray(total);
  alpha.fill(255);
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0, tail = 0;

  const push = (idx) => {
    if (visited[idx]) return;
    visited[idx] = 1;
    if (dists[idx] <= threshold + softBand) queue[tail++] = idx;
  };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + (w - 1)); }

  while (head < tail) {
    const idx = queue[head++];
    const d = dists[idx];
    alpha[idx] = d <= threshold ? 0 : Math.round(((d - threshold) / softBand) * 255);
    const x = idx % w;
    const y = (idx - x) / w;
    if (x > 0) push(idx - 1);
    if (x < w - 1) push(idx + 1);
    if (y > 0) push(idx - w);
    if (y < h - 1) push(idx + w);
  }

  if (removeInnerHoles) {
    for (let p = 0; p < total; p++) {
      if (alpha[p] === 255 && dists[p] <= threshold * 0.9) alpha[p] = 0;
    }
  }

  return alpha;
}
