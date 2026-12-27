/**
 * Intelligent In-Memory TTL Cache & Performance Observability Engine.
 */

const TTL_BY_TOOL_MS = {
  get_live_sports_data: 45 * 1000, // 45 seconds for live scores
  verify_live_info: 180 * 1000, // 3 minutes for verified news
  web_search: 180 * 1000, // 3 minutes
  research_youtube: 300 * 1000, // 5 minutes
  research_public_profile: 600 * 1000, // 10 minutes
  inspect_website: 900 * 1000, // 15 minutes
  discover_sitemap: 900 * 1000, // 15 minutes
  search_website: 300 * 1000, // 5 minutes
  search_academic_papers: 900 * 1000, // 15 minutes
};

const cacheStore = new Map();
const MAX_CACHE_ENTRIES = 250;

const metrics = {
  totalRequests: 0,
  cacheHits: 0,
  cacheMisses: 0,
  failures: 0,
  byTool: {},
  recentTimings: [],
};

export function getCacheKey(tool, args) {
  const cleanArgs = { ...(args || {}) };
  delete cleanArgs.forceRefresh;
  return `${tool}:${JSON.stringify(cleanArgs)}`;
}

export function getCachedResult(tool, args) {
  if (args?.forceRefresh) return null;
  const key = getCacheKey(tool, args);
  const entry = cacheStore.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cacheStore.delete(key);
    return null;
  }
  return entry.data;
}

export function setCachedResult(tool, args, data) {
  const ttl = TTL_BY_TOOL_MS[tool] ?? 180 * 1000;
  if (ttl <= 0) return;
  const key = getCacheKey(tool, args);
  if (cacheStore.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cacheStore.keys().next().value;
    if (oldestKey) cacheStore.delete(oldestKey);
  }
  cacheStore.set(key, {
    data,
    storedAt: Date.now(),
    expiresAt: Date.now() + ttl,
  });
}

export function recordToolMetric({ tool, durationMs, cacheHit, ok }) {
  metrics.totalRequests++;
  if (cacheHit) metrics.cacheHits++;
  else metrics.cacheMisses++;
  if (!ok) metrics.failures++;

  if (!metrics.byTool[tool]) {
    metrics.byTool[tool] = { count: 0, hits: 0, failures: 0, totalMs: 0, avgMs: 0 };
  }
  const t = metrics.byTool[tool];
  t.count++;
  if (cacheHit) t.hits++;
  if (!ok) t.failures++;
  t.totalMs += durationMs;
  t.avgMs = Math.round(t.totalMs / t.count);

  metrics.recentTimings.unshift({
    tool,
    durationMs,
    cacheHit,
    ok,
    timestamp: new Date().toISOString(),
  });
  if (metrics.recentTimings.length > 30) {
    metrics.recentTimings.length = 30;
  }
}

export function getAgentMetrics() {
  const hitRate =
    metrics.totalRequests > 0
      ? Math.round((metrics.cacheHits / metrics.totalRequests) * 1000) / 10
      : 0;
  return {
    ...metrics,
    cacheSize: cacheStore.size,
    cacheHitRatePercent: hitRate,
  };
}
