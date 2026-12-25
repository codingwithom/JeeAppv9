/* Smart Cutout AI — Video Frame Processor */
import { applyMatteWithSpillReduction } from "../ai/image-matting.js";
import { extractLogoMask } from "../ai/logo-extraction.js";
import { refineMask } from "../ai/mask-refinement.js";

export function processVideoFrame({
  srcCanvas,
  outCanvas,
  alphaMask,
  defringe = true,
  feather = 1,
  background = { type: "solid", color: "#00FF00" },
}) {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  outCanvas.width = w;
  outCanvas.height = h;
  const sCtx = srcCanvas.getContext("2d");
  const oCtx = outCanvas.getContext("2d");
  const frameData = sCtx.getImageData(0, 0, w, h);

  const mask = alphaMask || extractLogoMask(frameData, { tolerance: 34, removeInnerHoles: false });
  const refined = refineMask(mask, w, h, { feather });
  const matted = applyMatteWithSpillReduction(frameData, refined, { defringe });

  const tmp = document.createElement("canvas");
  tmp.width = w;
  tmp.height = h;
  tmp.getContext("2d").putImageData(matted, 0, 0);

  oCtx.clearRect(0, 0, w, h);
  if (background?.type === "solid") {
    oCtx.fillStyle = background.color || "#FFFFFF";
    oCtx.fillRect(0, 0, w, h);
  }
  oCtx.drawImage(tmp, 0, 0);
  return { frameData, mask: refined };
}
