/* Smart Cutout AI — Magic Wand & Click Selection Tool (CIELAB) */
import { labDistance, rgbToLab } from "../ai/mask-refinement.js";

export function magicWandRemove(imageData, alphaMask, clickX, clickY, { tolerance = 32, global = false } = {}) {
  const { data, width: w, height: h } = imageData;
  const out = new Uint8ClampedArray(alphaMask);
  const sx = Math.max(0, Math.min(w - 1, Math.round(clickX)));
  const sy = Math.max(0, Math.min(h - 1, Math.round(clickY)));
  const si = (sy * w + sx) * 4;
  const target = rgbToLab(data[si], data[si + 1], data[si + 2]);
  const thresh = 5 + (tolerance / 100) * 55;

  if (global) {
    for (let p = 0, i = 0; p < w * h; p++, i += 4) {
      if (labDistance(rgbToLab(data[i], data[i + 1], data[i + 2]), target) <= thresh) out[p] = 0;
    }
    return out;
  }

  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0, tail = 0;
  const start = sy * w + sx;
  visited[start] = 1;
  queue[tail++] = start;

  while (head < tail) {
    const idx = queue[head++];
    out[idx] = 0;
    const x = idx % w;
    const y = (idx - x) / w;
    const neighbors = [
      x > 0 ? idx - 1 : -1,
      x < w - 1 ? idx + 1 : -1,
      y > 0 ? idx - w : -1,
      y < h - 1 ? idx + w : -1,
    ];
    for (const n of neighbors) {
      if (n < 0 || visited[n]) continue;
      visited[n] = 1;
      const ni = n * 4;
      if (labDistance(rgbToLab(data[ni], data[ni + 1], data[ni + 2]), target) <= thresh) {
        queue[tail++] = n;
      }
    }
  }
  return out;
}
