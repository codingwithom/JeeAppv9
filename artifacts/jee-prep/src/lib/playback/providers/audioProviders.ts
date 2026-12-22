import type {
  MediaFormat,
  MediaSourceDescriptor,
  NormalizedMediaItem,
  PlaybackProvider,
  PlaybackState,
  ProviderInitContext,
} from "../types.ts";
import { classifyPlaybackError } from "../errors.ts";

export interface AudioProviderDeps {
  /** Reads a local uploaded audio blob from the active workspace/IndexedDB */
  readLocalBlob: (key: string) => Promise<Blob | null>;
  /** Optional licensed audio streaming resolver configured by environment/backend */
  licensedAudioResolver?: (item: NormalizedMediaItem, source: MediaSourceDescriptor) => Promise<string | null>;
}

const DIRECT_AUDIO_FORMATS: MediaFormat[] = ["mp3", "aac", "m4a", "ogg", "opus", "wav"];

function isValidHttpOrBlobUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith("blob:") || url.startsWith("data:audio/")) return true;
  try {
    const u = new URL(url, typeof window !== "undefined" ? window.location.origin : "https://localhost");
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

function attachHtmlAudioHandlers(
  audio: HTMLAudioElement,
  ctx: ProviderInitContext,
  onCleanupRef: { fn: () => void },
  setState: (s: PlaybackState) => void,
  resolveInit: () => void,
  rejectInit: (err: unknown) => void,
) {
  let settled = false;
  const finishOk = () => {
    if (!settled) {
      settled = true;
      resolveInit();
    }
  };
  const finishErr = (err: unknown) => {
    if (!settled) {
      settled = true;
      rejectInit(err);
    } else {
      ctx.onError(classifyPlaybackError(err, { providerId: ctx.source.providerId }));
    }
  };

  const onCanPlay = () => {
    if (ctx.startTime && ctx.startTime > 0 && Number.isFinite(audio.duration)) {
      try { audio.currentTime = Math.min(ctx.startTime, audio.duration); } catch {}
    }
    if (ctx.autoplay) {
      audio.play().then(() => {
        setState("playing");
        ctx.onStateChange("playing");
        finishOk();
      }).catch((playErr) => {
        // Autoplay restriction shouldn't trigger provider failover
        setState("paused");
        ctx.onStateChange("paused");
        if (String(playErr?.name || "").includes("NotAllowed")) {
          finishOk();
        } else {
          finishErr(playErr);
        }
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
    ctx.onProgress?.(audio.currentTime || 0, Number.isFinite(audio.duration) ? audio.duration : 0);
  };
  const onError = () => {
    const mediaErr = audio.error;
    finishErr({
      message: mediaErr?.message || "HTML5 audio playback failed",
      mediaErrorCode: mediaErr?.code,
    });
  };

  audio.addEventListener("canplay", onCanPlay, { once: true });
  audio.addEventListener("play", onPlay);
  audio.addEventListener("pause", onPause);
  audio.addEventListener("waiting", onWaiting);
  audio.addEventListener("ended", onEnded);
  audio.addEventListener("timeupdate", onTimeUpdate);
  audio.addEventListener("error", onError);

  onCleanupRef.fn = () => {
    audio.removeEventListener("canplay", onCanPlay);
    audio.removeEventListener("play", onPlay);
    audio.removeEventListener("pause", onPause);
    audio.removeEventListener("waiting", onWaiting);
    audio.removeEventListener("ended", onEnded);
    audio.removeEventListener("timeupdate", onTimeUpdate);
    audio.removeEventListener("error", onError);
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
  };
}

function createBaseAudioAdapter(
  meta: {
    id: string;
    label: string;
    priority: number;
    supportedFormats: MediaFormat[];
    timeoutMs?: number;
    maxRetries?: number;
    isAvailable: () => boolean;
    canPlay: (source: MediaSourceDescriptor, item: NormalizedMediaItem) => boolean;
    resolveSrc: (ctx: ProviderInitContext) => Promise<{ src: string; revoke?: () => void }>;
  },
): PlaybackProvider {
  let activeAudio: HTMLAudioElement | null = null;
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
    activeAudio = null;
    state = "idle";
  };

  return {
    id: meta.id,
    label: meta.label,
    mode: "music",
    priority: meta.priority,
    supportedMediaTypes: ["music"],
    supportedFormats: meta.supportedFormats,
    timeoutMs: meta.timeoutMs ?? 10_000,
    maxRetries: meta.maxRetries ?? 1,
    isAvailable: meta.isAvailable,
    canPlay: meta.canPlay,
    async init(ctx) {
      cleanup();
      const audio = (ctx.mediaElement as HTMLAudioElement | null) ?? new Audio();
      audio.volume = Math.max(0, Math.min(1, ctx.volume));
      audio.muted = ctx.muted;
      audio.preload = "auto";
      if (ctx.playbackRate) audio.playbackRate = ctx.playbackRate;
      activeAudio = audio;
      state = "loading";

      const resolved = await meta.resolveSrc(ctx);
      if (ctx.signal.aborted) {
        resolved.revoke?.();
        throw new Error("aborted");
      }
      revokeFn = resolved.revoke ?? null;

      await new Promise<void>((resolve, reject) => {
        attachHtmlAudioHandlers(
          audio,
          ctx,
          cleanupRef,
          (s) => { state = s; },
          resolve,
          reject,
        );
        audio.src = resolved.src;
        audio.load();
      });
    },
    play: () => activeAudio?.play(),
    pause: () => activeAudio?.pause(),
    stop: () => {
      if (activeAudio) {
        activeAudio.pause();
        try { activeAudio.currentTime = 0; } catch {}
      }
      state = "idle";
    },
    seek: (t) => {
      if (activeAudio && Number.isFinite(t)) {
        try { activeAudio.currentTime = Math.max(0, t); } catch {}
      }
    },
    setVolume: (v) => {
      if (activeAudio) activeAudio.volume = Math.max(0, Math.min(1, v));
    },
    setMuted: (m) => {
      if (activeAudio) activeAudio.muted = m;
    },
    setPlaybackRate: (r) => {
      if (activeAudio && r > 0) activeAudio.playbackRate = r;
    },
    getCurrentTime: () => activeAudio?.currentTime ?? 0,
    getDuration: () => (activeAudio && Number.isFinite(activeAudio.duration) ? activeAudio.duration : 0),
    getState: () => state,
    cleanup,
  };
}

export function createAudioProviders(deps: AudioProviderDeps): PlaybackProvider[] {
  // 1. User-uploaded local audio files (audio-only HTML5 Audio)
  const localAudioProvider = createBaseAudioAdapter({
    id: "audio-local",
    label: "Local Audio File",
    priority: 1,
    supportedFormats: ["local"],
    timeoutMs: 8_000,
    maxRetries: 0,
    isAvailable: () => typeof window !== "undefined" && typeof Audio !== "undefined",
    canPlay: (source) => source.format === "local" && Boolean(source.localKey || source.url.startsWith("blob:")),
    resolveSrc: async (ctx) => {
      if (ctx.source.url.startsWith("blob:")) {
        return { src: ctx.source.url };
      }
      if (!ctx.source.localKey) throw new Error("Invalid URL: missing local audio key");
      const blob = await deps.readLocalBlob(ctx.source.localKey);
      if (!blob) throw new Error("HTTP 404: Local audio file not found in active storage");
      const objectUrl = URL.createObjectURL(blob);
      return { src: objectUrl, revoke: () => URL.revokeObjectURL(objectUrl) };
    },
  });

  // 2. Direct authorized audio URLs (MP3, AAC, M4A, OGG, Opus, WAV)
  const directAudioProvider = createBaseAudioAdapter({
    id: "audio-direct",
    label: "Direct HTML5 Audio",
    priority: 2,
    supportedFormats: DIRECT_AUDIO_FORMATS,
    timeoutMs: 10_000,
    maxRetries: 1,
    isAvailable: () => typeof window !== "undefined" && typeof Audio !== "undefined",
    canPlay: (source) =>
      DIRECT_AUDIO_FORMATS.includes(source.format) && isValidHttpOrBlobUrl(source.url),
    resolveSrc: async (ctx) => {
      if (!isValidHttpOrBlobUrl(ctx.source.url)) {
        throw new Error("Invalid URL for direct audio playback");
      }
      return { src: ctx.source.url };
    },
  });

  // 3. HLS audio streams (.m3u8) using hls.js (already installed) or native HLS
  let hlsInstance: any = null;
  let hlsAudio: HTMLAudioElement | null = null;
  let hlsCleanup = () => {};
  let hlsState: PlaybackState = "idle";

  const cleanupHls = () => {
    try { hlsCleanup(); } catch {}
    hlsCleanup = () => {};
    if (hlsInstance) {
      try { hlsInstance.destroy(); } catch {}
      hlsInstance = null;
    }
    hlsAudio = null;
    hlsState = "idle";
  };

  const hlsAudioProvider: PlaybackProvider = {
    id: "audio-hls",
    label: "HLS Audio Stream",
    mode: "music",
    priority: 3,
    supportedMediaTypes: ["music"],
    supportedFormats: ["hls"],
    timeoutMs: 12_000,
    maxRetries: 1,
    isAvailable: () =>
      typeof window !== "undefined" &&
      ("MediaSource" in window ||
        Boolean(document.createElement("audio").canPlayType("application/vnd.apple.mpegurl"))),
    canPlay: (source) => source.format === "hls" && isValidHttpOrBlobUrl(source.url),
    async init(ctx) {
      cleanupHls();
      const audio = (ctx.mediaElement as HTMLAudioElement | null) ?? new Audio();
      audio.volume = Math.max(0, Math.min(1, ctx.volume));
      audio.muted = ctx.muted;
      hlsAudio = audio;
      hlsState = "loading";

      const nativeSupport = Boolean(audio.canPlayType("application/vnd.apple.mpegurl"));
      const cleanupRef = { fn: () => {} };

      await new Promise<void>(async (resolve, reject) => {
        attachHtmlAudioHandlers(audio, ctx, cleanupRef, (s) => { hlsState = s; }, resolve, reject);
        hlsCleanup = () => cleanupRef.fn();

        if (nativeSupport) {
          audio.src = ctx.source.url;
          audio.load();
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
          hls.on(Hls.Events.ERROR, (_evt: any, data: any) => {
            if (data?.fatal) {
              const status = data?.response?.code;
              const err = classifyPlaybackError(
                { message: data?.details || "HLS audio stream error", status },
                { providerId: "audio-hls", httpStatus: status },
              );
              ctx.onError(err);
              reject(err);
            }
          });
          hls.loadSource(ctx.source.url);
          hls.attachMedia(audio);
        } catch (err) {
          reject(err);
        }
      });
    },
    play: () => hlsAudio?.play(),
    pause: () => hlsAudio?.pause(),
    stop: () => {
      if (hlsAudio) { hlsAudio.pause(); try { hlsAudio.currentTime = 0; } catch {} }
      hlsState = "idle";
    },
    seek: (t) => { if (hlsAudio) try { hlsAudio.currentTime = Math.max(0, t); } catch {} },
    setVolume: (v) => { if (hlsAudio) hlsAudio.volume = Math.max(0, Math.min(1, v)); },
    setMuted: (m) => { if (hlsAudio) hlsAudio.muted = m; },
    getCurrentTime: () => hlsAudio?.currentTime ?? 0,
    getDuration: () => (hlsAudio && Number.isFinite(hlsAudio.duration) ? hlsAudio.duration : 0),
    getState: () => hlsState,
    cleanup: cleanupHls,
  };

  // 4. DASH audio stream adapter (.mpd) — reports available only when browser/Shaka supports it
  const dashAudioProvider: PlaybackProvider = {
    id: "audio-dash",
    label: "DASH Audio Stream",
    mode: "music",
    priority: 4,
    supportedMediaTypes: ["music"],
    supportedFormats: ["dash"],
    timeoutMs: 12_000,
    maxRetries: 1,
    isAvailable: () => typeof window !== "undefined" && Boolean((window as any).shaka?.Player),
    canPlay: (source) => source.format === "dash" && isValidHttpOrBlobUrl(source.url),
    async init() {
      throw new Error("Unsupported format: DASH audio requires Shaka Player runtime");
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

  // 5. Licensed third-party audio provider adapter (plug-in slot)
  const licensedAudioProvider = createBaseAudioAdapter({
    id: "audio-licensed",
    label: "Licensed Audio Provider",
    priority: 5,
    supportedFormats: DIRECT_AUDIO_FORMATS,
    timeoutMs: 10_000,
    maxRetries: 1,
    isAvailable: () => typeof deps.licensedAudioResolver === "function",
    canPlay: (source) => Boolean(source.license && deps.licensedAudioResolver),
    resolveSrc: async (ctx) => {
      if (!deps.licensedAudioResolver) throw new Error("Provider unavailable");
      const url = await deps.licensedAudioResolver(ctx.item, ctx.source);
      if (!url || !isValidHttpOrBlobUrl(url)) throw new Error("HTTP 404: Licensed audio unavailable");
      return { src: url };
    },
  });

  // 6. Self-hosted authorized audio library/CDN
  const selfHostedAudioProvider = createBaseAudioAdapter({
    id: "audio-self-hosted",
    label: "Self-Hosted Audio Library",
    priority: 6,
    supportedFormats: [...DIRECT_AUDIO_FORMATS, "local"],
    timeoutMs: 10_000,
    maxRetries: 1,
    isAvailable: () => typeof window !== "undefined" && typeof Audio !== "undefined",
    canPlay: (source) =>
      Boolean(source.label?.toLowerCase().includes("self-hosted") || source.providerId === "audio-self-hosted") &&
      isValidHttpOrBlobUrl(source.url),
    resolveSrc: async (ctx) => ({ src: ctx.source.url }),
  });

  return [
    localAudioProvider,
    directAudioProvider,
    hlsAudioProvider,
    dashAudioProvider,
    licensedAudioProvider,
    selfHostedAudioProvider,
  ];
}
