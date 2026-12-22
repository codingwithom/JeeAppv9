import test from "node:test";
import assert from "node:assert/strict";
import { PlaybackManager } from "../src/lib/playback/manager.ts";
import { ProviderRegistry } from "../src/lib/playback/registry.ts";
import { classifyPlaybackError, redactUrl } from "../src/lib/playback/errors.ts";

function createMockProvider({
  id,
  mode = "music",
  priority = 1,
  supportedFormats = ["mp3"],
  supportedMediaTypes = [mode],
  available = true,
  maxRetries = 1,
  timeoutMs = 500,
  onInit,
  onStop,
  onCleanup,
}) {
  let state = "idle";
  return {
    id,
    label: id,
    mode,
    priority,
    supportedMediaTypes,
    supportedFormats,
    timeoutMs,
    maxRetries,
    isAvailable: () => available,
    canPlay: (source) => supportedFormats.includes(source.format),
    async init(ctx) {
      state = "loading";
      if (onInit) {
        await onInit(ctx, (s) => {
          state = s;
          ctx.onStateChange(s);
        });
      } else {
        state = "playing";
        ctx.onStateChange("playing");
      }
    },
    play() {
      state = "playing";
    },
    pause() {
      state = "paused";
    },
    stop() {
      state = "idle";
      onStop?.();
    },
    seek() {},
    setVolume() {},
    setMuted() {},
    getState: () => state,
    cleanup() {
      state = "idle";
      onCleanup?.();
    },
  };
}

function makeItem(overrides = {}) {
  return {
    id: "item-1",
    contentType: "music",
    preferredMode: "music",
    title: "Test Track",
    sources: [
      { id: "src-1", url: "https://cdn.example.com/a.mp3", format: "mp3", authorized: true, isPrimary: true },
    ],
    ...overrides,
  };
}

// 1. Normal successful playback
test("1. Normal successful playback selects primary provider and records confirmed play", async () => {
  const mgr = new PlaybackManager(new ProviderRegistry());
  let confirmed = false;
  mgr.registry.register(createMockProvider({ id: "audio-primary", priority: 1 }));
  mgr.registry.register(createMockProvider({ id: "audio-secondary", priority: 2 }));

  const res = await mgr.play({
    item: makeItem(),
    mode: "music",
    onConfirmedPlay: () => { confirmed = true; },
  });

  assert.equal(res.ok, true);
  assert.equal(res.providerId, "audio-primary");
  assert.equal(confirmed, true);
  assert.equal(mgr.getDiagnosticSnapshot().playbackState, "playing");
});

// 2. First provider unavailable -> failover to second
test("2. First provider unavailable fails over automatically to second provider", async () => {
  const mgr = new PlaybackManager(new ProviderRegistry());
  mgr.registry.register(createMockProvider({ id: "p1", priority: 1, available: false }));
  mgr.registry.register(createMockProvider({ id: "p2", priority: 2, available: true }));

  const res = await mgr.play({ item: makeItem(), mode: "music" });
  assert.equal(res.ok, true);
  assert.equal(res.providerId, "p2");
});

// 3. Second provider fails -> failover to third
test("3. First and second providers fail -> fails over to third provider", async () => {
  const mgr = new PlaybackManager(new ProviderRegistry());
  mgr.registry.register(
    createMockProvider({
      id: "p1",
      priority: 1,
      maxRetries: 0,
      onInit: async () => { throw new Error("HTTP 404: missing"); },
    }),
  );
  mgr.registry.register(
    createMockProvider({
      id: "p2",
      priority: 2,
      maxRetries: 0,
      onInit: async () => { throw new Error("HTTP 500: server error"); },
    }),
  );
  mgr.registry.register(createMockProvider({ id: "p3", priority: 3 }));

  const res = await mgr.play({ item: makeItem(), mode: "music" });
  assert.equal(res.ok, true);
  assert.equal(res.providerId, "p3");
  assert.ok(mgr.getDiagnosticSnapshot().failoverHistory.length >= 2);
});

// 4. Network disconnected -> timeout/retry then clean error
test("4. Network timeout retries with limit and returns clean error when disconnected", async () => {
  const mgr = new PlaybackManager(new ProviderRegistry());
  let attempts = 0;
  mgr.registry.register(
    createMockProvider({
      id: "p-timeout",
      priority: 1,
      timeoutMs: 40,
      maxRetries: 1,
      onInit: async () => {
        attempts++;
        await new Promise((r) => setTimeout(r, 200));
      },
    }),
  );

  const res = await mgr.play({ item: makeItem(), mode: "music" });
  assert.equal(res.ok, false);
  assert.equal(res.error?.category, "network_timeout");
  assert.equal(attempts, 2); // initial + 1 retry
});

// 5. Invalid video ID -> classified invalid_url, no wasted retries
test("5. Invalid YouTube video ID classified as invalid_url with zero retries", async () => {
  const err = classifyPlaybackError("Invalid video ID", { isYouTube: true, ytErrorCode: 2 });
  assert.equal(err.category, "invalid_url");
  assert.equal(err.retryable, false);
  assert.equal(err.allowFailover, false);
});

// 6. Video embedding disabled (101 / 150) -> marked non-embeddable, no unauthorized extraction
test("6. YouTube error 150 marks video non-embeddable and skips embed on subsequent attempts", async () => {
  const mgr = new PlaybackManager(new ProviderRegistry());
  mgr.registry.register(
    createMockProvider({
      id: "video-youtube-iframe-api",
      mode: "video",
      priority: 1,
      supportedFormats: ["youtube"],
      maxRetries: 0,
      onInit: async () => {
        throw classifyPlaybackError("Embed disabled", { isYouTube: true, ytErrorCode: 150 });
      },
    }),
  );

  const item = makeItem({
    id: "yt-blocked",
    contentType: "video",
    preferredMode: "video",
    videoId: "AAAAAAAAAAA",
    sources: [{ id: "yt-1", url: "https://www.youtube.com/watch?v=AAAAAAAAAAA", format: "youtube", authorized: true }],
  });

  const res1 = await mgr.play({ item, mode: "video" });
  assert.equal(res1.ok, false);
  assert.equal(res1.error?.category, "embedding_disabled");
  assert.equal(mgr.registry.isYouTubeNonEmbeddable("AAAAAAAAAAA"), true);

  // Second play must skip the YouTube embed provider immediately
  const res2 = await mgr.play({ item, mode: "video" });
  assert.equal(res2.ok, false);
  assert.equal(res2.error?.category, "embedding_disabled");
});

// 7. Unsupported media format -> skipped immediately without retry
test("7. Unsupported media format skipped cleanly without invoking provider", async () => {
  const mgr = new PlaybackManager(new ProviderRegistry());
  let invoked = false;
  mgr.registry.register(
    createMockProvider({
      id: "audio-mp3-only",
      supportedFormats: ["mp3"],
      onInit: async () => { invoked = true; },
    }),
  );

  const item = makeItem({
    sources: [{ id: "s-dash", url: "https://cdn.example.com/a.mpd", format: "dash", authorized: true }],
  });
  const res = await mgr.play({ item, mode: "music" });
  assert.equal(res.ok, false);
  assert.equal(invoked, false);
});

// 8. HTTP 403 -> permission error, does NOT blindly fail over
test("8. HTTP 403 halts blind failover and flags permission error", async () => {
  const mgr = new PlaybackManager(new ProviderRegistry());
  let secondCalled = false;
  mgr.registry.register(
    createMockProvider({
      id: "p-403",
      priority: 1,
      maxRetries: 2,
      onInit: async () => { throw new Error("HTTP 403 Forbidden"); },
    }),
  );
  mgr.registry.register(
    createMockProvider({
      id: "p-backup",
      priority: 2,
      onInit: async () => { secondCalled = true; },
    }),
  );

  const res = await mgr.play({ item: makeItem(), mode: "music" });
  assert.equal(res.ok, false);
  assert.equal(res.error?.category, "http_403");
  assert.equal(secondCalled, false);
});

// 9. HTTP 429 -> backoff applied, not blind failover
test("9. HTTP 429 classifies as retryable rate limit with backoff and blocks blind failover", () => {
  const err = classifyPlaybackError("HTTP 429 Too Many Requests", { attempt: 1 });
  assert.equal(err.category, "http_429");
  assert.equal(err.retryable, true);
  assert.equal(err.allowFailover, false);
  assert.ok(err.backoffMs >= 1500);
});

// 10. HTTP 500 -> bounded retry + failover
test("10. HTTP 500 retries once and then fails over to healthy provider", async () => {
  const mgr = new PlaybackManager(new ProviderRegistry());
  let p1Attempts = 0;
  mgr.registry.register(
    createMockProvider({
      id: "p-500",
      priority: 1,
      maxRetries: 1,
      onInit: async () => {
        p1Attempts++;
        throw classifyPlaybackError("HTTP 500", { httpStatus: 500, attempt: 0 });
      },
    }),
  );
  mgr.registry.register(createMockProvider({ id: "p-ok", priority: 2 }));

  const res = await mgr.play({ item: makeItem(), mode: "music" });
  assert.equal(res.ok, true);
  assert.equal(res.providerId, "p-ok");
  assert.equal(p1Attempts, 2);
});

// 11. Rapid track switching -> cancels previous init & cleans up
test("11. Rapid track switching cleans up superseded session and prevents duplicate players", async () => {
  const mgr = new PlaybackManager(new ProviderRegistry());
  let cleanups = 0;
  mgr.registry.register(
    createMockProvider({
      id: "p-switch",
      onInit: async (ctx, setState) => {
        const delay = ctx.item.id === "slow" ? 120 : 10;
        await new Promise((r) => setTimeout(r, delay));
        setState("playing");
      },
      onCleanup: () => { cleanups++; },
    }),
  );

  const p1 = mgr.play({ item: makeItem({ id: "slow" }), mode: "music" });
  const p2 = mgr.play({ item: makeItem({ id: "fast" }), mode: "music" });
  const [r1, r2] = await Promise.all([p1, p2]);

  assert.equal(r1.ok, false);
  assert.equal(r2.ok, true);
  assert.ok(cleanups >= 1);
  assert.equal(mgr.getActiveSession("music")?.item.id, "fast");
});

// 12. Switching Music -> Video stops Music (mutual exclusion)
test("12. Switching from Music Player to Video Player stops Music immediately", async () => {
  const mgr = new PlaybackManager(new ProviderRegistry());
  let musicStopped = false;
  let uiNotified = false;
  mgr.registerModeStopHandler("music", () => { uiNotified = true; });

  mgr.registry.register(
    createMockProvider({
      id: "audio-p",
      mode: "music",
      supportedFormats: ["mp3"],
      onStop: () => { musicStopped = true; },
    }),
  );
  mgr.registry.register(
    createMockProvider({
      id: "video-p",
      mode: "video",
      supportedFormats: ["mp4"],
    }),
  );

  await mgr.play({ item: makeItem(), mode: "music" });
  assert.ok(mgr.getActiveSession("music"));

  await mgr.play({
    item: makeItem({
      id: "vid-1",
      contentType: "video",
      preferredMode: "video",
      sources: [{ id: "vs-1", url: "https://cdn.example.com/v.mp4", format: "mp4", authorized: true }],
    }),
    mode: "video",
  });

  assert.equal(musicStopped, true);
  assert.equal(uiNotified, true);
  assert.equal(mgr.getActiveSession("music"), undefined);
  assert.equal(mgr.getActiveSession("video")?.item.id, "vid-1");
});

// 13. Newly added video plays immediately with normalized metadata
test("13. Newly added video plays immediately without reload", async () => {
  const mgr = new PlaybackManager(new ProviderRegistry());
  mgr.registry.register(
    createMockProvider({
      id: "video-yt",
      mode: "video",
      supportedFormats: ["youtube"],
    }),
  );
  const newVideo = makeItem({
    id: "new-vid",
    contentType: "video",
    preferredMode: "video",
    videoId: "dQw4w9WgXcQ",
    sources: [{ id: "yt-s", url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", format: "youtube", authorized: true, isPrimary: true }],
  });
  const res = await mgr.play({ item: newVideo, mode: "video" });
  assert.equal(res.ok, true);
  assert.equal(mgr.getDiagnosticSnapshot().currentVideoId, "dQw4w9WgXcQ");
});

// 14. Fresh manager (simulating browser refresh) starts in idle state
test("14. Fresh PlaybackManager starts cleanly in idle state after refresh", () => {
  const mgr = new PlaybackManager(new ProviderRegistry());
  const snap = mgr.getDiagnosticSnapshot();
  assert.equal(snap.playbackState, "idle");
  assert.equal(snap.currentProviderId, null);
});

// 15. All providers unavailable -> clear error, never marked played
test("15. All providers unavailable returns error and never fires onConfirmedPlay", async () => {
  const mgr = new PlaybackManager(new ProviderRegistry());
  let confirmed = false;
  mgr.registry.register(createMockProvider({ id: "down-1", available: false }));
  mgr.registry.register(createMockProvider({ id: "down-2", available: false }));

  const res = await mgr.play({
    item: makeItem(),
    mode: "music",
    onConfirmedPlay: () => { confirmed = true; },
  });
  assert.equal(res.ok, false);
  assert.equal(confirmed, false);
  assert.equal(res.error?.category, "no_authorized_source");
});

// Security check: diagnostics redact sensitive query parameters
test("Diagnostics URL redaction strips tokens, signatures, and API keys", () => {
  const clean = redactUrl("https://cdn.example.com/a.mp3?token=secret123&sig=abc&api_key=xyz&q=ok");
  assert.ok(!clean.includes("secret123"));
  assert.ok(!clean.includes("abc"));
  assert.ok(!clean.includes("xyz"));
  assert.ok(clean.includes("q=ok"));
});
