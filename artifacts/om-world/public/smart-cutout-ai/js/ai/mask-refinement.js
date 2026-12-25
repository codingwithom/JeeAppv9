/* Smart Cutout AI — Perceptual CIELAB & Mask Refinement Utilities */

export function rgbToLab(r, g, b) {
  let rn = r / 255;
  let gn = g / 255;
  let bn = b / 255;
  rn = rn > 0.04045 ? Math.pow((rn + 0.055) / 1.055, 2.4) : rn / 12.92;
  gn = gn > 0.04045 ? Math.pow((gn + 0.055) / 1.055, 2.4) : gn / 12.92;
  bn = bn > 0.04045 ? Math.pow((bn + 0.055) / 1.055, 2.4) : bn / 12.92;

  const x = (rn * 0.4124564 + gn * 0.3575761 + bn * 0.1804375) / 0.95047;
  const y = rn * 0.2126729 + gn * 0.7151522 + bn * 0.072175;
  const z = (rn * 0.0193339 + gn * 0.119192 + bn * 0.9503041) / 1.08883;
  const f = (v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

export function labDistance(a, b) {
  const dl = a[0] - b[0];
  const da = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(dl * dl + da * da + db * db);
}

export function chokeAlpha(alpha, width, height, choke = 0) {
  const steps = Math.round(Math.abs(choke));
  if (steps === 0) return new Uint8ClampedArray(alpha);
  const erode = choke > 0;
  let cur = new Uint8ClampedArray(alpha);
  for (let s = 0; s < steps; s++) {
    const next = new Uint8ClampedArray(width * height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = y * width + x;
        let val = cur[idx];
        for (let dy = -1; dy <= 1; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= height) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            if (nx < 0 || nx >= width) continue;
            const nv = cur[ny * width + nx];
            val = erode ? Math.min(val, nv) : Math.max(val, nv);
          }
        }
        next[idx] = val;
      }
    }
    cur = next;
  }
  return cur;
}

export function featherAlpha(alpha, width, height, radius = 0) {
  const r = Math.round(radius);
  if (r <= 0) return new Uint8ClampedArray(alpha);
  const tmp = new Uint8ClampedArray(width * height);
  const out = new Uint8ClampedArray(width * height);
  const win = r * 2 + 1;

  for (let y = 0; y < height; y++) {
    const row = y * width;
    let sum = 0;
    for (let x = -r; x <= r; x++) sum += alpha[row + Math.min(width - 1, Math.max(0, x))];
    for (let x = 0; x < width; x++) {
      tmp[row + x] = Math.round(sum / win);
      sum += alpha[row + Math.min(width - 1, x + r + 1)] - alpha[row + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < width; x++) {
    let sum = 0;
    for (let y = -r; y <= r; y++) sum += tmp[Math.min(height - 1, Math.max(0, y)) * width + x];
    for (let y = 0; y < height; y++) {
      out[y * width + x] = Math.round(sum / win);
      sum += tmp[Math.min(height - 1, y + r + 1) * width + x] - tmp[Math.max(0, y - r) * width + x];
    }
  }
  return out;
}

export function refineMask(alpha, width, height, { choke = 0, feather = 0, smooth = 0 } = {}) {
  let out = choke !== 0 ? chokeAlpha(alpha, width, height, choke) : new Uint8ClampedArray(alpha);
  const totalBlur = Math.max(feather, smooth);
  if (totalBlur > 0) out = featherAlpha(out, width, height, totalBlur);
  return out;
}
