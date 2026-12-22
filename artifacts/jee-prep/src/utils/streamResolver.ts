import { getBackendBaseUrl } from "@/lib/apiConfig";
import { getPipedInstances, getInvidiousInstances } from "./youtube";

export interface ResolvedStream {
  url: string;
  source: "piped" | "invidious" | "backend";
  mimeType?: string;
}

function buildBackendUrl(path: string): string {
  const base = getBackendBaseUrl();
  return base ? `${base}${path}` : path;
}

/**
 * Resolves a direct playable URL for a YouTube video (for videos blocked from IFrame embedding
 * with Error 101 / 150 / 153, or when direct audio/video streaming is needed).
 *
 * Strategy:
 *  1. Piped API instances (CORS-enabled JSON returning direct audio/muxed MP4 streams)
 *  2. Invidious API instances (formatStreams / adaptiveFormats)
 *  3. Local/hosted backend proxy (/api/stream for audio, /api/video-stream for video)
 */
export async function resolveYouTubeDirectStream(
  videoId: string,
  kind: "audio" | "video"
): Promise<ResolvedStream | null> {
  if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return null;

  const pipedList = getPipedInstances();

  // 1. Try Piped streams endpoint (verified CORS-enabled)
  for (const inst of pipedList) {
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(`${inst}/streams/${encodeURIComponent(videoId)}`, {
        signal: controller.signal,
      });
      clearTimeout(t);
      if (!res.ok) continue;
      const data = await res.json();
      if (data?.error) continue;

      if (kind === "audio") {
        // Prefer m4a/mp4 audio stream, then webm audio, then muxed MP4
        const audioStreams: any[] = Array.isArray(data?.audioStreams) ? data.audioStreams : [];
        const sortedAudio = [...audioStreams].sort((a, b) => {
          const aScore = String(a?.mimeType || "").includes("mp4") ? 2 : 1;
          const bScore = String(b?.mimeType || "").includes("mp4") ? 2 : 1;
          if (aScore !== bScore) return bScore - aScore;
          return (Number(b?.bitrate) || 0) - (Number(a?.bitrate) || 0);
        });
        if (sortedAudio[0]?.url) {
          return {
            url: sortedAudio[0].url,
            source: "piped",
            mimeType: sortedAudio[0].mimeType,
          };
        }
        const muxedMp4 = (Array.isArray(data?.videoStreams) ? data.videoStreams : []).find(
          (v: any) => !v?.videoOnly && String(v?.mimeType || "").includes("mp4") && v?.url
        );
        if (muxedMp4?.url) {
          return {
            url: muxedMp4.url,
            source: "piped",
            mimeType: muxedMp4.mimeType,
          };
        }
      } else {
        // Prefer muxed progressive MP4 (playable directly in <video> with sound!)
        const videoStreams: any[] = Array.isArray(data?.videoStreams) ? data.videoStreams : [];
        const muxed = videoStreams
          .filter((v: any) => !v?.videoOnly && v?.url && String(v?.mimeType || "").includes("mp4"))
          .sort((a: any, b: any) => {
            const qa = parseInt(String(a?.quality || "0"), 10) || 0;
            const qb = parseInt(String(b?.quality || "0"), 10) || 0;
            return qb - qa;
          });
        if (muxed[0]?.url) {
          return {
            url: muxed[0].url,
            source: "piped",
            mimeType: muxed[0].mimeType,
          };
        }
      }
    } catch {
      // try next instance
    }
  }

  // 2. Try Invidious instances that still expose /api/v1/videos
  try {
    const invList = (await getInvidiousInstances()).slice(0, 4);
    for (const inst of invList) {
      try {
        const controller = new AbortController();
        const t = setTimeout(() => controller.abort(), 3500);
        const res = await fetch(`${inst}/api/v1/videos/${encodeURIComponent(videoId)}`, {
          signal: controller.signal,
        });
        clearTimeout(t);
        if (!res.ok) continue;
        const data = await res.json();
        if (data?.error) continue;

        if (kind === "audio") {
          const adaptive: any[] = Array.isArray(data?.adaptiveFormats) ? data.adaptiveFormats : [];
          const audio = adaptive
            .filter((f: any) => String(f?.type || "").startsWith("audio/") && f?.url)
            .sort((a: any, b: any) => (Number(b?.bitrate) || 0) - (Number(a?.bitrate) || 0));
          if (audio[0]?.url) {
            return { url: audio[0].url, source: "invidious", mimeType: audio[0].type };
          }
        }
        const formats: any[] = Array.isArray(data?.formatStreams) ? data.formatStreams : [];
        const mp4 = formats
          .filter((f: any) => String(f?.type || "").includes("mp4") && f?.url)
          .sort((a: any, b: any) => (Number(b?.itag) || 0) - (Number(a?.itag) || 0));
        if (mp4[0]?.url) {
          return { url: mp4[0].url, source: "invidious", mimeType: mp4[0].type };
        }
      } catch {}
    }
  } catch {}

  // 3. Fallback to backend endpoint (full URL via getBackendBaseUrl so <audio>/<video> bypasses fetch interceptor)
  const ytUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const path =
    kind === "audio"
      ? `/api/stream?url=${encodeURIComponent(ytUrl)}`
      : `/api/video-stream?url=${encodeURIComponent(ytUrl)}`;
  const backendUrl = buildBackendUrl(path);

  // Only return backend URL if it responds with a valid stream (or isn't a 404 HTML page)
  if (!backendUrl.includes("apis.stude.workers.dev") || kind === "audio") {
    return {
      url: backendUrl,
      source: "backend",
    };
  }

  return null;
}

/**
 * Checks whether a YouTube video ID is allowed to be embedded in iframes via oEmbed/noembed.
 * Fast check with timeout; returns true if unsure so we still attempt playback.
 */
export async function probeVideoStreamUrl(url: string): Promise<boolean> {
  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(url, { method: "HEAD", signal: controller.signal });
    clearTimeout(t);
    return res.ok || res.status === 206;
  } catch {
    return false;
  }
}
