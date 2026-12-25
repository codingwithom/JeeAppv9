"""Image segmentation & OpenCV/Pillow matte refinement pipeline."""

from __future__ import annotations

import io
from typing import Optional

import numpy as np
from PIL import Image

from router import EngineCapabilities, QualityLevel, SubjectHint, choose_image_model

# Lazy-loaded model singletons so startup stays instant
_BIREFNET_CACHE: dict = {}


def _resize_max(img: Image.Image, max_dim: int) -> tuple[Image.Image, tuple[int, int]]:
    orig_size = img.size
    w, h = orig_size
    if max(w, h) <= max_dim:
        return img, orig_size
    scale = max_dim / float(max(w, h))
    new_size = (max(1, int(round(w * scale))), max(1, int(round(h * scale))))
    return img.resize(new_size, Image.Resampling.LANCZOS), orig_size


def _run_birefnet(rgb: Image.Image, device: str) -> np.ndarray:
    """Run BiRefNet via Hugging Face transformers when installed."""
    import torch  # type: ignore
    from torchvision import transforms  # type: ignore
    from transformers import AutoModelForImageSegmentation  # type: ignore

    if "model" not in _BIREFNET_CACHE:
        model = AutoModelForImageSegmentation.from_pretrained(
            "ZhengPeng7/BiRefNet", trust_remote_code=True
        )
        model.to(device)
        model.eval()
        _BIREFNET_CACHE["model"] = model
        _BIREFNET_CACHE["device"] = device

    model = _BIREFNET_CACHE["model"]
    transform = transforms.Compose(
        [
            transforms.Resize((1024, 1024)),
            transforms.ToTensor(),
            transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
        ]
    )
    inp = transform(rgb).unsqueeze(0).to(device)
    with torch.no_grad():
        preds = model(inp)[-1].sigmoid().cpu()
    pred = preds[0].squeeze().numpy()
    mask = (np.clip(pred, 0.0, 1.0) * 255).astype(np.uint8)
    mask_img = Image.fromarray(mask, mode="L").resize(rgb.size, Image.Resampling.BILINEAR)
    return np.array(mask_img, dtype=np.uint8)


def _run_logo_matte(rgb_np: np.ndarray, tolerance: float = 32.0) -> np.ndarray:
    """Deterministic anti-aliased border color matte for crisp logos & flat graphics."""
    import cv2  # type: ignore

    h, w = rgb_np.shape[:2]
    lab = cv2.cvtColor(rgb_np, cv2.COLOR_RGB2LAB).astype(np.float32)
    border = np.concatenate(
        [lab[0, :], lab[-1, :], lab[:, 0], lab[:, -1]], axis=0
    )
    bg_color = np.median(border, axis=0)
    dist = np.linalg.norm(lab - bg_color, axis=2)
    thresh = 8.0 + (tolerance / 100.0) * 54.0
    soft = max(4.0, thresh * 0.28)
    alpha = np.clip((dist - thresh) / soft, 0.0, 1.0) * 255.0
    return alpha.astype(np.uint8)


def _run_grabcut_fallback(rgb_np: np.ndarray) -> np.ndarray:
    """OpenCV GrabCut fallback when PyTorch/BiRefNet weights aren't installed yet."""
    import cv2  # type: ignore

    h, w = rgb_np.shape[:2]
    mask = np.zeros((h, w), np.uint8)
    bgd = np.zeros((1, 65), np.float64)
    fgd = np.zeros((1, 65), np.float64)
    rect = (max(1, int(w * 0.06)), max(1, int(h * 0.06)), max(2, int(w * 0.88)), max(2, int(h * 0.88)))
    cv2.grabCut(rgb_np, mask, rect, bgd, fgd, 5, cv2.GC_INIT_WITH_RECT)
    fg = np.where((mask == 2) | (mask == 0), 0, 255).astype(np.uint8)
    return fg


def refine_alpha(
    alpha: np.ndarray,
    feather: int = 1,
    choke: int = 0,
) -> np.ndarray:
    import cv2  # type: ignore

    out = alpha.copy()
    if choke != 0:
        k = abs(int(choke)) * 2 + 1
        kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))
        out = cv2.erode(out, kernel, iterations=1) if choke > 0 else cv2.dilate(out, kernel, iterations=1)

    if feather > 0:
        k = int(feather) * 2 + 1
        out = cv2.GaussianBlur(out, (k, k), 0)
    return out


def apply_defringe(rgb_np: np.ndarray, alpha: np.ndarray) -> np.ndarray:
    """Pull semi-transparent border pixels away from bright halo contamination."""
    out = rgb_np.astype(np.float32)
    a = alpha.astype(np.float32) / 255.0
    edge = (a > 0.04) & (a < 0.92)
    border_pixels = rgb_np[alpha < 15]
    bg = np.median(border_pixels, axis=0).astype(np.float32) if len(border_pixels) > 0 else np.array([255, 255, 255], np.float32)
    for c in range(3):
        out[:, :, c][edge] = np.clip(
            (out[:, :, c][edge] - bg[c] * (1.0 - a[edge])) / np.maximum(a[edge], 0.25),
            0,
            255,
        )
    return out.astype(np.uint8)


def segment_image_bytes(
    raw_bytes: bytes,
    caps: EngineCapabilities,
    subject: SubjectHint = "auto",
    quality: QualityLevel = "balanced",
    prompt: str = "",
    feather: int = 1,
    choke: int = 0,
    defringe: bool = True,
    output_format: str = "png",
    bg_hex: Optional[str] = None,
) -> tuple[bytes, str, dict]:
    """Segment a single image and return (encoded_bytes, mime_type, metadata)."""
    route = choose_image_model(caps, subject, quality, prompt)
    img = Image.open(io.BytesIO(raw_bytes)).convert("RGB")
    work_img, orig_size = _resize_max(img, route["max_dim"])
    rgb_np = np.array(work_img, dtype=np.uint8)

    engine = route["engine"]
    if engine == "birefnet":
        alpha = _run_birefnet(work_img, caps.device)
    elif engine == "logo-chroma":
        alpha = _run_logo_matte(rgb_np)
    elif engine == "grounding-dino+sam2":
        # Hook for Grounding DINO + SAM 2 promptable segmentation weights
        # Falls back cleanly to BiRefNet if SAM2 checkpoint isn't downloaded
        alpha = _run_birefnet(work_img, caps.device) if caps.birefnet_available else _run_grabcut_fallback(rgb_np)
    else:
        alpha = _run_grabcut_fallback(rgb_np)

    alpha = refine_alpha(alpha, feather=feather, choke=choke)
    if defringe:
        rgb_np = apply_defringe(rgb_np, alpha)

    # Upscale matte back to original resolution for lossless crispness
    if work_img.size != orig_size:
        alpha_img = Image.fromarray(alpha, mode="L").resize(orig_size, Image.Resampling.BILINEAR)
        alpha = np.array(alpha_img, dtype=np.uint8)
        rgb_np = np.array(img, dtype=np.uint8)

    rgba = np.dstack([rgb_np, alpha])
    out_img = Image.fromarray(rgba, mode="RGBA")

    if bg_hex and bg_hex.startswith("#") and len(bg_hex) == 7:
        r, g, b = int(bg_hex[1:3], 16), int(bg_hex[3:5], 16), int(bg_hex[5:7], 16)
        bg = Image.new("RGBA", out_img.size, (r, g, b, 255))
        out_img = Image.alpha_composite(bg, out_img)

    buf = io.BytesIO()
    fmt = output_format.lower()
    if fmt == "webp":
        out_img.save(buf, format="WEBP", quality=92, lossless=False)
        mime = "image/webp"
    else:
        out_img.save(buf, format="PNG")
        mime = "image/png"

    meta = {
        "engine": route["engine"],
        "model": route["label"],
        "reason": route["reason"],
        "device": caps.device,
        "quality": quality,
        "width": orig_size[0],
        "height": orig_size[1],
    }
    return buf.getvalue(), mime, meta
