export type PlaybackMode = "music" | "video";

export type MediaFormat =
  | "mp3"
  | "aac"
  | "m4a"
  | "ogg"
  | "opus"
  | "wav"
  | "hls"
  | "dash"
  | "mp4"
  | "webm"
  | "ogv"
  | "youtube"
  | "local";

export type PlaybackState =
  | "idle"
  | "loading"
  | "buffering"
  | "playing"
  | "paused"
  | "ended"
  | "error";

export type ErrorCategory =
  | "http_400"
  | "http_401"
  | "http_403"
  | "http_404"
  | "http_429"
  | "http_500"
  | "network_timeout"
  | "dns_failure"
  | "cors_failure"
  | "invalid_url"
  | "unsupported_codec"
  | "unsupported_format"
  | "init_failure"
  | "media_decode_error"
  | "provider_unavailable"
  | "embedding_disabled"
  | "auth_failure"
  | "no_authorized_source"
  | "unknown";

export interface PlaybackError {
  category: ErrorCategory;
  code: string | number;
  message: string;
  retryable: boolean;
  allowFailover: boolean;
  backoffMs: number;
  markNonEmbeddable?: boolean;
  suggestedAction?: string;
  providerId?: string;
  raw?: unknown;
}

export interface MediaSourceDescriptor {
  id: string;
  url: string;
  format: MediaFormat;
  providerId?: string;
  authorized: boolean;
  label?: string;
  isPrimary?: boolean;
  mimeType?: string;
  license?: string;
  /** Optional local storage/workspace key when format === "local" */
  localKey?: string;
  /** Optional quality label (e.g. "720p", "320kbps") */
  quality?: string;
}

export interface NormalizedMediaItem {
  id: string;
  contentType: "music" | "video";
  preferredMode: PlaybackMode;
  videoId?: string;
  title: string;
  thumbnail?: string;
  channelName?: string;
  duration?: number;
  sources: MediaSourceDescriptor[];
  authorizedMeta?: Record<string, string | number | boolean>;
}

export interface ProviderInitContext {
  item: NormalizedMediaItem;
  source: MediaSourceDescriptor;
  signal: AbortSignal;
  container?: HTMLElement | null;
  mediaElement?: HTMLMediaElement | null;
  startTime?: number;
  volume: number;
  muted: boolean;
  playbackRate?: number;
  autoplay: boolean;
  onStateChange: (state: PlaybackState) => void;
  onProgress?: (currentTime: number, duration: number) => void;
  onError: (err: PlaybackError) => void;
  onQualityLevels?: (levels: { index: number; label: string }[]) => void;
}

export interface PlaybackProvider {
  id: string;
  label: string;
  mode: PlaybackMode;
  /** Base priority order (lower runs first when scores tie) */
  priority: number;
  supportedMediaTypes: ("music" | "video")[];
  supportedFormats: MediaFormat[];
  timeoutMs: number;
  maxRetries: number;
  isAvailable: () => boolean;
  healthCheck?: () => Promise<boolean> | boolean;
  canPlay: (source: MediaSourceDescriptor, item: NormalizedMediaItem) => boolean;
  init: (ctx: ProviderInitContext) => Promise<void>;
  play: () => Promise<void> | void;
  pause: () => void;
  stop: () => void;
  seek: (time: number) => void;
  setVolume: (volume: number) => void;
  setMuted: (muted: boolean) => void;
  setPlaybackRate?: (rate: number) => void;
  setQualityLevel?: (levelIndex: number) => void;
  getCurrentTime?: () => number;
  getDuration?: () => number;
  getState: () => PlaybackState;
  cleanup: () => void;
}

export interface ProviderHealthStats {
  providerId: string;
  label: string;
  mode: PlaybackMode;
  available: boolean;
  attempts: number;
  successes: number;
  failures: number;
  avgInitMs: number;
  lastLatencyMs: number | null;
  lastErrorCategory: ErrorCategory | null;
  lastErrorCode: string | number | null;
  consecutiveFailures: number;
  cooldownUntil: number;
  reliabilityScore: number;
}

export interface FailoverEvent {
  timestamp: number;
  mode: PlaybackMode;
  itemId: string;
  fromProviderId: string;
  toProviderId?: string;
  reason: ErrorCategory;
  code: string | number;
  message: string;
  latencyMs?: number;
}

export interface BrowserCompatReport {
  audio: Record<string, string>;
  video: Record<string, string>;
  mediaSource: boolean;
  nativeHls: boolean;
  hlsJsSupported: boolean;
  dashAdapterAvailable: boolean;
  pictureInPicture: boolean;
  fullscreen: boolean;
  webAudio: boolean;
}

export interface DiagnosticSnapshot {
  generatedAt: string;
  activeMode: PlaybackMode | null;
  currentItemId: string | null;
  currentVideoId: string | null;
  currentProviderId: string | null;
  selectedSource: {
    id: string;
    format: MediaFormat;
    url: string; // redacted
    authorized: boolean;
  } | null;
  playbackState: PlaybackState;
  initTimeMs: number | null;
  retryCount: number;
  lastError: Omit<PlaybackError, "raw"> | null;
  providers: ProviderHealthStats[];
  failoverHistory: FailoverEvent[];
  nonEmbeddableVideoIds: string[];
  browserCompat: BrowserCompatReport;
}
