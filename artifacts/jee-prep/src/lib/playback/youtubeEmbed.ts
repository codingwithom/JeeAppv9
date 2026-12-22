import { loadYouTubeApi } from "@/lib/youtube-api";

export const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

export function isYouTubeHostname(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return (
    h === "youtube.com" ||
    h === "www.youtube.com" ||
    h === "m.youtube.com" ||
    h === "music.youtube.com" ||
    h === "youtu.be" ||
    h === "www.youtu.be" ||
    h === "youtube-nocookie.com" ||
    h === "www.youtube-nocookie.com"
  );
}

/**
 * Extracts and validates an 11-character YouTube video ID from any supported YouTube URL or raw ID.
 */
export function normalizeYouTubeId(input?: string | null): string | null {
  if (!input || typeof input !== "string") return null;
  const trimmed = input.trim();
  if (YOUTUBE_ID_RE.test(trimmed)) return trimmed;
  if (trimmed.startsWith("yt:")) {
    const id = trimmed.slice(3).trim();
    return YOUTUBE_ID_RE.test(id) ? id : null;
  }
  try {
    const u = new URL(trimmed);
    if (!isYouTubeHostname(u.hostname)) return null;
    if (u.hostname.toLowerCase().endsWith("youtu.be")) {
      const id = u.pathname.slice(1).split(/[/?#]/)[0];
      return id && YOUTUBE_ID_RE.test(id) ? id : null;
    }
    const v = u.searchParams.get("v");
    if (v && YOUTUBE_ID_RE.test(v)) return v;
    const m = u.pathname.match(/^\/(?:embed|shorts|live|v)\/([a-zA-Z0-9_-]{11})/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

export function normalizeYouTubeUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${videoId}`;
}

export interface MountYouTubeOptions {
  videoId: string;
  host?: "https://www.youtube.com" | "https://www.youtube-nocookie.com";
  autoplay?: boolean;
  controls?: boolean;
  startTime?: number;
  events: {
    onReady?: (e: any) => void;
    onStateChange?: (e: any) => void;
    onError?: (e: any) => void;
  };
}

/**
 * Safely creates a fresh child <iframe> inside `container` with `referrerPolicy="strict-origin-when-cross-origin"`
 * and required `allow` permissions BEFORE setting `iframe.src`.
 *
 * This fixes BOTH:
 *  - YouTube Error 153 (missing HTTP Referer on initial iframe request)
 *  - React ref DOM detachment caused by YT.Player.destroy() replacing the container node
 */
export async function mountYouTubeIframePlayer(
  container: HTMLElement,
  opts: MountYouTubeOptions,
): Promise<{ player: any; iframe: HTMLIFrameElement }> {
  await loadYouTubeApi();
  const YT = (window as any).YT;
  if (!YT?.Player) {
    throw new Error("YouTube IFrame API failed to initialize");
  }

  const host = opts.host ?? "https://www.youtube.com";
  const params = new URLSearchParams({
    enablejsapi: "1",
    playsinline: "1",
    rel: "0",
    modestbranding: "1",
    iv_load_policy: "3",
    controls: opts.controls ? "1" : "0",
    autoplay: opts.autoplay ? "1" : "0",
  });

  if (opts.startTime && opts.startTime > 0) {
    params.set("start", String(Math.floor(opts.startTime)));
  }

  // Only pass origin when running on a valid http(s) origin (avoids mismatch on file:// / null)
  if (
    typeof window !== "undefined" &&
    window.location.origin &&
    window.location.origin !== "null" &&
    (window.location.protocol === "https:" || window.location.protocol === "http:")
  ) {
    params.set("origin", window.location.origin);
  }

  // Clear any previous child iframe cleanly without replacing React's wrapper container
  container.innerHTML = "";
  const iframe = document.createElement("iframe");
  iframe.style.width = "100%";
  iframe.style.height = "100%";
  iframe.style.border = "0";
  iframe.referrerPolicy = "strict-origin-when-cross-origin";
  iframe.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
  iframe.allow =
    "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen";
  iframe.allowFullscreen = true;
  iframe.title = "YouTube Video Player";
  iframe.src = `${host}/embed/${encodeURIComponent(opts.videoId)}?${params.toString()}`;
  container.appendChild(iframe);

  const player = new YT.Player(iframe, { events: opts.events });
  return { player, iframe };
}

export function destroyYouTubeIframePlayer(
  player: any | null,
  container: HTMLElement | null,
): void {
  if (player) {
    try {
      player.destroy();
    } catch {}
  }
  if (container) {
    container.innerHTML = "";
  }
}
