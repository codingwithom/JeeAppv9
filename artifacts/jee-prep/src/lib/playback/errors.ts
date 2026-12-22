import type { ErrorCategory, PlaybackError } from "./types.ts";

interface ClassifyContext {
  providerId?: string;
  httpStatus?: number;
  retryAfterMs?: number;
  attempt?: number;
  isYouTube?: boolean;
  ytErrorCode?: number;
}

function expBackoff(attempt = 0, baseMs = 600, maxMs = 15_000): number {
  const val = Math.min(maxMs, baseMs * Math.pow(2, Math.max(0, attempt)));
  return Math.round(val);
}

/**
 * Classifies playback errors into structured categories with strict policy rules:
 * - HTTP 401 / auth_failure: do NOT blindly fail over to bypass auth.
 * - HTTP 403: do NOT blindly switch providers; surface permission error.
 * - HTTP 429: apply exponential backoff (respecting Retry-After).
 * - HTTP 404: allow failover to another authorized source for the same item.
 * - Network timeout / HTTP 500: bounded retry with backoff, then failover.
 * - YouTube 101 / 150: mark video non-embeddable; do NOT extract or bypass.
 */
export function classifyPlaybackError(
  rawError: unknown,
  ctx: ClassifyContext = {},
): PlaybackError {
  const attempt = ctx.attempt ?? 0;
  const providerId = ctx.providerId;
  const rawMessage =
    rawError instanceof Error
      ? rawError.message
      : typeof rawError === "string"
        ? rawError
        : (rawError as { message?: string } | null)?.message || "Playback error";
  const lower = rawMessage.toLowerCase();

  // Explicit YouTube IFrame API error codes
  const ytCode =
    typeof ctx.ytErrorCode === "number"
      ? ctx.ytErrorCode
      : typeof (rawError as { ytErrorCode?: number } | null)?.ytErrorCode === "number"
        ? (rawError as { ytErrorCode: number }).ytErrorCode
        : undefined;

  if (ctx.isYouTube || ytCode !== undefined) {
    if (ytCode === 101 || ytCode === 150) {
      return {
        category: "embedding_disabled",
        code: ytCode,
        message: "The video owner disabled playback on external websites.",
        retryable: false,
        allowFailover: true, // only to another *authorized* source for the same content
        backoffMs: 0,
        markNonEmbeddable: true,
        suggestedAction: "Provide another authorized video source or open directly on YouTube.",
        providerId,
        raw: rawError,
      };
    }
    if (ytCode === 153) {
      return {
        category: "init_failure",
        code: 153,
        message: "YouTube player configuration error (missing referrer / origin).",
        retryable: false,
        allowFailover: true,
        backoffMs: 0,
        suggestedAction: "Verify Referrer-Policy is set to strict-origin-when-cross-origin.",
        providerId,
        raw: rawError,
      };
    }
    if (ytCode === 2) {
      return {
        category: "invalid_url",
        code: 2,
        message: "Invalid YouTube video ID.",
        retryable: false,
        allowFailover: false,
        backoffMs: 0,
        suggestedAction: "Check the YouTube video ID or link.",
        providerId,
        raw: rawError,
      };
    }
    if (ytCode === 100) {
      return {
        category: "http_404",
        code: 100,
        message: "YouTube video was removed or set to private.",
        retryable: false,
        allowFailover: true,
        backoffMs: 0,
        suggestedAction: "Check source availability or select another authorized source.",
        providerId,
        raw: rawError,
      };
    }
    if (ytCode === 5) {
      return {
        category: "media_decode_error",
        code: 5,
        message: "HTML5 player error inside YouTube embed.",
        retryable: true,
        allowFailover: true,
        backoffMs: expBackoff(attempt, 400, 3000),
        suggestedAction: "Retry or switch to the alternate official embed player.",
        providerId,
        raw: rawError,
      };
    }
  }

  // Explicit HTTP status codes
  const statusMatch =
    ctx.httpStatus ??
    (rawError as { status?: number; httpStatus?: number } | null)?.status ??
    (rawError as { httpStatus?: number } | null)?.httpStatus ??
    (() => {
      const m = rawMessage.match(/\bHTTP\s*(400|401|403|404|429|5\d\d)\b/i);
      return m ? Number(m[1]) : undefined;
    })();

  if (statusMatch === 400) {
    return {
      category: "http_400",
      code: 400,
      message: rawMessage || "Bad media request (HTTP 400).",
      retryable: false,
      allowFailover: true,
      backoffMs: 0,
      suggestedAction: "Verify the source URL and parameters.",
      providerId,
      raw: rawError,
    };
  }
  if (statusMatch === 401) {
    return {
      category: "http_401",
      code: 401,
      message: "Authentication required to access this media source (HTTP 401).",
      retryable: false,
      allowFailover: false,
      backoffMs: 0,
      suggestedAction: "Sign in or refresh authorization for this provider.",
      providerId,
      raw: rawError,
    };
  }
  if (statusMatch === 403) {
    return {
      category: "http_403",
      code: 403,
      message: "Access denied for this media source (HTTP 403). Investigate permissions before switching.",
      retryable: false,
      allowFailover: false,
      backoffMs: 0,
      suggestedAction: "Check access permissions, signed URL expiry, or license entitlement.",
      providerId,
      raw: rawError,
    };
  }
  if (statusMatch === 404) {
    return {
      category: "http_404",
      code: 404,
      message: "Media source not found (HTTP 404).",
      retryable: false,
      allowFailover: true,
      backoffMs: 0,
      suggestedAction: "Check source availability or add an alternate authorized URL.",
      providerId,
      raw: rawError,
    };
  }
  if (statusMatch === 429) {
    const backoff = ctx.retryAfterMs ?? expBackoff(attempt, 1500, 30_000);
    return {
      category: "http_429",
      code: 429,
      message: `Rate limited by provider (HTTP 429). Retrying after ${Math.round(backoff / 1000)}s backoff.`,
      retryable: true,
      allowFailover: false,
      backoffMs: backoff,
      suggestedAction: "Wait for rate limit cooldown before retrying.",
      providerId,
      raw: rawError,
    };
  }
  if (statusMatch && statusMatch >= 500) {
    return {
      category: "http_500",
      code: statusMatch,
      message: `Provider server error (HTTP ${statusMatch}).`,
      retryable: true,
      allowFailover: true,
      backoffMs: expBackoff(attempt, 700, 6000),
      suggestedAction: "Temporary server issue; will retry and fall back if eligible.",
      providerId,
      raw: rawError,
    };
  }

  // HTMLMediaElement MediaError codes
  const mediaCode = (rawError as { mediaErrorCode?: number } | null)?.mediaErrorCode;
  if (mediaCode === 4 || lower.includes("not supported") || lower.includes("unsupported format")) {
    return {
      category: "unsupported_format",
      code: mediaCode ?? "FORMAT",
      message: rawMessage || "Media format is not supported by this browser/provider.",
      retryable: false,
      allowFailover: true,
      backoffMs: 0,
      suggestedAction: "Try a compatible format (MP3/M4A/MP4/HLS).",
      providerId,
      raw: rawError,
    };
  }
  if (lower.includes("unsupported codec") || lower.includes("codec")) {
    return {
      category: "unsupported_codec",
      code: "CODEC",
      message: rawMessage || "Media codec is not supported by this browser.",
      retryable: false,
      allowFailover: true,
      backoffMs: 0,
      suggestedAction: "Try a different encoded format for the same item.",
      providerId,
      raw: rawError,
    };
  }
  if (mediaCode === 3 || lower.includes("decode")) {
    return {
      category: "media_decode_error",
      code: mediaCode ?? "DECODE",
      message: rawMessage || "Media decoding error.",
      retryable: false,
      allowFailover: true,
      backoffMs: 0,
      suggestedAction: "Verify the file is not corrupted or try another format.",
      providerId,
      raw: rawError,
    };
  }

  // Network / CORS / DNS / Timeout heuristics
  let category: ErrorCategory = "unknown";
  let retryable = false;
  let allowFailover = true;
  let backoffMs = 0;

  if (lower.includes("timeout") || lower.includes("timed out") || lower.includes("aborterror")) {
    category = "network_timeout";
    retryable = true;
    backoffMs = expBackoff(attempt, 600, 4000);
  } else if (lower.includes("cors") || lower.includes("cross-origin") || lower.includes("access-control")) {
    category = "cors_failure";
    retryable = false;
  } else if (lower.includes("dns") || lower.includes("enotfound") || lower.includes("err_name_not_resolved")) {
    category = "dns_failure";
    retryable = false;
  } else if (lower.includes("invalid url") || lower.includes("invalid video id") || lower.includes("malformed")) {
    category = "invalid_url";
    retryable = false;
    allowFailover = false;
  } else if (lower.includes("auth") || lower.includes("unauthorized") || lower.includes("credential")) {
    category = "auth_failure";
    retryable = false;
    allowFailover = false;
  } else if (lower.includes("unavailable") || lower.includes("offline") || lower.includes("failed to fetch")) {
    category = "provider_unavailable";
    retryable = true;
    backoffMs = expBackoff(attempt, 800, 5000);
  } else if (lower.includes("embedding disabled") || lower.includes("embed")) {
    category = "embedding_disabled";
    retryable = false;
  } else if (lower.includes("no authorized")) {
    category = "no_authorized_source";
    retryable = false;
    allowFailover = false;
  } else if (lower.includes("init")) {
    category = "init_failure";
    retryable = true;
    backoffMs = expBackoff(attempt, 500, 2500);
  }

  return {
    category,
    code: category.toUpperCase(),
    message: rawMessage,
    retryable,
    allowFailover,
    backoffMs,
    markNonEmbeddable: category === "embedding_disabled",
    providerId,
    raw: rawError,
  };
}

/**
 * Redacts query tokens, signatures, API keys, and passwords from URLs before logging/export.
 */
export function redactUrl(rawUrl: string): string {
  if (!rawUrl) return "";
  if (rawUrl.startsWith("blob:")) return "blob:[local-object-url]";
  if (rawUrl.startsWith("data:")) return "data:[inline-media]";
  try {
    const u = new URL(rawUrl, "https://placeholder.local");
    const sensitiveParams = ["token", "sig", "signature", "key", "api_key", "apikey", "auth", "access_token", "password", "cookie"];
    for (const p of sensitiveParams) {
      if (u.searchParams.has(p)) {
        u.searchParams.set(p, "[REDACTED]");
      }
    }
    if (rawUrl.startsWith("http://") || rawUrl.startsWith("https://")) {
      return u.toString();
    }
    return `${u.pathname}${u.search}`;
  } catch {
    return rawUrl.slice(0, 64);
  }
}
