import test from "node:test";
import assert from "node:assert/strict";
import { computeIoU, SubjectTracker } from "../js/video/subject-tracker.js";
import { TemporalMaskSmoother } from "../js/video/temporal-smoothing.js";

test("computeIoU calculates overlap accurately", () => {
  const a = { originX: 0, originY: 0, width: 100, height: 100 };
  const b = { originX: 50, originY: 0, width: 100, height: 100 };
  assert.ok(Math.abs(computeIoU(a, b) - 1 / 3) < 0.01);
  assert.equal(computeIoU(a, { originX: 200, originY: 200, width: 10, height: 10 }), 0);
});

test("SubjectTracker keeps track ID across slight movement & occlusion", () => {
  const tracker = new SubjectTracker({ iouThreshold: 0.2, maxMissedFrames: 3 });
  const t1 = tracker.update([{ label: "person", score: 0.9, bbox: { originX: 10, originY: 10, width: 80, height: 140 } }]);
  const t2 = tracker.update([{ label: "person", score: 0.92, bbox: { originX: 18, originY: 12, width: 80, height: 140 } }]);
  assert.equal(t1.trackId, t2.trackId);
  const occluded = tracker.update([]);
  assert.equal(occluded.trackId, t1.trackId);
  assert.equal(occluded.missed, 1);
});

test("TemporalMaskSmoother blends consecutive frames and resets on scene cut", () => {
  const smoother = new TemporalMaskSmoother({ alpha: 0.5, sceneChangeThreshold: 30 });
  const darkFrame = new Uint8ClampedArray(64 * 4).fill(20);
  const brightFrame = new Uint8ClampedArray(64 * 4).fill(220);

  const r1 = smoother.smooth(new Uint8ClampedArray([0, 200]), darkFrame);
  assert.equal(r1.sceneCut, false);
  const r2 = smoother.smooth(new Uint8ClampedArray([100, 100]), darkFrame);
  assert.equal(r2.mask[0], 50);
  assert.equal(r2.mask[1], 150);
  const r3 = smoother.smooth(new Uint8ClampedArray([255, 0]), brightFrame);
  assert.equal(r3.sceneCut, true);
  assert.equal(r3.mask[0], 255);
});
