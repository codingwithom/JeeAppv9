# OM World — Multi-Model Background Removal Backend

Python + FastAPI backend implementing the multi-model segmentation & matting architecture:

| Problem | Primary Model | Fallback |
|---|---|---|
| Human hair & portrait matting | **BiRefNet** / **MODNet** | OpenCV GrabCut / edge-aware matte |
| Promptable objects & animals | **Grounding DINO + SAM 2** | In-browser **ISNet** neural AI |
| Video temporal matting | **Robust Video Matting (RVM)** | Frame-by-frame matte + EMA smoothing |
| Refinement & compositing | **OpenCV + Pillow** | — |
| Video decode / encode | **FFmpeg** (WebM VP9 alpha / MP4) | — |

## Quick Start

```bash
cd artifacts/om-world/backend
python3 -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

For full neural quality (CUDA GPU recommended):
```bash
# Install PyTorch for your CUDA version from https://pytorch.org/get-started/locally/
pip install torch torchvision transformers timm
```

For video processing, install **FFmpeg** and ensure `ffmpeg` is on your `PATH`:
- Ubuntu/Debian: `sudo apt install ffmpeg`
- macOS: `brew install ffmpeg`
- Windows: `winget install Gyan.FFmpeg`

## Endpoints
- `GET /api/status` — Device (CUDA/CPU), FFmpeg availability, and installed model status
- `POST /api/segment/image` — Single image segmentation (`mode`, `quality`, `prompt`, `feather`, `choke`, `defringe`, `format`)
- `POST /api/segment/video` — Starts async video matting job, returns `job_id`
- `WS /ws/jobs/{job_id}` — Streams real-time progress JSON `{ stage, progress, status, download_url }`
- `GET /api/jobs/{job_id}` — Polling fallback for job status
- `GET /api/jobs/{job_id}/download` — Downloads processed WebM / MP4 / PNG
