/* Smart Cutout AI — Image Editor Helpers (View Modes: Final / Mask / Original) */
export function renderMaskPreview(alphaMask, width, height, targetCanvas) {
  targetCanvas.width = width;
  targetCanvas.height = height;
  const ctx = targetCanvas.getContext("2d");
  const img = ctx.createImageData(width, height);
  for (let p = 0, i = 0; p < width * height; p++, i += 4) {
    const a = alphaMask[p];
    img.data[i] = a;
    img.data[i + 1] = a;
    img.data[i + 2] = a;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}
