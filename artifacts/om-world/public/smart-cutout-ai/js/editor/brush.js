/* Smart Cutout AI — Restore Brush Tool */
export function applyRestoreBrush(alphaMask, width, height, cx, cy, { size = 24, hardness = 0.7, opacity = 1 } = {}) {
  const next = new Uint8ClampedArray(alphaMask);
  const r = Math.max(2, size);
  const r2 = r * r;
  for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(height - 1, Math.ceil(cy + r)); y++) {
    for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(width - 1, Math.ceil(cx + r)); x++) {
      const d2 = (x - cx) ** 2 + (y - cy) ** 2;
      if (d2 > r2) continue;
      const d = Math.sqrt(d2) / r;
      const strength = d <= hardness ? 1 : (1 - d) / Math.max(0.01, 1 - hardness);
      const idx = y * width + x;
      const add = Math.round(strength * opacity * 255);
      next[idx] = Math.min(255, Math.max(next[idx], add));
    }
  }
  return next;
}
