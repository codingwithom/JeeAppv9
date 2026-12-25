import test from "node:test";
import assert from "node:assert/strict";
import { computeModnetSize, preprocessImageToNCHW, postprocessOutputToAlpha } from "../js/ai/onnx-engine.js";
import { guidedFilterAlpha, resampleMaskBilinear } from "../js/ai/guided-filter.js";
import { computeAlphaMAE, computeDiceScore, computeMaskIoU, computeTemporalFlicker } from "../js/ai/metrics.js";
import { isAllowedUrl, isBinaryOrMediaPayload } from "../js/privacy.js";

test("MODNet sizing preserves aspect ratio and rounds to multiple of 32", () => {
  const s = computeModnetSize(1920, 1080, 512, 32);
  assert.equal(s.w % 32, 0);
  assert.equal(s.h % 32, 0);
  assert.equal(s.h, 512);
  assert.ok(s.w > s.h);
});

test("NCHW preprocessing applies exact mean/std normalization", () => {
  const img = { data: new Uint8ClampedArray([255, 127.5, 0, 255]), width: 1, height: 1 };
  const t = preprocessImageToNCHW(img, [0.5, 0.5, 0.5], [0.5, 0.5, 0.5]);
  assert.ok(Math.abs(t[0] - 1.0) < 0.02);
  assert.ok(Math.abs(t[1] - 0.0) < 0.02);
  assert.ok(Math.abs(t[2] - -1.0) < 0.02);
});

test("postprocessOutputToAlpha detects raw logits and applies sigmoid", () => {
  const logits = new Float32Array([-8, 0, 8]);
  const res = postprocessOutputToAlpha(logits, 3, 1);
  assert.equal(res.applySigmoid, true);
  assert.ok(res.alpha[0] < 5);
  assert.ok(res.alpha[1] >= 126 && res.alpha[1] <= 129);
  assert.ok(res.alpha[2] > 250);
});

test("resampleMaskBilinear scales 2x2 mask smoothly to 4x4", () => {
  const src = new Uint8ClampedArray([0, 255, 0, 255]);
  const dst = resampleMaskBilinear(src, 2, 2, 4, 4);
  assert.equal(dst.length, 16);
  assert.equal(dst[0], 0);
  assert.equal(dst[3], 255);
  assert.ok(dst[1] > 0 && dst[1] < 255);
});

test("guidedFilterAlpha preserves sharp edges without NaN", () => {
  const w = 12, h = 12;
  const rgba = new Uint8ClampedArray(w * h * 4);
  const alpha = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const right = x >= 6;
      const idx = y * w + x;
      rgba[idx * 4] = right ? 240 : 15;
      rgba[idx * 4 + 1] = right ? 240 : 15;
      rgba[idx * 4 + 2] = right ? 240 : 15;
      rgba[idx * 4 + 3] = 255;
      alpha[idx] = right ? 255 : 0;
    }
  }
  const out = guidedFilterAlpha(rgba, alpha, w, h, 2, 0.002);
  assert.ok(out[5] < 40);
  assert.ok(out[8] > 215);
});

test("benchmark metrics compute IoU, Dice, Alpha MAE, and temporal flicker", () => {
  const a = new Uint8ClampedArray([255, 255, 0, 0]);
  const b = new Uint8ClampedArray([255, 0, 0, 0]);
  assert.equal(computeMaskIoU(a, b), 0.5);
  assert.ok(Math.abs(computeDiceScore(a, b) - 2 / 3) < 0.01);
  assert.equal(computeAlphaMAE(a, b), 0.25);
  assert.equal(computeTemporalFlicker(a, b), 0.25);
});

test("privacy policy allows Hugging Face static model downloads but blocks uploads", () => {
  assert.equal(isAllowedUrl("https://huggingface.co/onnx-community/BiRefNet-ONNX/resolve/main/onnx/model_fp16.onnx", "https://app.example"), true);
  assert.equal(isAllowedUrl("https://huggingface.co/Xenova/modnet/resolve/main/onnx/model_quantized.onnx", "https://app.example"), true);
  assert.equal(isBinaryOrMediaPayload(new Uint8Array([1, 2, 3])), true);
});
