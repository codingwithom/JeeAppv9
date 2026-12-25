"""Intelligent model router for OM World Background Removal Studio.

Key architectural principle: don't force one model to do everything.
- Human hair / portraits  -> BiRefNet (high/balanced) or MODNet (fast)
- Objects / animals / text prompts -> Grounding DINO + SAM 2
- Video temporal consistency -> Robust Video Matting (RVM)
"""

from __future__ import annotations

import importlib.util
import shutil
from dataclasses import dataclass
from typing import Literal

QualityLevel = Literal["fast", "balanced", "high"]
SubjectHint = Literal["auto", "human", "object", "logo"]


@dataclass
class EngineCapabilities:
    device: str
    cuda_available: bool
    torch_installed: bool
    ffmpeg_installed: bool
    opencv_installed: bool
    birefnet_available: bool
    modnet_available: bool
    sam2_available: bool
    grounding_dino_available: bool
    rvm_available: bool


def _has_module(name: str) -> bool:
    return importlib.util.find_spec(name) is not None


def detect_capabilities() -> EngineCapabilities:
    torch_ok = _has_module("torch")
    cuda_ok = False
    if torch_ok:
        try:
            import torch  # type: ignore

            cuda_ok = bool(torch.cuda.is_available())
        except Exception:
            cuda_ok = False

    transformers_ok = _has_module("transformers")
    return EngineCapabilities(
        device="cuda" if cuda_ok else "cpu",
        cuda_available=cuda_ok,
        torch_installed=torch_ok,
        ffmpeg_installed=shutil.which("ffmpeg") is not None,
        opencv_installed=_has_module("cv2"),
        birefnet_available=torch_ok and transformers_ok,
        modnet_available=torch_ok,
        sam2_available=torch_ok and _has_module("sam2"),
        grounding_dino_available=torch_ok and (_has_module("groundingdino") or transformers_ok),
        rvm_available=torch_ok,
    )


def choose_image_model(
    caps: EngineCapabilities,
    subject: SubjectHint,
    quality: QualityLevel,
    prompt: str = "",
) -> dict:
    """Select the optimal model and working resolution based on subject, prompt & quality."""
    max_dim = {"fast": 768, "balanced": 1024, "high": 1600}[quality]

    # Text prompt present -> Grounding DINO + SAM 2
    if prompt.strip() and subject != "logo":
        if caps.grounding_dino_available and caps.sam2_available:
            return {
                "engine": "grounding-dino+sam2",
                "label": "Grounding DINO + SAM 2",
                "max_dim": max_dim,
                "reason": f"Prompted detection for '{prompt.strip()}'",
            }
        return {
            "engine": "opencv-grabcut",
            "label": "OpenCV GrabCut Fallback",
            "max_dim": max_dim,
            "reason": "Install torch + transformers + sam2 for Grounding DINO + SAM 2",
        }

    # Human / portrait hair matting -> BiRefNet (balanced/high) or MODNet (fast)
    if subject == "human":
        if quality in ("balanced", "high") and caps.birefnet_available:
            return {
                "engine": "birefnet",
                "label": "BiRefNet",
                "max_dim": max_dim,
                "reason": "High-detail human hair & portrait matting",
            }
        if caps.modnet_available:
            return {
                "engine": "modnet",
                "label": "MODNet",
                "max_dim": min(max_dim, 1024),
                "reason": "Fast portrait matting",
            }
        return {
            "engine": "opencv-grabcut",
            "label": "OpenCV GrabCut Fallback",
            "max_dim": max_dim,
            "reason": "Install torch + transformers for BiRefNet / MODNet",
        }

    # Logo / flat graphics -> fast deterministic matte
    if subject == "logo":
        return {
            "engine": "logo-chroma",
            "label": "Logo Edge Matte (OpenCV)",
            "max_dim": max(max_dim, 1280),
            "reason": "Crisp anti-aliased edge matte for flat graphics & logos",
        }

    # Auto / universal object & animal -> BiRefNet if available, else GrabCut
    if caps.birefnet_available:
        return {
            "engine": "birefnet",
            "label": "BiRefNet",
            "max_dim": max_dim,
            "reason": "Universal high-detail foreground extraction",
        }

    return {
        "engine": "opencv-grabcut",
        "label": "OpenCV GrabCut Fallback",
        "max_dim": max_dim,
        "reason": "Fallback active — install torch + transformers for BiRefNet",
    }


def choose_video_model(caps: EngineCapabilities, quality: QualityLevel) -> dict:
    downsample = {"fast": 0.25, "balanced": 0.4, "high": 0.6}[quality]
    if caps.rvm_available:
        variant = "resnet50" if quality == "high" else "mobilenetv3"
        return {
            "engine": "rvm",
            "label": f"Robust Video Matting ({variant})",
            "variant": variant,
            "downsample_ratio": downsample,
            "reason": "Temporally consistent recurrent video matting",
        }
    return {
        "engine": "frame-ema-fallback",
        "label": "Frame Matte + EMA Smoothing",
        "variant": "fallback",
        "downsample_ratio": downsample,
        "reason": "Install PyTorch for Robust Video Matting (RVM)",
    }
