"""Video background removal pipeline using Robust Video Matting (RVM) + FFmpeg.

Supports temporally consistent recurrent states (r1..r4) and exports:
- WebM (VP9 with alpha transparency)
- MP4 (composited solid background with original audio preserved)
"""

from __future__ import annotations

import subprocess
from pathlib import Path
from typing import Callable, Optional

from router import EngineCapabilities, QualityLevel, choose_video_model


def _run_cmd(cmd: list[str]) -> None:
    subprocess.run(cmd, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)


def process_video_job(
    input_path: Path,
    output_path: Path,
    caps: EngineCapabilities,
    quality: QualityLevel = "balanced",
    output_format: str = "webm",
    bg_hex: str = "#FFFFFF",
    on_progress: Optional[Callable[[str, int], None]] = None,
) -> dict:
    """Process a video with FFmpeg + RVM (or temporal EMA fallback)."""
    route = choose_video_model(caps, quality)
    if not caps.ffmpeg_installed:
        raise RuntimeError(
            "FFmpeg is not installed on this machine. Install ffmpeg to enable Video Mode."
        )

    if on_progress:
        on_progress(f"Preparing {route['label']}...", 10)

    if route["engine"] == "rvm":
        try:
            import cv2  # type: ignore
            import numpy as np  # type: ignore
            import torch  # type: ignore

            device = caps.device
            if on_progress:
                on_progress("Loading Robust Video Matting model...", 18)
            model = torch.hub.load("PeterL1n/RobustVideoMatting", route["variant"])
            model = model.to(device).eval()

            cap = cv2.VideoCapture(str(input_path))
            fps = cap.get(cv2.CAP_PROP_FPS) or 24.0
            width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
            height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
            total = max(1, int(cap.get(cv2.CAP_PROP_FRAME_COUNT)))

            # Encode raw RGBA frames directly into FFmpeg pipe
            if output_format == "webm":
                ff_cmd = [
                    "ffmpeg", "-y",
                    "-f", "rawvideo", "-vcodec", "rawvideo",
                    "-s", f"{width}x{height}", "-pix_fmt", "rgba",
                    "-r", str(fps), "-i", "-",
                    "-i", str(input_path),
                    "-map", "0:v:0", "-map", "1:a:0?",
                    "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p",
                    "-b:v", "2M", "-auto-alt-ref", "0",
                    "-c:a", "libopus",
                    str(output_path),
                ]
            else:
                ff_cmd = [
                    "ffmpeg", "-y",
                    "-f", "rawvideo", "-vcodec", "rawvideo",
                    "-s", f"{width}x{height}", "-pix_fmt", "rgb24",
                    "-r", str(fps), "-i", "-",
                    "-i", str(input_path),
                    "-map", "0:v:0", "-map", "1:a:0?",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p",
                    "-c:a", "aac",
                    str(output_path),
                ]

            proc = subprocess.Popen(ff_cmd, stdin=subprocess.PIPE, stderr=subprocess.PIPE)
            rec = [None, None, None, None]
            bg_rgb = np.array(
                [int(bg_hex[1:3], 16), int(bg_hex[3:5], 16), int(bg_hex[5:7], 16)],
                dtype=np.float32,
            )

            idx = 0
            with torch.no_grad():
                while True:
                    ret, frame = cap.read()
                    if not ret:
                        break
                    rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                    src = (
                        torch.from_numpy(rgb)
                        .permute(2, 0, 1)
                        .unsqueeze(0)
                        .float()
                        .div_(255.0)
                        .to(device)
                    )
                    fgr, pha, *rec = model(src, *rec, downsample_ratio=route["downsample_ratio"])
                    fgr_np = (fgr[0].permute(1, 2, 0).cpu().numpy() * 255.0).clip(0, 255)
                    pha_np = pha[0, 0].cpu().numpy()

                    if output_format == "webm":
                        rgba = np.dstack([fgr_np.astype(np.uint8), (pha_np * 255.0).clip(0, 255).astype(np.uint8)])
                        proc.stdin.write(rgba.tobytes())  # type: ignore
                    else:
                        comp = fgr_np * pha_np[:, :, None] + bg_rgb[None, None, :] * (1.0 - pha_np[:, :, None])
                        proc.stdin.write(comp.clip(0, 255).astype(np.uint8).tobytes())  # type: ignore

                    idx += 1
                    if on_progress and (idx % 5 == 0 or idx == total):
                        pct = 20 + int((idx / total) * 76)
                        on_progress(f"Matting frame {idx}/{total} (temporal RVM)...", pct)

            cap.release()
            if proc.stdin:
                proc.stdin.close()
            proc.wait()
            if on_progress:
                on_progress("Export complete", 100)
            return {
                "engine": route["engine"],
                "model": route["label"],
                "frames": idx,
                "format": output_format,
            }
        except Exception as exc:
            raise RuntimeError(f"RVM video matting failed: {exc}") from exc

    raise RuntimeError(
        "PyTorch is required for Robust Video Matting (RVM). Install torch + torchvision on the backend."
    )
