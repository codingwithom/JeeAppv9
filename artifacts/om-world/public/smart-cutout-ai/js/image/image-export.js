/* Smart Cutout AI — Image Export (PNG, WebP, Clipboard — 100% Local) */
export function exportCanvas(canvas, filename = "smart-cutout", format = "png", quality = 0.96) {
  const mime = format === "webp" ? "image/webp" : "image/png";
  const a = document.createElement("a");
  a.download = `${filename}-cutout.${format}`;
  a.href = canvas.toDataURL(mime, quality);
  a.click();
}

export async function copyCanvasToClipboard(canvas) {
  if (!navigator.clipboard || typeof ClipboardItem === "undefined") {
    throw new Error("Clipboard image copy is unavailable in this browser.");
  }
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Failed to encode PNG.");
  await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
  return true;
}
