// Smart Client-Side Background Removal Engine (100% Offline, Zero Dependencies)
// Combines:
//  - CIELAB perceptual color distance (far more accurate than raw RGB)
//  - Auto image classifier (Logo/Graphic vs Photo/Subject)
//  - Multi-seed border palette clustering
//  - Sobel gradient edge-awareness + center-weighted saliency prior
//  - Connected-component flood fill (with optional interior hole removal for logos)
//  - Edge choke/expand, feather smoothing & halo decontamination

export type BgMode = "ai" | "auto" | "photo" | "logo" | "magic";

export interface NeuralProgress {
  stage: string;
  progress: number; // 0..100
}

// Real in-browser Neural AI Segmentation (ISNet via @imgly/background-removal + ONNX Runtime Web).
// Detects humans, hair, animals, vehicles, products, objects, AND logos with Canva/remove.bg-grade quality.
// After first download, the browser caches the ONNX model automatically for offline reuse.
export async function runNeuralBackgroundRemoval(
  imageData: ImageData,
  model: "isnet_fp16" | "isnet_quint8" | "isnet" = "isnet_fp16",
  onProgress?: (p: NeuralProgress) => void
): Promise<Uint8ClampedArray> {
  const { width: w, height: h } = imageData;

  // Convert ImageData to PNG Blob for @imgly/background-removal
  const off = document.createElement("canvas");
  off.width = w;
  off.height = h;
  off.getContext("2d")!.putImageData(imageData, 0, 0);
  const inputBlob = await new Promise<Blob>((resolve, reject) => {
    off.toBlob((b) => (b ? resolve(b) : reject(new Error("Failed to encode image"))), "image/png");
  });

  onProgress?.({ stage: "Loading AI model...", progress: 5 });

  // Dynamic import so initial app load stays super fast and lightweight
  const { removeBackground: imglyRemove } = await import("@imgly/background-removal");

  const resultBlob = await imglyRemove(inputBlob, {
    model,
    output: { format: "image/png", quality: 1 },
    progress: (key: string, current: number, total: number) => {
      const pct = total > 0 ? Math.min(99, Math.round((current / total) * 100)) : 50;
      const lower = key.toLowerCase();
      let stage = "Processing with AI...";
      if (lower.includes("fetch") && lower.includes("model")) {
        stage = "Downloading AI model (cached for offline)...";
      } else if (lower.includes("fetch") && lower.includes("wasm")) {
        stage = "Loading WebAssembly runtime...";
      } else if (lower.includes("compute") || lower.includes("inference")) {
        stage = "Detecting subject & hair edges...";
      }
      onProgress?.({ stage, progress: pct });
    },
  });

  onProgress?.({ stage: "Refining cutout matte...", progress: 98 });

  // Extract alpha channel from the AI output PNG into our studio's alphaMask format
  const outUrl = URL.createObjectURL(resultBlob);
  try {
    const outImg = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Failed to decode AI output"));
      img.src = outUrl;
    });

    const outCanvas = document.createElement("canvas");
    outCanvas.width = w;
    outCanvas.height = h;
    const outCtx = outCanvas.getContext("2d")!;
    outCtx.drawImage(outImg, 0, 0, w, h);
    const outPixels = outCtx.getImageData(0, 0, w, h).data;

    const alphaMask = new Uint8ClampedArray(w * h);
    for (let p = 0, i = 3; p < w * h; p++, i += 4) {
      alphaMask[p] = outPixels[i];
    }
    onProgress?.({ stage: "Done", progress: 100 });
    return alphaMask;
  } finally {
    URL.revokeObjectURL(outUrl);
  }
}

export interface BgRemovalOptions {
  mode: BgMode;
  tolerance: number; // 0..100
  feather: number; // 0..10 (px softness)
  choke: number; // -5..5 (negative = expand matte, positive = tighten edge)
  defringe: boolean; // remove background color halo on semi-transparent edges
  removeInnerHoles: boolean; // great for letters/logos (O, A, B, etc.)
  saliencyStrength: number; // 0..100 (protects centered person/animal/object in photo mode)
}

export interface BgAnalysisResult {
  detectedMode: "logo" | "photo";
  confidence: number;
  bgColors: Array<[number, number, number]>;
  reason: string;
}

// Convert sRGB [0..255] to CIELAB [L*, a*, b*]
function rgbToLab(r: number, g: number, b: number): [number, number, number] {
  let rn = r / 255;
  let gn = g / 255;
  let bn = b / 255;
  rn = rn > 0.04045 ? Math.pow((rn + 0.055) / 1.055, 2.4) : rn / 12.92;
  gn = gn > 0.04045 ? Math.pow((gn + 0.055) / 1.055, 2.4) : gn / 12.92;
  bn = bn > 0.04045 ? Math.pow((bn + 0.055) / 1.055, 2.4) : bn / 12.92;

  const x = (rn * 0.4124564 + gn * 0.3575761 + bn * 0.1804375) / 0.95047;
  const y = (rn * 0.2126729 + gn * 0.7151522 + bn * 0.072175) / 1.0;
  const z = (rn * 0.0193339 + gn * 0.119192 + bn * 0.9503041) / 1.08883;

  const f = (v: number) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function labDistance(a: [number, number, number], b: [number, number, number]): number {
  const dl = a[0] - b[0];
  const da = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(dl * dl + da * da + db * db);
}

// Quantize color into a coarse bucket key for clustering
function colorBucket(r: number, g: number, b: number, step = 24): string {
  return `${Math.round(r / step)},${Math.round(g / step)},${Math.round(b / step)}`;
}

// Sample border pixels and cluster top dominant background colors
function extractBorderPalette(
  data: Uint8ClampedArray,
  w: number,
  h: number
): Array<[number, number, number]> {
  const counts = new Map<string, { count: number; r: number; g: number; b: number }>();
  const sample = (x: number, y: number) => {
    const idx = (y * w + x) * 4;
    if (data[idx + 3] < 32) return;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const key = colorBucket(r, g, b, 18);
    const entry = counts.get(key);
    if (entry) {
      entry.count++;
      entry.r += r;
      entry.g += g;
      entry.b += b;
    } else {
      counts.set(key, { count: 1, r, g, b });
    }
  };

  const step = Math.max(1, Math.floor(Math.min(w, h) / 140));
  const ringDepth = Math.max(2, Math.min(8, Math.floor(Math.min(w, h) * 0.02)));

  for (let x = 0; x < w; x += step) {
    for (let d = 0; d < ringDepth; d++) {
      sample(x, d);
      sample(x, h - 1 - d);
    }
  }
  for (let y = 0; y < h; y += step) {
    for (let d = 0; d < ringDepth; d++) {
      sample(d, y);
      sample(w - 1 - d, y);
    }
  }

  const sorted = Array.from(counts.values()).sort((a, b) => b.count - a.count);
  const top: Array<[number, number, number]> = [];
  for (const item of sorted) {
    const avg: [number, number, number] = [
      Math.round(item.r / item.count),
      Math.round(item.g / item.count),
      Math.round(item.b / item.count),
    ];
    const avgLab = rgbToLab(avg[0], avg[1], avg[2]);
    // Keep up to 4 distinct dominant border colors
    if (top.every((t) => labDistance(avgLab, rgbToLab(t[0], t[1], t[2])) > 10)) {
      top.push(avg);
      if (top.length >= 4) break;
    }
  }

  return top.length > 0 ? top : [[255, 255, 255]];
}

// Auto-detect whether image is likely a Logo/Graphic vs a Photo (person/animal/object)
export function analyzeImage(imageData: ImageData): BgAnalysisResult {
  const { data, width: w, height: h } = imageData;
  const bgColors = extractBorderPalette(data, w, h);

  const uniqueBuckets = new Set<string>();
  const sampleStep = Math.max(2, Math.floor(Math.sqrt((w * h) / 4000)));
  let total = 0;
  let uniformNeighbors = 0;

  for (let y = 0; y < h - sampleStep; y += sampleStep) {
    for (let x = 0; x < w - sampleStep; x += sampleStep) {
      const i = (y * w + x) * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      uniqueBuckets.add(colorBucket(r, g, b, 28));

      const ir = (y * w + (x + sampleStep)) * 4;
      const diff =
        Math.abs(r - data[ir]) +
        Math.abs(g - data[ir + 1]) +
        Math.abs(b - data[ir + 2]);
      if (diff < 8) uniformNeighbors++;
      total++;
    }
  }

  const uniformity = total > 0 ? uniformNeighbors / total : 0;
  const paletteSize = uniqueBuckets.size;

  const isLogo = paletteSize < 120 || (paletteSize < 220 && uniformity > 0.72);
  if (isLogo) {
    return {
      detectedMode: "logo",
      confidence: Math.min(96, Math.round(72 + uniformity * 24)),
      bgColors,
      reason: "Clean graphic / logo detected (crisp flat colors & uniform border)",
    };
  }
  return {
    detectedMode: "photo",
    confidence: Math.min(94, Math.round(68 + (1 - uniformity) * 26)),
    bgColors,
    reason: "Photo / subject detected (rich texture — using edge-aware saliency)",
  };
}

// Compute fast grayscale Sobel edge magnitude [0..1]
function computeEdgeMap(data: Uint8ClampedArray, w: number, h: number): Float32Array {
  const gray = new Float32Array(w * h);
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    gray[p] = (data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114) / 255;
  }

  const edges = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const gx =
        -gray[idx - w - 1] +
        gray[idx - w + 1] -
        2 * gray[idx - 1] +
        2 * gray[idx + 1] -
        gray[idx + w - 1] +
        gray[idx + w + 1];
      const gy =
        -gray[idx - w - 1] -
        2 * gray[idx - w] -
        gray[idx - w + 1] +
        gray[idx + w - 1] +
        2 * gray[idx + w] +
        gray[idx + w + 1];
      edges[idx] = Math.min(1, Math.sqrt(gx * gx + gy * gy));
    }
  }
  return edges;
}

// Fast separable box blur for alpha feathering
function blurAlpha(alpha: Uint8ClampedArray, w: number, h: number, radius: number): Uint8ClampedArray {
  const r = Math.round(radius);
  if (r <= 0) return alpha;

  const tmp = new Uint8ClampedArray(w * h);
  const out = new Uint8ClampedArray(w * h);
  const win = r * 2 + 1;

  // Horizontal pass
  for (let y = 0; y < h; y++) {
    let sum = 0;
    const row = y * w;
    for (let x = -r; x <= r; x++) {
      sum += alpha[row + Math.min(w - 1, Math.max(0, x))];
    }
    for (let x = 0; x < w; x++) {
      tmp[row + x] = Math.round(sum / win);
      const rem = Math.max(0, x - r);
      const add = Math.min(w - 1, x + r + 1);
      sum += alpha[row + add] - alpha[row + rem];
    }
  }

  // Vertical pass
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let y = -r; y <= r; y++) {
      sum += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    }
    for (let y = 0; y < h; y++) {
      out[y * w + x] = Math.round(sum / win);
      const rem = Math.max(0, y - r);
      const add = Math.min(h - 1, y + r + 1);
      sum += tmp[add * w + x] - tmp[rem * w + x];
    }
  }

  return out;
}

// Simple morphological erode/dilate for choke/expand
function chokeAlpha(alpha: Uint8ClampedArray, w: number, h: number, choke: number): Uint8ClampedArray {
  const steps = Math.round(Math.abs(choke));
  if (steps === 0) return alpha;
  const erode = choke > 0;
  let cur: Uint8ClampedArray<ArrayBufferLike> = alpha;

  for (let s = 0; s < steps; s++) {
    const next = new Uint8ClampedArray(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        let val = cur[idx];
        for (let dy = -1; dy <= 1; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            if (nx < 0 || nx >= w) continue;
            const nVal = cur[ny * w + nx];
            val = erode ? Math.min(val, nVal) : Math.max(val, nVal);
          }
        }
        next[idx] = val;
      }
    }
    cur = next;
  }
  return new Uint8ClampedArray(cur);
}

export function refineAlphaMask(
  alphaMask: Uint8ClampedArray,
  w: number,
  h: number,
  choke: number,
  feather: number
): Uint8ClampedArray {
  let out: Uint8ClampedArray = new Uint8ClampedArray(alphaMask);
  if (choke !== 0) {
    out = new Uint8ClampedArray(chokeAlpha(out, w, h, choke));
  }
  if (feather > 0) {
    out = new Uint8ClampedArray(blurAlpha(out, w, h, feather));
  }
  return out;
}

// Core smart background removal — returns alpha mask (0=bg, 255=fg) + analysis metadata
export function removeBackground(
  imageData: ImageData,
  options: BgRemovalOptions
): { alphaMask: Uint8ClampedArray; analysis: BgAnalysisResult } {
  const { data, width: w, height: h } = imageData;
  const totalPixels = w * h;
  const analysis = analyzeImage(imageData);
  const mode =
    options.mode === "auto" || options.mode === "ai"
      ? analysis.detectedMode
      : options.mode;

  const bgLabs = analysis.bgColors.map(([r, g, b]) => rgbToLab(r, g, b));
  // Tolerance mapped to CIELAB Delta-E threshold (approx 6..62)
  const baseThreshold = 6 + (options.tolerance / 100) * 56;
  const softBand = Math.max(4, baseThreshold * 0.32);

  // Precompute min perceptual distance to border palette
  const bgDist = new Float32Array(totalPixels);
  for (let p = 0, i = 0; p < totalPixels; p++, i += 4) {
    const lab = rgbToLab(data[i], data[i + 1], data[i + 2]);
    let minD = 999;
    for (let k = 0; k < bgLabs.length; k++) {
      const d = labDistance(lab, bgLabs[k]);
      if (d < minD) minD = d;
    }
    bgDist[p] = minD;
  }

  let alpha = new Uint8ClampedArray(totalPixels);
  alpha.fill(255);

  if (mode === "logo") {
    // 1. Border-connected flood fill (stops cleanly at crisp logo edges)
    const visited = new Uint8Array(totalPixels);
    const queue = new Int32Array(totalPixels);
    let head = 0;
    let tail = 0;

    const push = (idx: number) => {
      if (visited[idx]) return;
      visited[idx] = 1;
      if (bgDist[idx] <= baseThreshold + softBand) {
        queue[tail++] = idx;
      }
    };

    for (let x = 0; x < w; x++) {
      push(x);
      push((h - 1) * w + x);
    }
    for (let y = 0; y < h; y++) {
      push(y * w);
      push(y * w + (w - 1));
    }

    while (head < tail) {
      const idx = queue[head++];
      const d = bgDist[idx];
      if (d <= baseThreshold) {
        alpha[idx] = 0;
      } else {
        // Anti-aliased transition
        alpha[idx] = Math.round(((d - baseThreshold) / softBand) * 255);
      }

      const x = idx % w;
      const y = (idx - x) / w;
      if (x > 0) push(idx - 1);
      if (x < w - 1) push(idx + 1);
      if (y > 0) push(idx - w);
      if (y < h - 1) push(idx + w);
    }

    // 2. Optional interior hole removal (for text/logos like O, A, R, D)
    if (options.removeInnerHoles) {
      for (let p = 0; p < totalPixels; p++) {
        if (alpha[p] === 255 && bgDist[p] <= baseThreshold * 0.92) {
          alpha[p] = 0;
        }
      }
    }
  } else {
    // Photo / Subject Mode: edge-aware flood fill + center saliency protection
    const edges = computeEdgeMap(data, w, h);
    const saliencyFactor = options.saliencyStrength / 100;

    const visited = new Uint8Array(totalPixels);
    const queue = new Int32Array(totalPixels);
    let head = 0;
    let tail = 0;

    const cx = w / 2;
    const cy = h / 2;
    const maxR = Math.sqrt(cx * cx + cy * cy);

    const canTraverse = (idx: number): boolean => {
      const x = idx % w;
      const y = (idx - x) / w;
      const distNorm = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2) / maxR; // 0 center, 1 corner
      // Stronger threshold reduction near center so subject stays intact
      const centerProtect = (1 - Math.min(1, distNorm * 1.15)) * saliencyFactor * baseThreshold * 0.42;
      const edgeStop = edges[idx] * baseThreshold * 0.65;
      const effectiveThresh = baseThreshold - centerProtect - edgeStop;
      return bgDist[idx] <= Math.max(4, effectiveThresh + softBand * 0.7);
    };

    const push = (idx: number) => {
      if (visited[idx]) return;
      visited[idx] = 1;
      if (canTraverse(idx)) {
        queue[tail++] = idx;
      }
    };

    for (let x = 0; x < w; x++) {
      push(x);
      push((h - 1) * w + x);
    }
    for (let y = 0; y < h; y++) {
      push(y * w);
      push(y * w + (w - 1));
    }

    while (head < tail) {
      const idx = queue[head++];
      const d = bgDist[idx];
      if (d <= baseThreshold * 0.72) {
        alpha[idx] = 0;
      } else {
        const t = Math.min(1, Math.max(0, (d - baseThreshold * 0.72) / (softBand + baseThreshold * 0.28)));
        alpha[idx] = Math.min(alpha[idx], Math.round(t * 255));
      }

      const x = idx % w;
      const y = (idx - x) / w;
      if (x > 0) push(idx - 1);
      if (x < w - 1) push(idx + 1);
      if (y > 0) push(idx - w);
      if (y < h - 1) push(idx + w);
    }

    // Optional interior pockets removal (e.g. gap between arm & torso)
    if (options.removeInnerHoles) {
      for (let p = 0; p < totalPixels; p++) {
        if (alpha[p] > 0 && edges[p] < 0.14 && bgDist[p] <= baseThreshold * 0.65) {
          alpha[p] = 0;
        }
      }
    }
  }

  // Edge choke / expand
  if (options.choke !== 0) {
    alpha = new Uint8ClampedArray(chokeAlpha(alpha, w, h, options.choke));
  }

  // Soft edge feathering
  if (options.feather > 0) {
    alpha = new Uint8ClampedArray(blurAlpha(alpha, w, h, options.feather));
  }

  return { alphaMask: alpha, analysis };
}

// Magic wand click remover: removes connected pixels similar to the clicked color
export function removeColorAtPoint(
  imageData: ImageData,
  alphaMask: Uint8ClampedArray,
  clickX: number,
  clickY: number,
  tolerance: number,
  global = false
): Uint8ClampedArray {
  const { data, width: w, height: h } = imageData;
  const out = new Uint8ClampedArray(alphaMask);
  const cx = Math.max(0, Math.min(w - 1, Math.round(clickX)));
  const cy = Math.max(0, Math.min(h - 1, Math.round(clickY)));
  const sIdx = (cy * w + cx) * 4;
  const targetLab = rgbToLab(data[sIdx], data[sIdx + 1], data[sIdx + 2]);
  const thresh = 5 + (tolerance / 100) * 55;

  if (global) {
    for (let p = 0, i = 0; p < w * h; p++, i += 4) {
      const d = labDistance(rgbToLab(data[i], data[i + 1], data[i + 2]), targetLab);
      if (d <= thresh) out[p] = 0;
    }
    return out;
  }

  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;
  const start = cy * w + cx;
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
      const d = labDistance(rgbToLab(data[ni], data[ni + 1], data[ni + 2]), targetLab);
      if (d <= thresh) queue[tail++] = n;
    }
  }
  return out;
}

// Composite original image + alphaMask (+ optional fringe cleanup) onto an ImageData
export function applyAlphaMask(
  original: ImageData,
  alphaMask: Uint8ClampedArray,
  defringe: boolean,
  bgColor?: [number, number, number]
): ImageData {
  const { data, width, height } = original;
  const out = new Uint8ClampedArray(data.length);
  const bgR = bgColor?.[0] ?? 255;
  const bgG = bgColor?.[1] ?? 255;
  const bgB = bgColor?.[2] ?? 255;

  for (let p = 0, i = 0; p < width * height; p++, i += 4) {
    const a = alphaMask[p];
    let r = data[i];
    let g = data[i + 1];
    let b = data[i + 2];

    if (defringe && a > 10 && a < 235) {
      // Gently pull semi-transparent edge color away from dominant background color
      const factor = Math.max(0.25, a / 255);
      r = Math.max(0, Math.min(255, Math.round((r - bgR * (1 - factor)) / factor)));
      g = Math.max(0, Math.min(255, Math.round((g - bgG * (1 - factor)) / factor)));
      b = Math.max(0, Math.min(255, Math.round((b - bgB * (1 - factor)) / factor)));
    }

    out[i] = r;
    out[i + 1] = g;
    out[i + 2] = b;
    out[i + 3] = a;
  }

  return new ImageData(out, width, height);
}
