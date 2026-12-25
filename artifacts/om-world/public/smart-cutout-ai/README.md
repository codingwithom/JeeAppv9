# Smart Cutout AI — Privacy-First, Browser-Based Image & Video Studio

**100% client-side. Zero Python. Zero Node.js runtime. Zero backend. Zero media uploads.**

All image segmentation, video frame segmentation, subject tracking, temporal smoothing, manual brush refinement, background replacement, and export happen directly on your device using **WebGPU** (with **WebAssembly CPU fallback**).

## Privacy Guarantee
- Your original photos, images, video frames, masks, audio tracks, and exported files **never leave your device**.
- Runtime interceptor (`js/privacy.js`) actively blocks any attempt to transmit binary media payloads (`Blob`, `File`, `FormData`, `ArrayBuffer`, `TypedArray`) over `fetch`, `XMLHttpRequest`, or `sendBeacon`.
- Content Security Policy (CSP) allows static assets and model files only from documented allowlisted hosts.

## Supported Subject Pipelines
| Category | Engine | License | Notes |
|---|---|---|---|
| **Humans (hair, clothes, body)** | MediaPipe Selfie Multiclass / Fast | Apache-2.0 | Multi-class hair/face/skin/clothing masks |
| **Animals & Objects (80 COCO classes)** | MediaPipe EfficientDet-Lite0 + edge matting | Apache-2.0 | Dogs, cats, birds, cars, bikes, plants, furniture |
| **Click-to-Select (Universal)** | MediaPipe MagicTouch | Apache-2.0 | Point-prompted foreground mask on any subject |
| **Logos & Graphics** | Built-in CIELAB Edge & Negative-Space Extractor | MIT | Zero download; preserves thin lines & inner holes |
| **Video Matting & Tracking** | Frame-by-frame segmenter + IoU tracker + EMA smoothing | MIT | Exports WebM (VP9/VP8) with original audio when supported |

> **Honest codec limitation:** Standard MP4 does **not** carry alpha transparency in browsers. Use **WebM** for alpha-transparent video where supported, or composite onto a solid color / custom image background.

## Project Structure
Matches the modular ES-module layout (`index.html`, `manifest.json`, `service-worker.js`, `css/`, `js/{ai,image,video,editor,workers,storage}/`, `models/model-registry.json`, `tests/`).

## Local Development
Serve statically with any HTTP server (required for ES modules, Web Workers & Service Worker):
```bash
cd artifacts/smart-cutout-ai
python3 -m http.server 4173   # dev static server only — app itself uses NO Python
# or: npx serve -l 4173 .
```

## Automated Tests (Node 20+)
```bash
node --test artifacts/smart-cutout-ai/tests/*.js
```

## Deployment on InfinityFree (Static Hosting)
1. Upload the entire contents of `artifacts/smart-cutout-ai/` to your InfinityFree `htdocs/` folder.
2. **Enable HTTPS** (required for WebGPU, Service Workers, and `MediaRecorder` / `IndexedDB` persistence).
3. No database, no PHP, no Python, no backend configuration required.
4. AI models are downloaded on demand directly from verified Apache-2.0 static CDN URLs (documented in `models/model-registry.json`) and cached locally in browser storage (`Cache API` / `IndexedDB`) for offline use.
