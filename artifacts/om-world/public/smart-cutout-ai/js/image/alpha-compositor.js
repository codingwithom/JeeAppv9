/* Smart Cutout AI — Alpha Compositor */
export function compositeCutout(ctx, cutoutCanvas, width, height, background, origCanvas = null) {
  ctx.clearRect(0, 0, width, height);
  if (background?.type === "solid") {
    ctx.fillStyle = background.color || "#ffffff";
    ctx.fillRect(0, 0, width, height);
  } else if (background?.type === "gradient") {
    const g = ctx.createLinearGradient(0, 0, width, height);
    g.addColorStop(0, background.from || "#3B82F6");
    g.addColorStop(1, background.to || "#8B5CF6");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
  } else if (background?.type === "blur" && origCanvas) {
    ctx.save();
    ctx.filter = `blur(${background.blur || 14}px)`;
    ctx.drawImage(origCanvas, 0, 0, width, height);
    ctx.restore();
  } else if (background?.type === "image" && background.imageEl) {
    ctx.drawImage(background.imageEl, 0, 0, width, height);
  }
  ctx.drawImage(cutoutCanvas, 0, 0, width, height);
}
