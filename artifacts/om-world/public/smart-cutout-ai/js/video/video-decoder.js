/* Smart Cutout AI — Video Metadata & Decoder Helper */
export async function loadVideoMetadata(file) {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "metadata";
  video.src = url;

  await new Promise((resolve, reject) => {
    video.onloadedmetadata = () => resolve();
    video.onerror = () => reject(new Error("Browser cannot decode this video codec."));
  });

  return {
    url,
    name: (file.name || "video").replace(/\.[^.]+$/, ""),
    duration: video.duration || 0,
    width: video.videoWidth || 640,
    height: video.videoHeight || 360,
    sizeBytes: file.size,
    estimatedMemoryMB: Math.round(((video.videoWidth * video.videoHeight * 4) / (1024 * 1024)) * 6),
    element: video,
  };
}
