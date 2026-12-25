import test from "node:test";
import assert from "node:assert/strict";
import { chokeAlpha, featherAlpha, labDistance, rgbToLab } from "../js/ai/mask-refinement.js";
import { extractLogoMask } from "../js/ai/logo-extraction.js";
import { applyEraserBrush } from "../js/editor/eraser.js";
import { applyRestoreBrush } from "../js/editor/brush.js";

test("CIELAB distance separates distinct colors clearly", () => {
  const white = rgbToLab(255, 255, 255);
  const black = rgbToLab(0, 0, 0);
  const nearWhite = rgbToLab(252, 252, 252);
  assert.ok(labDistance(white, black) > 90);
  assert.ok(labDistance(white, nearWhite) < 5);
});

test("extractLogoMask removes uniform border and preserves center graphic", () => {
  const w = 16, h = 16;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const inside = x >= 5 && x <= 10 && y >= 5 && y <= 10;
      data[i] = inside ? 20 : 255;
      data[i + 1] = inside ? 20 : 255;
      data[i + 2] = inside ? 200 : 255;
      data[i + 3] = 255;
    }
  }
  const mask = extractLogoMask({ data, width: w, height: h }, { tolerance: 25, removeInnerHoles: true });
  assert.equal(mask[0], 0);
  assert.equal(mask[8 * w + 8], 255);
});

test("choke, feather, eraser, and restore brushes mutate alpha mask cleanly", () => {
  const w = 10, h = 10;
  const base = new Uint8ClampedArray(w * h).fill(255);
  const erased = applyEraserBrush(base, w, h, 5, 5, { size: 3, hardness: 1, opacity: 1 });
  assert.equal(erased[5 * w + 5], 0);
  const restored = applyRestoreBrush(erased, w, h, 5, 5, { size: 3, hardness: 1, opacity: 1 });
  assert.equal(restored[5 * w + 5], 255);
  const choked = chokeAlpha(base, w, h, 1);
  assert.equal(choked.length, w * h);
  const feathered = featherAlpha(erased, w, h, 1);
  assert.ok(feathered[5 * w + 5] >= 0 && feathered[5 * w + 5] < 255);
});
