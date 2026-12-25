# Smart Cutout AI v2.0 — Engine Audit & Model Compatibility Report

## 1. Root Causes Identified in v1.0 (Audit Findings)

| # | Location | Severity | Root Cause | Fix in v2.0 |
|---|---|---|---|---|
| 1 | `js/privacy.js` & `index.html` CSP | Critical | `huggingface.co` / `cdn-lfs.huggingface.co` / `cas-bridge.xethub.hf.co` were not in the GET-only static model allowlist, preventing BiRefNet & MODNet ONNX downloads. | Added verified Hugging Face static model hosts to GET-only allowlist & CSP while continuing to block all binary/media uploads. |
| 2 | `js/ai/human-segmentation.js` | Critical | Indexed `masks[0].getAsFloat32Array()` directly by `canvas.width * canvas.height` instead of reading `masks[0].width × masks[0].height` and bilinearly resampling. Produced corrupted/shifted masks whenever mask size differed from input canvas. | Added proper `resampleMaskBilinear(src, sw, sh, dw, dh)` using exact mask dimensions. |
| 3 | `js/ai/object-segmentation.js` | Critical | `buildMaskFromDetections()` fell back to `extractLogoMask()` (a flat-color border flood fill) clipped inside EfficientDet bounding boxes. Failed completely on cluttered real photos of animals, cars, and objects. | Combined real neural foreground matting (**BiRefNet / MODNet ONNX**) with **EfficientDet-Lite0** detection boxes + guided refinement. |
| 4 | `js/ai/human-segmentation.js` | High | Only used low-res 256×256 MediaPipe Selfie Segmenter without edge-aware guided matting, producing blurry halos around hair, fur, and fingers. | Integrated **BiRefNet-ONNX (1024×1024, MIT)** for HQ images and **MODNet-ONNX (512+, Apache-2.0)** for fast portraits/video, plus **O(N) Fast Guided Filter** using original RGB luminance. |
| 5 | `js/video/video-engine.js` | High | Ran `runningMode: "IMAGE"` frame-by-frame with silent fallback to flat-color border flood fill (`extractLogoMask`) when MediaPipe failed. No temporal matting state, no FPS/latency diagnostics. | Upgraded to **MODNet ONNX temporal pipeline** with motion-aware EMA smoothing, scene-change reset, diagnostic metrics (provider, load ms, inference ms/frame, FPS), and honest error reporting. |

## 2. Verified Browser-Compatible Model Candidates & Licenses

| Model ID | Source | License | Size | Input & Normalization | WebGPU / WASM | Decision |
|---|---|---|---|---|---|---|
| **`modnet-onnx-q8`** | `Xenova/modnet` (`model_quantized.onnx`) | **Apache-2.0** | **6.3 MB** | `shortest_edge: 512`, mult of 32; `mean=[0.5]`, `std=[0.5]` | WebGPU / WASM | **DEFAULT Fast/Balanced** portrait, human & video matting |
| **`modnet-onnx-fp16`** | `Xenova/modnet` (`model_fp16.onnx`) | **Apache-2.0** | **12.4 MB** | `shortest_edge: 512`, mult of 32; `mean=[0.5]`, `std=[0.5]` | WebGPU / WASM | **High-quality portrait & video matting** |
| **`birefnet-onnx-fp16`** | `onnx-community/BiRefNet-ONNX` (`model_fp16.onnx`) | **MIT** | **467 MB** | `1024×1024`; ImageNet `mean=[0.485,0.456,0.406]`, `std=[0.229,0.224,0.225]` | WebGPU recommended / WASM slow | **Ultra-HQ Image Mode** (fine hair, fur, complex objects) — opt-in download |
| **`mediapipe-efficientdet-lite0`** | Google MediaPipe | **Apache-2.0** | **4.6 MB** | `320×320` int8 | WebGPU / WASM | **Multi-Object & Animal Detection** (80 COCO classes) |
| **`mediapipe-selfie-multiclass`** | Google MediaPipe | **Apache-2.0** | **16 MB** | `256×256` | WebGPU / WASM | **Backup Human Multiclass** (mask-size bug fixed) |
| **`logo-cielab-edge-engine`** | Built-in | **MIT** | **0 MB** | Native resolution | CPU (instant) | **Logos, Icons, Text Marks & Negative Spaces** |
| `briaai/RMBG-1.4` | Hugging Face | `other` (non-commercial restriction) | — | — | — | **Excluded** by license policy |
| `PeterL1n/RobustVideoMatting` | GitHub | **`GPL-3.0`** | — | — | — | **Excluded from bundled default** due to GPL-3.0 copyleft obligations |
