import type { BrowserCompatReport } from "./types.ts";

let cachedCompat: BrowserCompatReport | null = null;

/**
 * Zero-network browser media capability check.
 */
export function getBrowserCompat(hlsJsSupported = false, dashAdapterAvailable = false): BrowserCompatReport {
  if (typeof document === "undefined") {
    return {
      audio: { mp3: "", aac: "", m4a: "", ogg: "", opus: "", wav: "", hls: "" },
      video: { mp4: "", webm: "", ogv: "", hls: "" },
      mediaSource: false,
      nativeHls: false,
      hlsJsSupported,
      dashAdapterAvailable,
      pictureInPicture: false,
      fullscreen: false,
      webAudio: false,
    };
  }

  if (cachedCompat) {
    return {
      ...cachedCompat,
      hlsJsSupported: hlsJsSupported || cachedCompat.hlsJsSupported,
      dashAdapterAvailable: dashAdapterAvailable || cachedCompat.dashAdapterAvailable,
    };
  }

  const audio = document.createElement("audio");
  const video = document.createElement("video");

  const report: BrowserCompatReport = {
    audio: {
      mp3: audio.canPlayType('audio/mpeg; codecs="mp3"'),
      aac: audio.canPlayType('audio/aac'),
      m4a: audio.canPlayType('audio/mp4; codecs="mp4a.40.2"'),
      ogg: audio.canPlayType('audio/ogg; codecs="vorbis"'),
      opus: audio.canPlayType('audio/ogg; codecs="opus"'),
      wav: audio.canPlayType('audio/wav; codecs="1"'),
      hls: audio.canPlayType("application/vnd.apple.mpegurl"),
    },
    video: {
      mp4: video.canPlayType('video/mp4; codecs="avc1.42E01E, mp4a.40.2"'),
      webm: video.canPlayType('video/webm; codecs="vp9, opus"'),
      ogv: video.canPlayType('video/ogg; codecs="theora, vorbis"'),
      hls: video.canPlayType("application/vnd.apple.mpegurl"),
    },
    mediaSource: typeof window !== "undefined" && "MediaSource" in window,
    nativeHls: Boolean(
      video.canPlayType("application/vnd.apple.mpegurl") ||
      audio.canPlayType("application/vnd.apple.mpegurl")
    ),
    hlsJsSupported: hlsJsSupported || (typeof window !== "undefined" && "MediaSource" in window),
    dashAdapterAvailable,
    pictureInPicture: Boolean(document.pictureInPictureEnabled),
    fullscreen: Boolean(document.fullscreenEnabled),
    webAudio:
      typeof window !== "undefined" &&
      ("AudioContext" in window || "webkitAudioContext" in window),
  };

  cachedCompat = report;
  return report;
}
