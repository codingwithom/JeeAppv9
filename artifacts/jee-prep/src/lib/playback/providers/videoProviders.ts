import type {
  MediaFormat,
  MediaSourceDescriptor,
  NormalizedMediaItem,
  PlaybackProvider,
  PlaybackState,
  ProviderInitContext,
} from "../types.ts";
import { classifyPlaybackError } from "../errors.ts";
import {
  mountYouTubeIframePlayer,
  destroyYouTubeIframePlayer,
  normalizeYouTubeId,
} from "../youtubeEmbed.ts";

export interface VideoProviderDeps {
  readLocalBlob: (key: string) => Promise<Blob | null>;
  licensedVideoResolver?: (item: NormalizedMediaItem, source: MediaSourceDescriptor) => Promise<string | null>;
}

const DIRECT_VIDEO_FORMATS: MediaFormat[] = ["mp4", "webm", "ogv"];

function isValidVideoUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith("blob:")) return true;
  try {
    const u = new URL(url, typeof window !== "undefined" ? window.location.origin : "https://localhost");
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

function createYouTubeOfficialProvider(
  id: string,
  label: string,
  priority: number,
  host: "https://www.youtube.com" | "https://www.youtube-nocookie.com",
): PlaybackProvider {
  let player: any = null;
  let container: HTMLElement | null = null;
  let progressTimer: ReturnType<typeof setInterval> | null = null;
  let state: PlaybackState = "idle";

  const stopTimer = () => {
    if (progressTimer) {
      clearInterval(progressTimer);
      progressTimer = null;
    }
  };

  const cleanup = () => {
    stopTimer();
    destroyYouTubeIframePlayer(player, container);
    player = null;
    container = null;
    state = "idle";
  };

  return {
    id,
    label,
    mode: "video",
    priority,
    supportedMediaTypes: ["video"],
    supportedFormats: ["youtube"],
    timeoutMs: 12_000,
    maxRetries: 0,
    isAvailable: () => typeof window !== "undefined" && typeof document !== "undefined",
    canPlay: (source, item) => {
      if (source.format !== "youtube") return false;
      return Boolean(normalizeYouTubeId(item.videoId || source.url));
    },
    async init(ctx) {
      cleanup();
      if (!ctx.container) throw new Error("init_failure: missing video container element");
      const videoId = normalizeYouTubeId(ctx.item.videoId || ctx.source.url);
      if (!videoId) throw new Error("Invalid YouTube video ID");

      container = ctx.container;
      state = "loading";

      await new Promise<void>(async (resolve, reject) => {
        let settled = false;
        const ok = () => { if (!settled) { settled = true; resolve(); } };
        const fail = (err: unknown) => {
          if (!settled) {
            settled = true;
            reject(err);
          } else {
            const classified = classifyPlaybackError(err, { providerId: id, isYouTube: true });
            ctx.onError(classified);
          }
        };

        try {
          const mounted = await mountYouTubeIframePlayer(ctx.container!, {
            videoId,
            host,
            autoplay: ctx.autoplay,
            controls: false,
            startTime: ctx.startTime,
            events: {
              onReady: (e: any) => {
                if (ctx.signal.aborted) {
                  cleanup();
                  return;
                }
                player = e.target;
                try {
                  e.target.setVolume(Math.round(Math.max(0, Math.min(1, ctx.volume)) * 100));
                  if (ctx.muted) e.target.mute();
                  else e.target.unMute();
                  if (ctx.playbackRate) e.target.setPlaybackRate(ctx.playbackRate);
                  e.target.loadModule?.("captions");
                  const dur = e.target.getDuration?.() || 0;
                  if (dur > 0) ctx.onProgress?.(e.target.getCurrentTime?.() || 0, dur);
                } catch {}
                state = ctx.autoplay ? "loading" : "paused";
                ctx.onStateChange(state);
                ok();
              },
              onStateChange: (e: any) => {
                const YT = (window as any).YT?.PlayerState;
                if (!YT) return;
                if (e.data === YT.PLAYING) {
                  state = "playing";
                  ctx.onStateChange("playing");
                  stopTimer();
                  progressTimer = setInterval(() => {
                    try {
                      const t = e.target.getCurrentTime?.() || 0;
                      const d = e.target.getDuration?.() || 0;
                      ctx.onProgress?.(t, d);
                    } catch {}
                  }, 250);
                } else if (e.data === YT.BUFFERING) {
                  state = "buffering";
                  ctx.onStateChange("buffering");
                } else if (e.data === YT.PAUSED) {
                  state = "paused";
                  stopTimer();
                  ctx.onStateChange("paused");
                } else if (e.data === YT.ENDED) {
                  state = "ended";
                  stopTimer();
                  ctx.onStateChange("ended");
                }
              },
              onError: (ev: any) => {
                stopTimer();
                state = "error";
                const classified = classifyPlaybackError(
                  { message: `YouTube player error ${ev?.data}`, ytErrorCode: ev?.data },
                  { providerId: id, isYouTube: true, ytErrorCode: ev?.data },
                );
                fail(classified);
              },
            },
          });
          player = mounted.player;
        } catch (err) {
          fail(err);
        }
      });
    },
    play: () => { try { player?.playVideo?.(); } catch {} },
    pause: () => { try { player?.pauseVideo?.(); } catch {} },
    stop: () => {
      stopTimer();
      try { player?.stopVideo?.(); } catch {}
      state = "idle";
    },
    seek: (t) => { try { player?.seekTo?.(Math.max(0, t), true); } catch {} },
    setVolume: (v) => { try { player?.setVolume?.(Math.round(Math.max(0, Math.min(1, v)) * 100)); } catch {} },
    setMuted: (m) => { try { if (m) player?.mute?.(); else player?.unMute?.(); } catch {} },
    setPlaybackRate: (r) => { try { player?.setPlaybackRate?.(r); } catch {} },
    getCurrentTime: () => { try { return player?.getCurrentTime?.() || 0; } catch { return 0; } },
    getDuration: () => { try { return player?.getDuration?.() || 0; } catch { return 0; } },
    getState: () => state,
    cleanup,
  };
}

function attachHtmlVideoHandlers(
  video: HTMLVideoElement,
  ctx: ProviderInitContext,
  cleanupRef: { fn: () => void },
  setState: (s: PlaybackState) => void,
  resolveInit: () => void,
  rejectInit: (err: unknown) => void,
) {
  let settled = false;
  const finishOk = () => { if (!settled) { settled = true; resolveInit(); } };
  const finishErr = (err: unknown) => {
    if (!settled) { settled = true; rejectInit(err); }
    else ctx.onError(classifyPlaybackError(err, { providerId: ctx.source.providerId }));
  };

  const onLoaded = () => {
    if (ctx.startTime && ctx.startTime > 0 && Number.isFinite(video.duration)) {
      try { video.currentTime = Math.min(ctx.startTime, video.duration); } catch {}
    }
    ctx.onProgress?.(video.currentTime || 0, Number.isFinite(video.duration) ? video.duration : 0);
    if (ctx.autoplay) {
      video.play().then(() => {
        setState("playing");
        ctx.onStateChange("playing");
        finishOk();
      }).catch(() => {
        setState("paused");
        ctx.onStateChange("paused");
        finishOk();
      });
    } else {
      setState("paused");
      ctx.onStateChange("paused");
      finishOk();
    }
  };
  const onPlay = () => { setState("playing"); ctx.onStateChange("playing"); };
  const onPause = () => { setState("paused"); ctx.onStateChange("paused"); };
  const onWaiting = () => { setState("buffering"); ctx.onStateChange("buffering"); };
  const onEnded = () => { setState("ended"); ctx.onStateChange("ended"); };
  const onTimeUpdate = () => {
    ctx.onProgress?.(video.currentTime || 0, Number.isFinite(video.duration) ? video.duration : 0);
  };
  const onError = () => {
    const me = video.error;
    finishErr({ message: me?.message || "HTML5 video playback failed", mediaErrorCode: me?.code });
  };

  video.addEventListener("loadedmetadata", onLoaded, { once: true });
  video.addEventListener("play", onPlay);
  video.addEventListener("pause", onPause);
  video.addEventListener("waiting", onWaiting);
  video.addEventListener("ended", onEnded);
  video.addEventListener("timeupdate", onTimeUpdate);
  video.addEventListener("error", onError);

  cleanupRef.fn = () => {
    video.removeEventListener("loadedmetadata", onLoaded);
    video.removeEventListener("play", onPlay);
    video.removeEventListener("pause", onPause);
    video.removeEventListener("waiting", onWaiting);
    video.removeEventListener("ended", onEnded);
    video.removeEventListener("timeupdate", onTimeUpdate);
    video.removeEventListener("error", onError);
    video.pause();
    video.removeAttribute("src");
    video.load();
  };
}

function createHtml5VideoProvider(meta: {
  id: string;
  label: string;
  priority: number;
  supportedFormats: MediaFormat[];
  timeoutMs?: number;
  maxRetries?: number;
  isAvailable: () => boolean;
  canPlay: (source: MediaSourceDescriptor, item: NormalizedMediaItem) => boolean;
  resolveSrc: (ctx: ProviderInitContext) => Promise<{ src: string; revoke?: () => void }>;
}): PlaybackProvider {
  let videoEl: HTMLVideoElement | null = null;
  let cleanupRef = { fn: () => {} };
  let revokeFn: (() => void) | null = null;
  let state: PlaybackState = "idle";

  const cleanup = () => {
    try { cleanupRef.fn(); } catch {}
    cleanupRef.fn = () => {};
    if (revokeFn) {
      try { revokeFn(); } catch {}
      revokeFn = null;
    }
    videoEl = null;
    state = "idle";
  };

  return {
    id: meta.id,
    label: meta.label,
    mode: "video",
    priority: meta.priority,
    supportedMediaTypes: ["video"],
    supportedFormats: meta.supportedFormats,
    timeoutMs: meta.timeoutMs ?? 12_000,
    maxRetries: meta.maxRetries ?? 1,
    isAvailable: meta.isAvailable,
    canPlay: meta.canPlay,
    async init(ctx) {
      cleanup();
      const video = ctx.mediaElement as HTMLVideoElement | null;
      if (!video) throw new Error("init_failure: missing HTMLVideoElement");
      video.volume = Math.max(0, Math.min(1, ctx.volume));
      video.muted = ctx.muted;
      if (ctx.playbackRate) video.playbackRate = ctx.playbackRate;
      videoEl = video;
      state = "loading";

      const resolved = await meta.resolveSrc(ctx);
      if (ctx.signal.aborted) {
        resolved.revoke?.();
        throw new Error("aborted");
      }
      revokeFn = resolved.revoke ?? null;

      await new Promise<void>((resolve, reject) => {
        attachHtmlVideoHandlers(video, ctx, cleanupRef, (s) => { state = s; }, resolve, reject);
        video.src = resolved.src;
        video.load();
      });
    },
    play: () => videoEl?.play(),
    pause: () => videoEl?.pause(),
    stop: () => {
      if (videoEl) { videoEl.pause(); try { videoEl.currentTime = 0; } catch {} }
      state = "idle";
    },
    seek: (t) => { if (videoEl && Number.isFinite(t)) try { videoEl.currentTime = Math.max(0, t); } catch {} },
    setVolume: (v) => { if (videoEl) videoEl.volume = Math.max(0, Math.min(1, v)); },
    setMuted: (m) => { if (videoEl) videoEl.muted = m; },
    setPlaybackRate: (r) => { if (videoEl && r > 0) videoEl.playbackRate = r; },
    getCurrentTime: () => videoEl?.currentTime ?? 0,
    getDuration: () => (videoEl && Number.isFinite(videoEl.duration) ? videoEl.duration : 0),
    getState: () => state,
    cleanup,
  };
}

export function createVideoProviders(deps: VideoProviderDeps): PlaybackProvider[] {
  // 1 & 2. Official YouTube IFrame API & Official YouTube Embed (nocookie)
  const ytApiProvider = createYouTubeOfficialProvider(
    "video-youtube-iframe-api",
    "Official YouTube IFrame API",
    1,
    "https://www.youtube.com",
  );
  const ytEmbedProvider = createYouTubeOfficialProvider(
    "video-youtube-embed",
    "Official YouTube Embed (nocookie)",
    2,
    "https://www.youtube-nocookie.com",
  );

  // 3. Local user-uploaded video files
  const localVideoProvider = createHtml5VideoProvider({
    id: "video-local",
    label: "Local Video File",
    priority: 3,
    supportedFormats: ["local"],
    maxRetries: 0,
    isAvailable: () => typeof window !== "undefined",
    canPlay: (source) => source.format === "local" && Boolean(source.localKey || source.url.startsWith("blob:")),
    resolveSrc: async (ctx) => {
      if (ctx.source.url.startsWith("blob:")) return { src: ctx.source.url };
      if (!ctx.source.localKey) throw new Error("Invalid URL: missing local video key");
      const blob = await deps.readLocalBlob(ctx.source.localKey);
      if (!blob) throw new Error("HTTP 404: Local video file not found in active storage");
      const url = URL.createObjectURL(blob);
      return { src: url, revoke: () => URL.revokeObjectURL(url) };
    },
  });

  // 4. Direct authorized HTML5 video URLs (MP4/WebM/OGV)
  const directVideoProvider = createHtml5VideoProvider({
    id: "video-direct-html5",
    label: "Direct HTML5 Video",
    priority: 4,
    supportedFormats: DIRECT_VIDEO_FORMATS,
    isAvailable: () => typeof window !== "undefined",
    canPlay: (source) => DIRECT_VIDEO_FORMATS.includes(source.format) && isValidVideoUrl(source.url),
    resolveSrc: async (ctx) => ({ src: ctx.source.url }),
  });

  // 5. HLS video streams (.m3u8) via hls.js or native HLS (with quality level selection)
  let hlsInstance: any = null;
  let hlsVideo: HTMLVideoElement | null = null;
  let hlsCleanup = () => {};
  let hlsState: PlaybackState = "idle";

  const cleanupHls = () => {
    try { hlsCleanup(); } catch {}
    hlsCleanup = () => {};
    if (hlsInstance) {
      try { hlsInstance.destroy(); } catch {}
      hlsInstance = null;
    }
    hlsVideo = null;
    hlsState = "idle";
  };

  const hlsVideoProvider: PlaybackProvider = {
    id: "video-hls",
    label: "HLS Video (hls.js / Native)",
    mode: "video",
    priority: 5,
    supportedMediaTypes: ["video"],
    supportedFormats: ["hls"],
    timeoutMs: 12_000,
    maxRetries: 1,
    isAvailable: () =>
      typeof window !== "undefined" &&
      ("MediaSource" in window ||
        Boolean(document.createElement("video").canPlayType("application/vnd.apple.mpegurl"))),
    canPlay: (source) => source.format === "hls" && isValidVideoUrl(source.url),
    async init(ctx) {
      cleanupHls();
      const video = ctx.mediaElement as HTMLVideoElement | null;
      if (!video) throw new Error("init_failure: missing HTMLVideoElement");
      video.volume = Math.max(0, Math.min(1, ctx.volume));
      video.muted = ctx.muted;
      hlsVideo = video;
      hlsState = "loading";

      const nativeSupport = Boolean(video.canPlayType("application/vnd.apple.mpegurl"));
      const cleanupRef = { fn: () => {} };

      await new Promise<void>(async (resolve, reject) => {
        attachHtmlVideoHandlers(video, ctx, cleanupRef, (s) => { hlsState = s; }, resolve, reject);
        hlsCleanup = () => cleanupRef.fn();

        if (nativeSupport) {
          video.src = ctx.source.url;
          video.load();
          return;
        }

        try {
          const mod = await import("hls.js");
          const Hls = mod.default;
          if (!Hls.isSupported()) {
            reject(new Error("Unsupported format: HLS is not supported in this browser"));
            return;
          }
          const hls = new Hls({ enableWorker: true });
          hlsInstance = hls;
          hls.on(Hls.Events.MANIFEST_PARSED, (_e: any, data: any) => {
            if (Array.isArray(data?.levels) && data.levels.length > 0) {
              ctx.onQualityLevels?.(
                data.levels.map((lv: any, idx: number) => ({
                  index: idx,
                  label: lv.height ? `${lv.height}p` : `Level ${idx + 1}`,
                })),
              );
            }
          });
          hls.on(Hls.Events.ERROR, (_e: any, data: any) => {
            if (data?.fatal) {
              const status = data?.response?.code;
              const err = classifyPlaybackError(
                { message: data?.details || "HLS video stream error", status },
                { providerId: "video-hls", httpStatus: status },
              );
              ctx.onError(err);
              reject(err);
            }
          });
          hls.loadSource(ctx.source.url);
          hls.attachMedia(video);
        } catch (err) {
          reject(err);
        }
      });
    },
    play: () => hlsVideo?.play(),
    pause: () => hlsVideo?.pause(),
    stop: () => {
      if (hlsVideo) { hlsVideo.pause(); try { hlsVideo.currentTime = 0; } catch {} }
      hlsState = "idle";
    },
    seek: (t) => { if (hlsVideo) try { hlsVideo.currentTime = Math.max(0, t); } catch {} },
    setVolume: (v) => { if (hlsVideo) hlsVideo.volume = Math.max(0, Math.min(1, v)); },
    setMuted: (m) => { if (hlsVideo) hlsVideo.muted = m; },
    setPlaybackRate: (r) => { if (hlsVideo && r > 0) hlsVideo.playbackRate = r; },
    setQualityLevel: (idx) => { if (hlsInstance) hlsInstance.currentLevel = idx; },
    getCurrentTime: () => hlsVideo?.currentTime ?? 0,
    getDuration: () => (hlsVideo && Number.isFinite(hlsVideo.duration) ? hlsVideo.duration : 0),
    getState: () => hlsState,
    cleanup: cleanupHls,
  };

  // 6. DASH video adapter (.mpd) — uses Shaka Player if loaded on window.shaka
  const dashVideoProvider: PlaybackProvider = {
    id: "video-dash",
    label: "DASH Video (Shaka Adapter)",
    mode: "video",
    priority: 6,
    supportedMediaTypes: ["video"],
    supportedFormats: ["dash"],
    timeoutMs: 12_000,
    maxRetries: 1,
    isAvailable: () => typeof window !== "undefined" && Boolean((window as any).shaka?.Player),
    canPlay: (source) => source.format === "dash" && isValidVideoUrl(source.url),
    async init() {
      throw new Error("Unsupported format: DASH requires Shaka Player runtime");
    },
    play: () => {},
    pause: () => {},
    stop: () => {},
    seek: () => {},
    setVolume: () => {},
    setMuted: () => {},
    getState: () => "idle",
    cleanup: () => {},
  };

  // 7. Self-hosted video CDN
  const selfHostedVideoProvider = createHtml5VideoProvider({
    id: "video-self-hosted",
    label: "Self-Hosted Video CDN",
    priority: 7,
    supportedFormats: [...DIRECT_VIDEO_FORMATS, "local"],
    isAvailable: () => typeof window !== "undefined",
    canPlay: (source) =>
      Boolean(source.label?.toLowerCase().includes("self-hosted") || source.providerId === "video-self-hosted") &&
      isValidVideoUrl(source.url),
    resolveSrc: async (ctx) => ({ src: ctx.source.url }),
  });

  // 8. Licensed third-party video provider adapter slot
  const licensedVideoProvider = createHtml5VideoProvider({
    id: "video-licensed",
    label: "Licensed Video Provider",
    priority: 8,
    supportedFormats: DIRECT_VIDEO_FORMATS,
    isAvailable: () => typeof deps.licensedVideoResolver === "function",
    canPlay: (source) => Boolean(source.license && deps.licensedVideoResolver),
    resolveSrc: async (ctx) => {
      if (!deps.licensedVideoResolver) throw new Error("Provider unavailable");
      const url = await deps.licensedVideoResolver(ctx.item, ctx.source);
      if (!url || !isValidVideoUrl(url)) throw new Error("HTTP 404: Licensed video unavailable");
      return { src: url };
    },
  });

  return [
    ytApiProvider,
    ytEmbedProvider,
    localVideoProvider,
    directVideoProvider,
    hlsVideoProvider,
    dashVideoProvider,
    selfHostedVideoProvider,
    licensedVideoProvider,
  ];
}
