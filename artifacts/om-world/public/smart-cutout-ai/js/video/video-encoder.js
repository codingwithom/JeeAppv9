/* Smart Cutout AI — Video Encoder (MediaRecorder WebM VP9/VP8 / MP4) */
export function pickSupportedVideoMime(preferAlpha = true) {
  const candidates = preferAlpha
    ? ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"]
    : ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"];
  for (const m of candidates) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) return m;
  }
  return "";
}

export function createVideoRecorder(stream, { preferAlpha = true, bitrate = 3_000_000 } = {}) {
  const mimeType = pickSupportedVideoMime(preferAlpha);
  const options = mimeType ? { mimeType, videoBitsPerSecond: bitrate } : { videoBitsPerSecond: bitrate };
  const recorder = new MediaRecorder(stream, options);
  const chunks = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };
  return {
    recorder,
    mimeType: mimeType || "video/webm",
    stopAndGetBlob: () =>
      new Promise((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType || "video/webm" }));
        if (recorder.state !== "inactive") recorder.stop();
        else resolve(new Blob(chunks, { type: mimeType || "video/webm" }));
      }),
  };
}
