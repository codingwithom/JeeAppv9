import type {
  DiagnosticSnapshot,
  FailoverEvent,
  MediaSourceDescriptor,
  NormalizedMediaItem,
  PlaybackError,
  PlaybackMode,
  PlaybackProvider,
  PlaybackState,
} from "./types.ts";
import { classifyPlaybackError, redactUrl } from "./errors.ts";
import { ProviderRegistry } from "./registry.ts";
import { getBrowserCompat } from "./browserCompat.ts";

export interface PlaybackStartOptions {
  item: NormalizedMediaItem;
  mode: PlaybackMode;
  container?: HTMLElement | null;
  mediaElement?: HTMLMediaElement | null;
  startTime?: number;
  volume?: number;
  muted?: boolean;
  playbackRate?: number;
  autoplay?: boolean;
  onStateChange?: (state: PlaybackState) => void;
  onProgress?: (currentTime: number, duration: number) => void;
  onError?: (error: PlaybackError) => void;
  onProviderChange?: (provider: PlaybackProvider, source: MediaSourceDescriptor) => void;
  onQualityLevels?: (levels: { index: number; label: string }[]) => void;
  onConfirmedPlay?: (item: NormalizedMediaItem, providerId: string) => void;
}

interface ActiveSession {
  requestId: number;
  mode: PlaybackMode;
  item: NormalizedMediaItem;
  provider: PlaybackProvider;
  source: MediaSourceDescriptor;
  abortController: AbortController;
  state: PlaybackState;
  initTimeMs: number | null;
  confirmedPlayed: boolean;
}

const MAX_FAILOVER_HISTORY = 50;

function sleepWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new Error("aborted"));
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error("aborted"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, signal: AbortSignal): Promise<T> {
  if (timeoutMs <= 0) return promise;
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Network timeout after ${timeoutMs}ms`));
    }, timeoutMs);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error("aborted"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    promise
      .then((val) => {
        clearTimeout(timer);
        signal.removeEventListener("abort", onAbort);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        signal.removeEventListener("abort", onAbort);
        reject(err);
      });
  });
}

export class PlaybackManager {
  readonly registry: ProviderRegistry;
  private sessions: Partial<Record<PlaybackMode, ActiveSession>> = {};
  private requestSeq = 0;
  private failoverHistory: FailoverEvent[] = [];
  private lastError: PlaybackError | null = null;
  private lastRetryCount = 0;
  private lastActiveMode: PlaybackMode | null = null;
  private lastItem: NormalizedMediaItem | null = null;
  private listeners = new Set<(snapshot: DiagnosticSnapshot) => void>();
  private modeStopCallbacks: Partial<Record<PlaybackMode, () => void>> = {};

  constructor(registry?: ProviderRegistry) {
    this.registry = registry ?? new ProviderRegistry();
  }

  onDiagnosticChange(listener: (snapshot: DiagnosticSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Registers a UI callback so stopping the opposite mode (e.g. Video stops Music)
   * keeps React UI state 100% synchronized.
   */
  registerModeStopHandler(mode: PlaybackMode, handler: () => void): () => void {
    this.modeStopCallbacks[mode] = handler;
    return () => {
      if (this.modeStopCallbacks[mode] === handler) {
        delete this.modeStopCallbacks[mode];
      }
    };
  }

  private emitDiagnostics(): void {
    if (this.listeners.size === 0) return;
    const snap = this.getDiagnosticSnapshot();
    this.listeners.forEach((fn) => {
      try { fn(snap); } catch {}
    });
  }

  private recordFailover(event: FailoverEvent): void {
    this.failoverHistory.unshift(event);
    if (this.failoverHistory.length > MAX_FAILOVER_HISTORY) {
      this.failoverHistory.length = MAX_FAILOVER_HISTORY;
    }
  }

  stopMode(mode: PlaybackMode, notifyUi = false): void {
    const existing = this.sessions[mode];
    if (existing) {
      existing.abortController.abort();
      try { existing.provider.stop(); } catch {}
      try { existing.provider.cleanup(); } catch {}
      delete this.sessions[mode];
      this.emitDiagnostics();
    }
    if (notifyUi) {
      try { this.modeStopCallbacks[mode]?.(); } catch {}
    }
  }

  stopAll(notifyUi = false): void {
    this.stopMode("music", notifyUi);
    this.stopMode("video", notifyUi);
  }

  getActiveSession(mode: PlaybackMode): ActiveSession | undefined {
    return this.sessions[mode];
  }

  /**
   * Starts playback with mutual exclusion (stops opposite mode), request-ID cancellation,
   * automatic error classification, bounded exponential-backoff retry, and eligible failover.
   */
  async play(opts: PlaybackStartOptions): Promise<{
    ok: boolean;
    providerId?: string;
    sourceId?: string;
    error?: PlaybackError;
  }> {
    const { item, mode } = opts;
    const reqId = ++this.requestSeq;
    const oppositeMode: PlaybackMode = mode === "music" ? "video" : "music";

    // Mutual exclusion: ensure Music and Video never overlap audio
    this.stopMode(oppositeMode, true);
    // Single active player per mode: stop previous item cleanly before starting new one
    this.stopMode(mode, false);

    this.lastActiveMode = mode;
    this.lastItem = item;
    this.lastError = null;
    this.lastRetryCount = 0;

    const candidates = this.registry.rankCandidates(item, mode);
    if (candidates.length === 0) {
      const hasYouTube = item.sources.some((s) => s.format === "youtube") || Boolean(item.videoId);
      const err: PlaybackError = {
        category:
          hasYouTube && mode === "music"
            ? "no_authorized_source"
            : hasYouTube && this.registry.isYouTubeNonEmbeddable(item.videoId)
              ? "embedding_disabled"
              : "no_authorized_source",
        code:
          hasYouTube && this.registry.isYouTubeNonEmbeddable(item.videoId)
            ? 150
            : "NO_SOURCE",
        message:
          hasYouTube && mode === "music"
            ? "No authorized audio-only source is attached to this YouTube item. Open it in Video Player or attach an authorized audio URL."
            : hasYouTube && this.registry.isYouTubeNonEmbeddable(item.videoId)
              ? "YouTube embedding is disabled for this video, and no alternate authorized video source is configured."
              : "No compatible authorized playback source is available.",
        retryable: false,
        allowFailover: false,
        backoffMs: 0,
        suggestedAction:
          hasYouTube && mode === "music"
            ? "Open in Video Player or add a local/direct authorized audio file."
            : "Add another authorized source or check browser format support.",
      };
      this.lastError = err;
      opts.onStateChange?.("error");
      opts.onError?.(err);
      this.emitDiagnostics();
      return { ok: false, error: err };
    }

    const abortController = new AbortController();
    let totalRetries = 0;
    let lastClassified: PlaybackError | null = null;

    for (let cIdx = 0; cIdx < candidates.length; cIdx++) {
      if (abortController.signal.aborted || reqId !== this.requestSeq) {
        return { ok: false };
      }

      const { provider, source } = candidates[cIdx];

      for (let attempt = 0; attempt <= provider.maxRetries; attempt++) {
        if (abortController.signal.aborted || reqId !== this.requestSeq) {
          return { ok: false };
        }

        const startMs = Date.now();
        const session: ActiveSession = {
          requestId: reqId,
          mode,
          item,
          provider,
          source,
          abortController,
          state: "loading",
          initTimeMs: null,
          confirmedPlayed: false,
        };
        this.sessions[mode] = session;
        opts.onStateChange?.("loading");
        opts.onProviderChange?.(provider, source);
        this.emitDiagnostics();

        let runtimeError: PlaybackError | null = null;

        try {
          await withTimeout(
            provider.init({
              item,
              source,
              signal: abortController.signal,
              container: opts.container,
              mediaElement: opts.mediaElement,
              startTime: opts.startTime,
              volume: opts.volume ?? 0.8,
              muted: opts.muted ?? false,
              playbackRate: opts.playbackRate,
              autoplay: opts.autoplay ?? true,
              onStateChange: (st) => {
                if (reqId !== this.requestSeq || this.sessions[mode] !== session) return;
                session.state = st;
                if (st === "playing" && !session.confirmedPlayed) {
                  session.confirmedPlayed = true;
                  opts.onConfirmedPlay?.(item, provider.id);
                }
                opts.onStateChange?.(st);
                this.emitDiagnostics();
              },
              onProgress: (cur, dur) => {
                if (reqId !== this.requestSeq || this.sessions[mode] !== session) return;
                opts.onProgress?.(cur, dur);
              },
              onQualityLevels: (levels) => {
                if (reqId !== this.requestSeq || this.sessions[mode] !== session) return;
                opts.onQualityLevels?.(levels);
              },
              onError: (err) => {
                if (reqId !== this.requestSeq || this.sessions[mode] !== session) return;
                runtimeError = err;
                const classified = classifyPlaybackError(err, {
                  providerId: provider.id,
                  isYouTube: source.format === "youtube",
                  ytErrorCode: typeof err.code === "number" ? err.code : undefined,
                  attempt,
                });
                this.lastError = classified;
                if (classified.markNonEmbeddable && item.videoId) {
                  this.registry.markYouTubeNonEmbeddable(item.videoId);
                }
                this.registry.recordFailure(
                  provider.id,
                  classified.category,
                  classified.code,
                  classified.backoffMs,
                  classified.category !== "http_403" && classified.category !== "http_401",
                );
                session.state = "error";
                opts.onStateChange?.("error");
                opts.onError?.(classified);
                this.emitDiagnostics();
              },
            }),
            provider.timeoutMs,
            abortController.signal,
          );

          if (runtimeError) {
            throw runtimeError;
          }

          if (reqId !== this.requestSeq || abortController.signal.aborted) {
            try { provider.cleanup(); } catch {}
            return { ok: false };
          }

          const initMs = Date.now() - startMs;
          session.initTimeMs = initMs;
          this.registry.recordSuccess(provider.id, initMs);
          this.emitDiagnostics();
          return { ok: true, providerId: provider.id, sourceId: source.id };
        } catch (rawErr) {
          if (reqId !== this.requestSeq || abortController.signal.aborted) {
            try { provider.cleanup(); } catch {}
            return { ok: false };
          }

          const latencyMs = Date.now() - startMs;
          try { provider.cleanup(); } catch {}
          if (this.sessions[mode] === session) {
            delete this.sessions[mode];
          }

          const classified =
            rawErr && typeof rawErr === "object" && "category" in rawErr && "allowFailover" in rawErr
              ? (rawErr as PlaybackError)
              : classifyPlaybackError(rawErr, {
                  providerId: provider.id,
                  isYouTube: source.format === "youtube",
                  attempt,
                });

          lastClassified = classified;
          this.lastError = classified;

          if (classified.markNonEmbeddable && item.videoId) {
            this.registry.markYouTubeNonEmbeddable(item.videoId);
          }

          // Do not put provider into cooldown for auth/permission errors on one item
          const cooldownEligible =
            classified.category !== "http_401" &&
            classified.category !== "http_403" &&
            classified.category !== "invalid_url" &&
            classified.category !== "embedding_disabled";

          this.registry.recordFailure(
            provider.id,
            classified.category,
            classified.code,
            classified.backoffMs,
            cooldownEligible,
          );

          // Retry same provider if error policy permits and attempts remain
          if (classified.retryable && attempt < provider.maxRetries) {
            totalRetries++;
            this.lastRetryCount = totalRetries;
            this.recordFailover({
              timestamp: Date.now(),
              mode,
              itemId: item.id,
              fromProviderId: provider.id,
              toProviderId: provider.id,
              reason: classified.category,
              code: classified.code,
              message: `Retry #${attempt + 1}: ${classified.message}`,
              latencyMs,
            });
            this.emitDiagnostics();
            try {
              await sleepWithAbort(classified.backoffMs, abortController.signal);
            } catch {
              return { ok: false };
            }
            continue;
          }

          // Stop completely on errors that must NOT blindly fail over (401, 403, invalid URL, etc.)
          if (!classified.allowFailover) {
            opts.onStateChange?.("error");
            opts.onError?.(classified);
            this.emitDiagnostics();
            return { ok: false, error: classified };
          }

          // Fail over to next eligible candidate (if any)
          const nextCandidate = candidates[cIdx + 1];
          this.recordFailover({
            timestamp: Date.now(),
            mode,
            itemId: item.id,
            fromProviderId: provider.id,
            toProviderId: nextCandidate?.provider.id,
            reason: classified.category,
            code: classified.code,
            message: classified.message,
            latencyMs,
          });
          this.emitDiagnostics();
          break; // break retry loop -> move to next candidate
        }
      }
    }

    const finalError =
      lastClassified ??
      classifyPlaybackError("All compatible playback providers failed.", {
        providerId: undefined,
      });
    this.lastError = finalError;
    opts.onStateChange?.("error");
    opts.onError?.(finalError);
    this.emitDiagnostics();
    return { ok: false, error: finalError };
  }

  getDiagnosticSnapshot(): DiagnosticSnapshot {
    const mode = this.lastActiveMode;
    const session = mode ? this.sessions[mode] : undefined;
    const err = this.lastError
      ? {
          category: this.lastError.category,
          code: this.lastError.code,
          message: this.lastError.message,
          retryable: this.lastError.retryable,
          allowFailover: this.lastError.allowFailover,
          backoffMs: this.lastError.backoffMs,
          markNonEmbeddable: this.lastError.markNonEmbeddable,
          suggestedAction: this.lastError.suggestedAction,
          providerId: this.lastError.providerId,
        }
      : null;

    return {
      generatedAt: new Date().toISOString(),
      activeMode: mode,
      currentItemId: session?.item.id ?? this.lastItem?.id ?? null,
      currentVideoId: session?.item.videoId ?? this.lastItem?.videoId ?? null,
      currentProviderId: session?.provider.id ?? null,
      selectedSource: session?.source
        ? {
            id: session.source.id,
            format: session.source.format,
            url: redactUrl(session.source.url),
            authorized: session.source.authorized,
          }
        : null,
      playbackState: session?.state ?? (this.lastError ? "error" : "idle"),
      initTimeMs: session?.initTimeMs ?? null,
      retryCount: this.lastRetryCount,
      lastError: err,
      providers: this.registry.getHealthStats(),
      failoverHistory: [...this.failoverHistory],
      nonEmbeddableVideoIds: this.registry.getNonEmbeddableIds(),
      browserCompat: getBrowserCompat(true, false),
    };
  }
}

export const defaultPlaybackManager = new PlaybackManager();
