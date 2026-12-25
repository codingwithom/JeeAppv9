"""OM World — Multi-Model Background Removal Studio Backend (FastAPI + WebSocket)."""

from __future__ import annotations

import asyncio
import base64
import tempfile
import uuid
from pathlib import Path
from typing import Dict, Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse

from pipelines.image_pipeline import segment_image_bytes
from pipelines.video_pipeline import process_video_job
from router import QualityLevel, SubjectHint, detect_capabilities

app = FastAPI(title="OM World AI Background Removal API", version="2.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

TEMP_ROOT = Path(tempfile.gettempdir()) / "om_world_bg_jobs"
TEMP_ROOT.mkdir(parents=True, exist_ok=True)

JOBS: Dict[str, dict] = {}
JOB_SOCKETS: Dict[str, list[WebSocket]] = {}


async def _broadcast(job_id: str, payload: dict) -> None:
    sockets = JOB_SOCKETS.get(job_id, [])
    alive: list[WebSocket] = []
    for ws in sockets:
        try:
            await ws.send_json(payload)
            alive.append(ws)
        except Exception:
            pass
    JOB_SOCKETS[job_id] = alive


@app.get("/api/status")
def get_status():
    caps = detect_capabilities()
    return {
        "ok": True,
        "device": caps.device,
        "cuda_available": caps.cuda_available,
        "torch_installed": caps.torch_installed,
        "ffmpeg_installed": caps.ffmpeg_installed,
        "opencv_installed": caps.opencv_installed,
        "models": {
            "birefnet": caps.birefnet_available,
            "modnet": caps.modnet_available,
            "sam2": caps.sam2_available,
            "grounding_dino": caps.grounding_dino_available,
            "rvm": caps.rvm_available,
        },
        "default_quality": "balanced",
    }


@app.post("/api/segment/image")
async def segment_image(
    file: UploadFile = File(...),
    subject: SubjectHint = Form("auto"),
    quality: QualityLevel = Form("balanced"),
    prompt: str = Form(""),
    feather: int = Form(1),
    choke: int = Form(0),
    defringe: bool = Form(True),
    output_format: str = Form("png"),
    bg_hex: Optional[str] = Form(None),
):
    caps = detect_capabilities()
    if not caps.opencv_installed:
        raise HTTPException(
            status_code=503,
            detail="OpenCV is not installed on the backend. Run: pip install -r requirements.txt",
        )
    raw = await file.read()
    try:
        out_bytes, mime, meta = segment_image_bytes(
            raw_bytes=raw,
            caps=caps,
            subject=subject,
            quality=quality,
            prompt=prompt,
            feather=feather,
            choke=choke,
            defringe=defringe,
            output_format=output_format,
            bg_hex=bg_hex,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc

    return JSONResponse(
        {
            "ok": True,
            "mime": mime,
            "meta": meta,
            "image_base64": base64.b64encode(out_bytes).decode("ascii"),
        }
    )


@app.post("/api/segment/video")
async def segment_video(
    file: UploadFile = File(...),
    quality: QualityLevel = Form("balanced"),
    output_format: str = Form("webm"),
    bg_hex: str = Form("#FFFFFF"),
):
    caps = detect_capabilities()
    job_id = str(uuid.uuid4())
    ext = Path(file.filename or "input.mp4").suffix or ".mp4"
    input_path = TEMP_ROOT / f"{job_id}_in{ext}"
    out_ext = ".webm" if output_format == "webm" else ".mp4"
    output_path = TEMP_ROOT / f"{job_id}_out{out_ext}"

    input_path.write_bytes(await file.read())
    JOBS[job_id] = {
        "job_id": job_id,
        "status": "queued",
        "stage": "Queued for processing...",
        "progress": 2,
        "output_path": str(output_path),
        "mime": "video/webm" if output_format == "webm" else "video/mp4",
        "download_url": f"/api/jobs/{job_id}/download",
        "error": None,
        "meta": None,
    }

    loop = asyncio.get_running_loop()

    def _worker():
        def report(stage: str, pct: int):
            JOBS[job_id].update({"status": "running", "stage": stage, "progress": pct})
            asyncio.run_coroutine_threadsafe(_broadcast(job_id, JOBS[job_id]), loop)

        try:
            meta = process_video_job(
                input_path=input_path,
                output_path=output_path,
                caps=caps,
                quality=quality,
                output_format=output_format,
                bg_hex=bg_hex,
                on_progress=report,
            )
            JOBS[job_id].update({"status": "done", "stage": "Complete", "progress": 100, "meta": meta})
        except Exception as exc:
            JOBS[job_id].update({"status": "error", "stage": "Failed", "error": str(exc)})
        finally:
            asyncio.run_coroutine_threadsafe(_broadcast(job_id, JOBS[job_id]), loop)

    asyncio.get_running_loop().run_in_executor(None, _worker)
    return {"ok": True, "job_id": job_id, "ws_url": f"/ws/jobs/{job_id}"}


@app.get("/api/jobs/{job_id}")
def get_job(job_id: str):
    job = JOBS.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return job


@app.get("/api/jobs/{job_id}/download")
def download_job(job_id: str):
    job = JOBS.get(job_id)
    if not job or job.get("status") != "done":
        raise HTTPException(status_code=404, detail="Output not ready")
    path = Path(job["output_path"])
    if not path.exists():
        raise HTTPException(status_code=404, detail="Output file missing")
    return FileResponse(path, media_type=job["mime"], filename=f"om-world-nobg{path.suffix}")


@app.websocket("/ws/jobs/{job_id}")
async def job_ws(websocket: WebSocket, job_id: str):
    await websocket.accept()
    JOB_SOCKETS.setdefault(job_id, []).append(websocket)
    if job_id in JOBS:
        await websocket.send_json(JOBS[job_id])
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        if job_id in JOB_SOCKETS and websocket in JOB_SOCKETS[job_id]:
            JOB_SOCKETS[job_id].remove(websocket)
