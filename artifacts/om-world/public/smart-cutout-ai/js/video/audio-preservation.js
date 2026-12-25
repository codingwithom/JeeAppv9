/* Smart Cutout AI — Audio Stream Preservation Helper */
export function attachOriginalAudioIfSupported(videoEl, outputStream, { preserveAudio = true } = {}) {
  if (!preserveAudio || !videoEl || typeof videoEl.captureStream !== "function") {
    return { stream: outputStream, audioPreserved: false };
  }
  try {
    const srcStream = videoEl.captureStream();
    const audioTracks = srcStream.getAudioTracks();
    if (audioTracks.length === 0) return { stream: outputStream, audioPreserved: false };
    for (const track of audioTracks) outputStream.addTrack(track);
    return { stream: outputStream, audioPreserved: true };
  } catch {
    return { stream: outputStream, audioPreserved: false };
  }
}
