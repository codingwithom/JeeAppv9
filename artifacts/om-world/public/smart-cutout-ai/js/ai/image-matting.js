/* Smart Cutout AI — Edge-Aware Image Matting & Color Spill Decontamination */

export function applyMatteWithSpillReduction(imageData, alphaMask, { defringe = true, bgColor = [255, 255, 255] } = {}) {
  const { data, width, height } = imageData;
  const out = new Uint8ClampedArray(data.length);
  const [br, bg, bb] = bgColor;

  for (let p = 0, i = 0; p < width * height; p++, i += 4) {
    const a = alphaMask[p];
    let r = data[i];
    let g = data[i + 1];
    let b = data[i + 2];

    if (defringe && a > 8 && a < 236) {
      const f = Math.max(0.25, a / 255);
      r = Math.max(0, Math.min(255, Math.round((r - br * (1 - f)) / f)));
      g = Math.max(0, Math.min(255, Math.round((g - bg * (1 - f)) / f)));
      b = Math.max(0, Math.min(255, Math.round((b - bb * (1 - f)) / f)));
    }

    out[i] = r;
    out[i + 1] = g;
    out[i + 2] = b;
    out[i + 3] = a;
  }
  return new ImageData(out, width, height);
}

export function sampleBorderBgColor(imageData) {
  const { data, width: w, height: h } = imageData;
  let r = 0, g = 0, b = 0, n = 0;
  const step = Math.max(1, Math.floor(Math.min(w, h) / 60));
  for (let x = 0; x < w; x += step) {
    const t = x * 4;
    const bt = ((h - 1) * w + x) * 4;
    r += data[t] + data[bt];
    g += data[t + 1] + data[bt + 1];
    b += data[t + 2] + data[bt + 2];
    n += 2;
  }
  for (let y = 0; y < h; y += step) {
    const l = y * w * 4;
    const ri = (y * w + w - 1) * 4;
    r += data[l] + data[ri];
    g += data[l + 1] + data[ri + 1];
    b += data[l + 2] + data[ri + 2];
    n += 2;
  }
  return n > 0 ? [Math.round(r / n), Math.round(g / n), Math.round(b / n)] : [255, 255, 255];
}
