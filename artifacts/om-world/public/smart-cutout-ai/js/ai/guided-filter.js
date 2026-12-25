/* Smart Cutout AI v2.0 — Fast O(N) Guided Filter & Bilinear Resampler
 * Refines soft probability alpha mattes against the ORIGINAL full-resolution image luminance
 * to restore crisp hair, fur, and clothing boundaries without halos or blocky upscale artifacts.
 */

export function resampleMaskBilinear(src, srcW, srcH, dstW, dstH) {
  if (srcW === dstW && srcH === dstH) return new Uint8ClampedArray(src);
  const dst = new Uint8ClampedArray(dstW * dstH);
  const xScale = srcW > 1 ? (srcW - 1) / Math.max(1, dstW - 1) : 0;
  const yScale = srcH > 1 ? (srcH - 1) / Math.max(1, dstH - 1) : 0;

  for (let y = 0; y < dstH; y++) {
    const sy = y * yScale;
    const y0 = Math.floor(sy);
    const y1 = Math.min(srcH - 1, y0 + 1);
    const fy = sy - y0;
    const row0 = y0 * srcW;
    const row1 = y1 * srcW;
    const dstRow = y * dstW;

    for (let x = 0; x < dstW; x++) {
      const sx = x * xScale;
      const x0 = Math.floor(sx);
      const x1 = Math.min(srcW - 1, x0 + 1);
      const fx = sx - x0;

      const v00 = src[row0 + x0];
      const v10 = src[row0 + x1];
      const v01 = src[row1 + x0];
      const v11 = src[row1 + x1];

      const top = v00 + (v10 - v00) * fx;
      const bot = v01 + (v11 - v01) * fx;
      dst[dstRow + x] = Math.round(top + (bot - top) * fy);
    }
  }
  return dst;
}

function boxMean(src, w, h, r) {
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  const win = 2 * r + 1;

  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    for (let x = -r; x <= r; x++) sum += src[row + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = sum / win;
      sum += src[row + Math.min(w - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let y = -r; y <= r; y++) sum += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = sum / win;
      sum += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
  return out;
}

/**
 * He et al. Guided Filter using original RGB luminance I as guidance for alpha mask p.
 * Runs in linear O(W*H) time regardless of radius.
 */
export function guidedFilterAlpha(rgbaData, alphaMask, w, h, radius = 3, eps = 0.002) {
  const n = w * h;
  const I = new Float32Array(n);
  const p = new Float32Array(n);
  const II = new Float32Array(n);
  const Ip = new Float32Array(n);

  for (let i = 0, c = 0; i < n; i++, c += 4) {
    const lum = (rgbaData[c] * 0.299 + rgbaData[c + 1] * 0.587 + rgbaData[c + 2] * 0.114) / 255;
    const al = alphaMask[i] / 255;
    I[i] = lum;
    p[i] = al;
    II[i] = lum * lum;
    Ip[i] = lum * al;
  }

  const meanI = boxMean(I, w, h, radius);
  const meanP = boxMean(p, w, h, radius);
  const meanII = boxMean(II, w, h, radius);
  const meanIp = boxMean(Ip, w, h, radius);

  const a = new Float32Array(n);
  const b = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const covIp = meanIp[i] - meanI[i] * meanP[i];
    const varI = Math.max(0, meanII[i] - meanI[i] * meanI[i]);
    const ai = covIp / (varI + eps);
    a[i] = ai;
    b[i] = meanP[i] - ai * meanI[i];
  }

  const meanA = boxMean(a, w, h, radius);
  const meanB = boxMean(b, w, h, radius);

  const out = new Uint8ClampedArray(n);
  for (let i = 0; i < n; i++) {
    const q = meanA[i] * I[i] + meanB[i];
    out[i] = Math.round(Math.min(1, Math.max(0, q)) * 255);
  }
  return out;
}
