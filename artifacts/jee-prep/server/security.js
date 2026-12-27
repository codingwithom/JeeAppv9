import dns from "node:dns/promises";
import net from "node:net";

/**
 * Checks whether an IPv4 or IPv6 address belongs to a private, loopback,
 * link-local, or reserved internal network range (SSRF protection).
 */
export function isPrivateOrReservedIP(ip) {
  if (!ip) return true;
  const normalized = ip.toLowerCase().replace(/^::ffff:/, "");

  if (net.isIPv4(normalized)) {
    const parts = normalized.split(".").map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a >= 224) return true; // multicast / reserved
    return false;
  }

  if (net.isIPv6(normalized)) {
    if (normalized === "::" || normalized === "::1") return true;
    if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true; // fc00::/7 unique local
    if (normalized.startsWith("fe80")) return true; // fe80::/10 link-local
    if (normalized.startsWith("ff")) return true; // multicast
    return false;
  }

  return true;
}

/**
 * Validates that a URL is a safe, publicly routable http/https URL.
 * Throws an Error if the URL is invalid, uses a disallowed protocol,
 * or resolves to a private/internal IP address.
 */
export async function validatePublicUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") {
    throw new Error("Invalid URL: must be a non-empty string.");
  }
  const trimmed = rawUrl.trim();
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Malformed URL: ${trimmed}`);
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Disallowed URL protocol: ${parsed.protocol}`);
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal")
  ) {
    throw new Error(`Blocked internal hostname: ${hostname}`);
  }

  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIP(hostname)) {
      throw new Error(`Blocked private/reserved IP address: ${hostname}`);
    }
    return parsed.toString();
  }

  try {
    const records = await dns.lookup(hostname, { all: true });
    if (!records || records.length === 0) {
      throw new Error(`Could not resolve hostname: ${hostname}`);
    }
    for (const rec of records) {
      if (isPrivateOrReservedIP(rec.address)) {
        throw new Error(`Blocked resolution to private IP (${rec.address}) for ${hostname}`);
      }
    }
  } catch (err) {
    if (err.message?.startsWith("Blocked")) throw err;
    throw new Error(`DNS resolution failed for ${hostname}: ${err.message}`);
  }

  return parsed.toString();
}

/**
 * Safely fetches a public URL with SSRF validation, redirect checks, timeout, and size cap.
 */
export async function safeFetchPublic(rawUrl, options = {}) {
  const {
    timeoutMs = 10000,
    maxBytes = 2 * 1024 * 1024,
    headers = {},
    maxRedirects = 4,
  } = options;

  let currentUrl = await validatePublicUrl(rawUrl);

  for (let i = 0; i <= maxRedirects; i++) {
    const res = await fetch(currentUrl, {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,application/json;q=0.8,*/*;q=0.7",
        ...headers,
      },
    });

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) throw new Error(`Redirect (${res.status}) missing Location header.`);
      const nextUrl = new URL(loc, currentUrl).toString();
      currentUrl = await validatePublicUrl(nextUrl);
      continue;
    }

    const contentLength = Number(res.headers.get("content-length") || 0);
    if (contentLength > maxBytes) {
      throw new Error(`Response too large (${contentLength} bytes > ${maxBytes} limit).`);
    }

    const buffer = await res.arrayBuffer();
    if (buffer.byteLength > maxBytes) {
      throw new Error(`Response body exceeded ${maxBytes} byte limit.`);
    }

    const text = new TextDecoder("utf-8", { fatal: false }).decode(buffer);
    return {
      ok: res.ok,
      status: res.status,
      url: currentUrl,
      contentType: res.headers.get("content-type") || "",
      text,
    };
  }

  throw new Error("Too many redirects.");
}

/**
 * Strips scripts, styles, HTML tags, and normalizes whitespace.
 */
export function sanitizeHtmlToText(html, maxChars = 15000) {
  if (!html || typeof html !== "string") return "";
  let cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(br|p|div|li|tr|h[1-6]|section|article)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (cleaned.length > maxChars) {
    cleaned = cleaned.slice(0, maxChars) + "\n...[truncated]";
  }
  return cleaned;
}
