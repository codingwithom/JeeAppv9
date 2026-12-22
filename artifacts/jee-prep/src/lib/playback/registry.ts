import type {
  MediaSourceDescriptor,
  NormalizedMediaItem,
  PlaybackMode,
  PlaybackProvider,
  ProviderHealthStats,
  ErrorCategory,
} from "./types.ts";

interface MutableHealth {
  attempts: number;
  successes: number;
  failures: number;
  totalInitMs: number;
  lastLatencyMs: number | null;
  lastErrorCategory: ErrorCategory | null;
  lastErrorCode: string | number | null;
  consecutiveFailures: number;
  cooldownUntil: number;
}

const NON_EMBEDDABLE_STORAGE_KEY = "jee_non_embeddable_yt_v1";
const NON_EMBEDDABLE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

export interface RankedCandidate {
  provider: PlaybackProvider;
  source: MediaSourceDescriptor;
  score: number;
}

export class ProviderRegistry {
  private providers = new Map<string, PlaybackProvider>();
  private health = new Map<string, MutableHealth>();
  private nonEmbeddable = new Map<string, number>(); // videoId -> expiresAt

  constructor() {
    this.loadNonEmbeddableCache();
  }

  register(provider: PlaybackProvider): void {
    this.providers.set(provider.id, provider);
    if (!this.health.has(provider.id)) {
      this.health.set(provider.id, {
        attempts: 0,
        successes: 0,
        failures: 0,
        totalInitMs: 0,
        lastLatencyMs: null,
        lastErrorCategory: null,
        lastErrorCode: null,
        consecutiveFailures: 0,
        cooldownUntil: 0,
      });
    }
  }

  unregister(providerId: string): void {
    const p = this.providers.get(providerId);
    if (p) {
      try { p.cleanup(); } catch {}
    }
    this.providers.delete(providerId);
  }

  get(providerId: string): PlaybackProvider | undefined {
    return this.providers.get(providerId);
  }

  list(mode?: PlaybackMode): PlaybackProvider[] {
    const all = Array.from(this.providers.values());
    return (mode ? all.filter((p) => p.mode === mode) : all).sort(
      (a, b) => a.priority - b.priority,
    );
  }

  recordSuccess(providerId: string, initMs: number): void {
    const h = this.health.get(providerId);
    if (!h) return;
    h.attempts++;
    h.successes++;
    h.totalInitMs += Math.max(0, initMs);
    h.lastLatencyMs = Math.max(0, Math.round(initMs));
    h.consecutiveFailures = 0;
    h.cooldownUntil = 0;
  }

  recordFailure(
    providerId: string,
    category: ErrorCategory,
    code: string | number,
    backoffMs?: number,
    cooldownEligible = true,
  ): void {
    const h = this.health.get(providerId);
    if (!h) return;
    h.attempts++;
    h.failures++;
    h.lastErrorCategory = category;
    h.lastErrorCode = code;
    if (cooldownEligible) {
      h.consecutiveFailures++;
      const computed =
        backoffMs && backoffMs > 0
          ? backoffMs
          : Math.min(30_000, 1000 * Math.pow(2, h.consecutiveFailures - 1));
      h.cooldownUntil = Date.now() + computed;
    }
  }

  markYouTubeNonEmbeddable(videoId: string): void {
    if (!videoId) return;
    this.nonEmbeddable.set(videoId, Date.now() + NON_EMBEDDABLE_TTL_MS);
    this.saveNonEmbeddableCache();
  }

  isYouTubeNonEmbeddable(videoId?: string): boolean {
    if (!videoId) return false;
    const exp = this.nonEmbeddable.get(videoId);
    if (!exp) return false;
    if (Date.now() > exp) {
      this.nonEmbeddable.delete(videoId);
      return false;
    }
    return true;
  }

  clearNonEmbeddable(videoId?: string): void {
    if (videoId) this.nonEmbeddable.delete(videoId);
    else this.nonEmbeddable.clear();
    this.saveNonEmbeddableCache();
  }

  getNonEmbeddableIds(): string[] {
    const now = Date.now();
    const out: string[] = [];
    for (const [id, exp] of this.nonEmbeddable.entries()) {
      if (exp > now) out.push(id);
      else this.nonEmbeddable.delete(id);
    }
    return out;
  }

  computeReliabilityScore(provider: PlaybackProvider, isPrimarySource: boolean): number {
    const h = this.health.get(provider.id);
    // Lower priority number = higher base preference
    let score = 100 - provider.priority * 5;
    if (isPrimarySource) score += 20;
    if (!provider.isAvailable()) return -1000;

    if (h) {
      if (h.cooldownUntil > Date.now()) {
        // Heavily penalize providers currently in exponential backoff cooldown
        score -= 80;
      }
      if (h.attempts > 0) {
        const successRate = h.successes / h.attempts;
        score += (successRate - 0.5) * 30;
      }
      if (h.successes > 0) {
        const avgInit = h.totalInitMs / h.successes;
        // Mild latency reward (faster init = slightly higher score)
        score += Math.max(-15, Math.min(10, (1500 - avgInit) / 150));
      }
    }
    return Math.round(score * 10) / 10;
  }

  /**
   * Returns ranked (provider, source) candidates for an item & mode.
   * Respects authorized-only rule, format compatibility, availability, and non-embeddable cache.
   */
  rankCandidates(item: NormalizedMediaItem, mode: PlaybackMode): RankedCandidate[] {
    const now = Date.now();
    const providers = this.list(mode).filter((p) => p.isAvailable());
    const candidates: RankedCandidate[] = [];
    const authorizedSources = item.sources.filter((s) => s.authorized);

    const ytBlocked =
      mode === "video" && item.videoId ? this.isYouTubeNonEmbeddable(item.videoId) : false;

    for (const source of authorizedSources) {
      for (const provider of providers) {
        if (!provider.supportedMediaTypes.includes(item.contentType)) continue;
        if (!provider.supportedFormats.includes(source.format)) continue;
        if (source.providerId && source.providerId !== provider.id) continue;
        if (!provider.canPlay(source, item)) continue;

        // Skip official YouTube embed providers if this specific video ID is already known non-embeddable
        if (ytBlocked && source.format === "youtube") continue;

        const h = this.health.get(provider.id);
        let score = this.computeReliabilityScore(provider, Boolean(source.isPrimary));
        if (h && h.cooldownUntil > now) {
          // Keep as last-resort option rather than discarding entirely when all others fail
          score -= 50;
        }
        candidates.push({ provider, source, score });
      }
    }

    candidates.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.provider.priority - b.provider.priority;
    });

    return candidates;
  }

  getHealthStats(mode?: PlaybackMode): ProviderHealthStats[] {
    return this.list(mode).map((provider) => {
      const h = this.health.get(provider.id)!;
      return {
        providerId: provider.id,
        label: provider.label,
        mode: provider.mode,
        available: provider.isAvailable(),
        attempts: h.attempts,
        successes: h.successes,
        failures: h.failures,
        avgInitMs: h.successes > 0 ? Math.round(h.totalInitMs / h.successes) : 0,
        lastLatencyMs: h.lastLatencyMs,
        lastErrorCategory: h.lastErrorCategory,
        lastErrorCode: h.lastErrorCode,
        consecutiveFailures: h.consecutiveFailures,
        cooldownUntil: h.cooldownUntil,
        reliabilityScore: this.computeReliabilityScore(provider, false),
      };
    });
  }

  private loadNonEmbeddableCache(): void {
    try {
      if (typeof sessionStorage === "undefined") return;
      const raw = sessionStorage.getItem(NON_EMBEDDABLE_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<string, number>;
      const now = Date.now();
      for (const [id, exp] of Object.entries(parsed)) {
        if (typeof exp === "number" && exp > now) this.nonEmbeddable.set(id, exp);
      }
    } catch {}
  }

  private saveNonEmbeddableCache(): void {
    try {
      if (typeof sessionStorage === "undefined") return;
      const obj: Record<string, number> = {};
      const now = Date.now();
      for (const [id, exp] of this.nonEmbeddable.entries()) {
        if (exp > now) obj[id] = exp;
      }
      sessionStorage.setItem(NON_EMBEDDABLE_STORAGE_KEY, JSON.stringify(obj));
    } catch {}
  }
}
