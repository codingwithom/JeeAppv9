/* Smart Cutout AI — Image Engine (Load + Decode + Metadata at Full Resolution) */
export async function loadImageFile(file, maxDim = 2048) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not decode image file."));
      el.src = url;
    });

    const naturalWidth = img.naturalWidth;
    const naturalHeight = img.naturalHeight;
    let w = naturalWidth;
    let h = naturalHeight;
    if (maxDim && Math.max(w, h) > maxDim) {
      const scale = maxDim / Math.max(w, h);
      w = Math.round(w * scale);
      h = Math.round(h * scale);
    }

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0, w, h);
    const imageData = ctx.getImageData(0, 0, w, h);

    return {
      name: (file.name || "image").replace(/\.[^.]+$/, ""),
      mime: file.type || "image/png",
      sizeBytes: file.size,
      naturalWidth,
      naturalHeight,
      width: w,
      height: h,
      canvas,
      imageData,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}
