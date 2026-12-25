/* Smart Cutout AI — Video Subject Tracker (IoU Identity + Occlusion Recovery) */

export function computeIoU(a, b) {
  const x0 = Math.max(a.originX, b.originX);
  const y0 = Math.max(a.originY, b.originY);
  const x1 = Math.min(a.originX + a.width, b.originX + b.width);
  const y1 = Math.min(a.originY + a.height, b.originY + b.height);
  if (x1 <= x0 || y1 <= y0) return 0;
  const inter = (x1 - x0) * (y1 - y0);
  const areaA = Math.max(1, a.width * a.height);
  const areaB = Math.max(1, b.width * b.height);
  return inter / (areaA + areaB - inter);
}

export class SubjectTracker {
  constructor({ iouThreshold = 0.28, maxMissedFrames = 12 } = {}) {
    this.iouThreshold = iouThreshold;
    this.maxMissedFrames = maxMissedFrames;
    this.activeTrack = null;
    this.nextId = 1;
  }

  reset() {
    this.activeTrack = null;
  }

  update(detections) {
    if (!detections || detections.length === 0) {
      if (this.activeTrack) {
        this.activeTrack.missed++;
        if (this.activeTrack.missed > this.maxMissedFrames) this.activeTrack = null;
      }
      return this.activeTrack;
    }

    if (!this.activeTrack) {
      const best = [...detections].sort((a, b) => (b.score || 0) - (a.score || 0))[0];
      this.activeTrack = {
        trackId: this.nextId++,
        label: best.label,
        score: best.score,
        bbox: best.bbox,
        missed: 0,
      };
      return this.activeTrack;
    }

    let bestDet = null;
    let bestIoU = 0;
    for (const d of detections) {
      const iou = computeIoU(this.activeTrack.bbox, d.bbox);
      if (iou > bestIoU && (d.label === this.activeTrack.label || iou > 0.45)) {
        bestIoU = iou;
        bestDet = d;
      }
    }

    if (bestDet && bestIoU >= this.iouThreshold) {
      this.activeTrack = {
        trackId: this.activeTrack.trackId,
        label: bestDet.label,
        score: bestDet.score,
        bbox: bestDet.bbox,
        missed: 0,
      };
      return this.activeTrack;
    }

    this.activeTrack.missed++;
    if (this.activeTrack.missed > this.maxMissedFrames) {
      const fallback = detections[0];
      this.activeTrack = {
        trackId: this.nextId++,
        label: fallback.label,
        score: fallback.score,
        bbox: fallback.bbox,
        missed: 0,
      };
    }
    return this.activeTrack;
  }
}
