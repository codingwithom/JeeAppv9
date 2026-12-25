/* Smart Cutout AI — Strict Privacy Guard
 * Blocks any attempt to transmit user media payloads over fetch, XMLHttpRequest, or sendBeacon.
 * Only allows GET requests to allowlisted static app / model hosts.
 */

export const ALLOWED_MODEL_HOSTS = [
  "storage.googleapis.com",
  "cdn.jsdelivr.net",
  "unpkg.com",
  "huggingface.co",
  "cdn-lfs.huggingface.co",
  "cdn-lfs-us-1.huggingface.co",
  "cas-bridge.xethub.hf.co",
];

const blockedEvents = [];
let guardInstalled = false;

export function isBinaryOrMediaPayload(body) {
  if (!body) return false;
  if (typeof Blob !== "undefined" && body instanceof Blob) return true;
  if (typeof File !== "undefined" && body instanceof File) return true;
  if (typeof FormData !== "undefined" && body instanceof FormData) return true;
  if (typeof ArrayBuffer !== "undefined" && body instanceof ArrayBuffer) return true;
  if (typeof ArrayBuffer !== "undefined" && ArrayBuffer.isView(body)) return true;
  if (typeof URLSearchParams !== "undefined" && body instanceof URLSearchParams) return true;
  if (typeof ReadableStream !== "undefined" && body instanceof ReadableStream) return true;
  return false;
}

export function isAllowedUrl(rawUrl, baseOrigin = (typeof location !== "undefined" ? location.origin : "http://localhost")) {
  try {
    const u = new URL(rawUrl, baseOrigin);
    if (u.protocol === "blob:" || u.protocol === "data:") return true;
    if (u.origin === baseOrigin) return true;
    return ALLOWED_MODEL_HOSTS.includes(u.hostname);
  } catch {
    return false;
  }
}

export function getBlockedPrivacyEvents() {
  return [...blockedEvents];
}

export function installPrivacyGuard(onBlock) {
  if (guardInstalled || typeof window === "undefined") return;
  guardInstalled = true;

  const recordBlock = (transport, url, reason) => {
    const entry = {
      timestamp: new Date().toISOString(),
      transport,
      url: String(url),
      reason,
    };
    blockedEvents.push(entry);
    if (typeof onBlock === "function") onBlock(entry);
    console.warn("[SmartCutoutAI PrivacyGuard] Blocked request:", entry);
  };

  // Intercept fetch()
  if (typeof window.fetch === "function") {
    const originalFetch = window.fetch.bind(window);
    window.fetch = async (input, init = {}) => {
      const url = typeof input === "string" ? input : input?.url || "";
      const method = (init?.method || (typeof input !== "string" && input?.method) || "GET").toUpperCase();
      if (isBinaryOrMediaPayload(init?.body) || (method !== "GET" && method !== "HEAD" && !isLocalBlob(url))) {
        recordBlock("fetch", url, "Blocked outbound media/non-GET request by local-only privacy policy.");
        throw new Error("Privacy Guard blocked an outbound media/upload request.");
      }
      if (!isAllowedUrl(url)) {
        recordBlock("fetch", url, "Host is not in the Smart Cutout AI static model allowlist.");
        throw new Error(`Privacy Guard blocked request to unapproved host: ${url}`);
      }
      return originalFetch(input, init);
    };
  }

  // Intercept XMLHttpRequest
  if (typeof window.XMLHttpRequest === "function") {
    const origOpen = XMLHttpRequest.prototype.open;
    const origSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (method, url, ...rest) {
      this.__scai_method = String(method || "GET").toUpperCase();
      this.__scai_url = String(url || "");
      return origOpen.call(this, method, url, ...rest);
    };
    XMLHttpRequest.prototype.send = function (body) {
      if (isBinaryOrMediaPayload(body) || (this.__scai_method !== "GET" && this.__scai_method !== "HEAD")) {
        recordBlock("xhr", this.__scai_url, "Blocked outbound XHR media/non-GET payload.");
        throw new Error("Privacy Guard blocked XHR media transmission.");
      }
      if (!isAllowedUrl(this.__scai_url)) {
        recordBlock("xhr", this.__scai_url, "XHR host is not in allowlist.");
        throw new Error("Privacy Guard blocked XHR to unapproved host.");
      }
      return origSend.call(this, body);
    };
  }

  // Disable sendBeacon completely
  if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
    navigator.sendBeacon = (url) => {
      recordBlock("sendBeacon", url, "sendBeacon is disabled in Smart Cutout AI.");
      return false;
    };
  }
}

function isLocalBlob(url) {
  return typeof url === "string" && (url.startsWith("blob:") || url.startsWith("data:"));
}
