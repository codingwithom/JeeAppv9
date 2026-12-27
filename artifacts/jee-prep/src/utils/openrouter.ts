/**
 * Multi-key OpenRouter API management & automatic failover utility.
 * Stores keys in localStorage ("jee_openrouter_api_keys" + legacy "jee_openrouter_api_key")
 * and automatically shifts to the next key whenever a request fails (rate limit,
 * exhausted credits, invalid key, network/timeout error, etc.) until a valid response
 * is received or all keys are exhausted.
 */

export const OPENROUTER_KEYS_STORAGE_KEY = "jee_openrouter_api_keys";
export const OPENROUTER_LEGACY_KEY_STORAGE_KEY = "jee_openrouter_api_key";
export const OPENROUTER_ACTIVE_IDX_KEY = "jee_openrouter_active_key_idx";

const deadApiKeys = new Set<string>();
const dailyFreeExhaustedKeys = new Set<string>();

function getDailyFreeKeyToken(apiKey: string): string {
  const today = new Date().toISOString().slice(0, 10);
  return `${apiKey}|${today}`;
}

function isFreeModelDailyLimitError(status: number, message: string): boolean {
  const msg = message.toLowerCase();
  return (
    status === 429 &&
    (msg.includes("free-models-per-day") || msg.includes("free models per day"))
  );
}

/**
 * Categorized OpenRouter free model catalog in priority order.
 */
export const OPENROUTER_MODEL_CATALOG = {
  chat: [
    "prime-intellect/intellect-4:free",
    "nvidia/nemotron-3-ultra-550b-a55b:free",
    "google/gemma-4-31b-it:free",
    "google/gemma-4-26b-a4b-it:free",
    "z-ai/glm-latest:free",
    "z-ai/glm-5.3:free",
    "nvidia/nemotron-3.5-lightning:free",
    "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
    "particle-ai/particle-1:free",
    "liquid/lfm-3-1.7b:free",
  ],
  coding: [
    "recursive/flint-latest:free",
    "recursive/flint-v1.1:free",
    "particle-ai/particle-1:free",
    "prime-intellect/intellect-4:free",
    "z-ai/glm-5.3:free",
  ],
  fast: [
    "nvidia/nemotron-3.5-lightning:free",
    "google/gemma-4-26b-a4b-it:free",
    "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
    "liquid/lfm-3-1.7b:free",
  ],
  toolcall: [
    "prime-intellect/intellect-4:free",
    "recursive/flint-latest:free",
    "recursive/flint-v1.1:free",
    "z-ai/glm-5.3:free",
    "liquid/lfm-3-1.7b:free",
  ],
  vision: [
    "nvidia/nemotron-3.5-super-vl:free",
    "google/gemma-4-31b-it:free",
    "google/gemma-4-26b-a4b-it:free",
    "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
    "particle-ai/particle-1:free",
  ],
  embeddings: [
    "nvidia/nemotron-3.5-embed-1b:free",
    "nvidia/llama-nemotron-embed-vl-1b-v2:free",
  ],
  stt: [
    "inworld/inworld-stt-1.5-realtime:free",
    "fish-audio/transcribe-2-pro:free",
  ],
  tts: [
    "inworld/inworld-tts-2-realtime:free",
    "inworld/inworld-tts-2-flash-realtime:free",
    "fish-audio/s3-pro:free",
    "heygen/heygen-voice-turbo:free",
  ],
  decision: [
    "perplexity/decider-v1.3:free",
    "perplexity/decider-flash-v1.3:free",
    "nvidia/nemotron-3.5-decision-8b:free",
    "antdigital/lingdt-decision-fast-1.0:free",
    "langchain/raven-1:free",
  ],
} as const;

export type OpenRouterModelCategory = keyof typeof OPENROUTER_MODEL_CATALOG;

/**
 * Returns an ordered, deduplicated list of models starting with the requested category,
 * followed by full cross-category fallbacks and `openrouter/free` so if one model fails,
 * the system keeps retrying across other working models until an answer is returned.
 */
export function getModelsForCategory(
  category: OpenRouterModelCategory,
  extraPrimaryModels: string[] = []
): string[] {
  let base: string[] = [];
  switch (category) {
    case "coding":
      base = [
        ...OPENROUTER_MODEL_CATALOG.coding,
        ...OPENROUTER_MODEL_CATALOG.chat,
        "openrouter/free",
      ];
      break;
    case "toolcall":
      base = [
        ...OPENROUTER_MODEL_CATALOG.toolcall,
        ...OPENROUTER_MODEL_CATALOG.chat,
        ...OPENROUTER_MODEL_CATALOG.coding,
        "openrouter/free",
      ];
      break;
    case "fast":
      base = [
        ...OPENROUTER_MODEL_CATALOG.fast,
        ...OPENROUTER_MODEL_CATALOG.chat,
        "openrouter/free",
      ];
      break;
    case "vision":
      base = [
        ...OPENROUTER_MODEL_CATALOG.vision,
        "openrouter/free",
      ];
      break;
    case "decision":
      base = [
        ...OPENROUTER_MODEL_CATALOG.decision,
        ...OPENROUTER_MODEL_CATALOG.fast,
        ...OPENROUTER_MODEL_CATALOG.chat,
        "openrouter/free",
      ];
      break;
    case "embeddings":
      base = [...OPENROUTER_MODEL_CATALOG.embeddings];
      break;
    case "stt":
      base = [...OPENROUTER_MODEL_CATALOG.stt];
      break;
    case "tts":
      base = [...OPENROUTER_MODEL_CATALOG.tts];
      break;
    case "chat":
    default:
      base = [
        ...OPENROUTER_MODEL_CATALOG.chat,
        ...OPENROUTER_MODEL_CATALOG.coding,
        "openrouter/free",
      ];
      break;
  }

  return Array.from(new Set([...extraPrimaryModels, ...base]));
}

/**
 * Detects the best model category for a user query.
 */
export function detectQueryModelCategory(
  query: string,
  options: { hasImages?: boolean; isToolOrSearch?: boolean } = {}
): OpenRouterModelCategory {
  if (options.hasImages) return "vision";
  const lower = (query || "").toLowerCase();

  const isCode =
    /\b(code|coding|script|program|programming|function|html|css|javascript|typescript|python|java|c\+\+|react|sql|bug|debug|algorithm|regex|api)\b/i.test(
      lower
    );
  if (isCode) return "coding";

  if (options.isToolOrSearch) return "toolcall";

  const isShortFast =
    lower.trim().length > 0 &&
    lower.trim().length < 45 &&
    !/\b(solve|derive|prove|calculus|integral|derivative|differential|physics|chemistry|math|jee|neet|upsc|explain|detail|step)\b/i.test(
      lower
    );
  if (isShortFast) return "fast";

  return "chat";
}

/**
 * Parse raw string or array into a clean, deduplicated list of trimmed non-empty API keys.
 * Supports newline, comma, or semicolon separated strings when pasting multiple keys.
 */
export function normalizeApiKeyList(input: string | string[]): string[] {
  const rawItems = Array.isArray(input)
    ? input
    : input.split(/[\r\n,;]+/);

  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of rawItems) {
    const trimmed = String(item || "").trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      result.push(trimmed);
    }
  }
  return result;
}

/**
 * Returns all configured OpenRouter API keys, merging legacy single-key storage if present.
 */
export function getOpenRouterApiKeys(): string[] {
  let keys: string[] = [];
  try {
    const rawArray = localStorage.getItem(OPENROUTER_KEYS_STORAGE_KEY);
    if (rawArray) {
      const parsed = JSON.parse(rawArray);
      if (Array.isArray(parsed)) {
        keys = normalizeApiKeyList(parsed);
      }
    }
  } catch {
    // ignore malformed JSON
  }

  const legacy = (localStorage.getItem(OPENROUTER_LEGACY_KEY_STORAGE_KEY) || "").trim();
  if (legacy && !keys.includes(legacy)) {
    keys = [legacy, ...keys];
  }

  return keys;
}

/**
 * Persists the list of OpenRouter API keys to localStorage and keeps the legacy key synced.
 */
export function saveOpenRouterApiKeys(keys: string[]): string[] {
  deadApiKeys.clear();
  dailyFreeExhaustedKeys.clear();
  const cleaned = normalizeApiKeyList(keys);
  try {
    if (cleaned.length > 0) {
      localStorage.setItem(OPENROUTER_KEYS_STORAGE_KEY, JSON.stringify(cleaned));
      localStorage.setItem(OPENROUTER_LEGACY_KEY_STORAGE_KEY, cleaned[0]);
    } else {
      localStorage.removeItem(OPENROUTER_KEYS_STORAGE_KEY);
      localStorage.removeItem(OPENROUTER_LEGACY_KEY_STORAGE_KEY);
      localStorage.removeItem(OPENROUTER_ACTIVE_IDX_KEY);
    }
  } catch {
    // ignore storage errors
  }
  return cleaned;
}

/**
 * Returns true if at least one OpenRouter API key is configured.
 */
export function hasOpenRouterApiKey(): boolean {
  return getOpenRouterApiKeys().length > 0;
}

function getActiveKeyStartIndex(totalKeys: number): number {
  if (totalKeys <= 1) return 0;
  try {
    const raw = localStorage.getItem(OPENROUTER_ACTIVE_IDX_KEY);
    const parsed = raw ? parseInt(raw, 10) : 0;
    if (!Number.isNaN(parsed) && parsed >= 0 && parsed < totalKeys) {
      return parsed;
    }
  } catch {
    // ignore
  }
  return 0;
}

function setActiveKeyIndex(index: number): void {
  try {
    localStorage.setItem(OPENROUTER_ACTIVE_IDX_KEY, String(index));
  } catch {
    // ignore
  }
}

export interface OpenRouterFetchOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  useCorsProxyFallback?: boolean;
  includeAppHeaders?: boolean;
}

export interface OpenRouterChatResult {
  response: Response;
  data: any;
  apiKeyUsed: string;
  keyIndex: number;
}

function isCreditExhaustedError(status: number, message: string): boolean {
  const msg = message.toLowerCase();
  return (
    status === 402 ||
    msg.includes("credit") ||
    msg.includes("balance") ||
    msg.includes("insufficient funds") ||
    msg.includes("insufficient balance") ||
    msg.includes("payment required")
  );
}

async function fetchWithOptionalProxy(
  url: string,
  headers: Record<string, string>,
  body: string,
  signal: AbortSignal | undefined,
  parentSignal: AbortSignal | undefined,
  useCorsProxyFallback: boolean
): Promise<Response> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers,
      body,
      signal,
    });
    if (!res.ok && useCorsProxyFallback && (res.status === 0 || res.status >= 500)) {
      // Retry via corsproxy only on network/5xx when requested
      return await fetch(`https://corsproxy.io/?${encodeURIComponent(url)}`, {
        method: "POST",
        headers,
        body,
        signal,
      });
    }
    return res;
  } catch (err: any) {
    if (err?.name === "AbortError" && parentSignal?.aborted) {
      throw err;
    }
    if (!useCorsProxyFallback || err?.name === "AbortError") {
      throw err;
    }
    return await fetch(`https://corsproxy.io/?${encodeURIComponent(url)}`, {
      method: "POST",
      headers,
      body,
      signal,
    });
  }
}

/**
 * Calls OpenRouter /api/v1/chat/completions with automatic failover across all saved API keys.
 * Starts from the last known working key and rotates through every configured key until one
 * returns a successful JSON response.
 */
export async function fetchOpenRouterChatWithFailover(
  payload: Record<string, any>,
  options: OpenRouterFetchOptions = {}
): Promise<OpenRouterChatResult> {
  const keys = getOpenRouterApiKeys();
  if (keys.length === 0) {
    throw new Error("Please set your OpenRouter API Key in the Admin Panel first!");
  }

  const {
    signal: parentSignal,
    timeoutMs,
    useCorsProxyFallback = true,
    includeAppHeaders = true,
  } = options;

  const startIdx = getActiveKeyStartIndex(keys.length);
  const bodyStr = JSON.stringify(payload);
  const url = "https://openrouter.ai/api/v1/chat/completions";

  const isFreeModel = String(payload?.model || "").includes(":free") || payload?.model === "openrouter/free";

  const activeIndices = Array.from({ length: keys.length }, (_, o) => (startIdx + o) % keys.length).filter(
    (idx) => {
      const k = keys[idx];
      if (deadApiKeys.has(k)) return false;
      if (isFreeModel && dailyFreeExhaustedKeys.has(getDailyFreeKeyToken(k))) return false;
      return true;
    }
  );

  if (isFreeModel && activeIndices.length === 0) {
    const err = new Error(
      "Daily OpenRouter free-model limit reached across all configured API keys. Add a new OpenRouter API key in Admin Panel (or add credits on OpenRouter). Local StudE commands still work offline!"
    );
    (err as any).status = 429;
    (err as any).isFreeDailyLimitExhausted = true;
    throw err;
  }

  const indicesToTry = activeIndices.length > 0 ? activeIndices : Array.from({ length: keys.length }, (_, o) => (startIdx + o) % keys.length);

  let lastError: Error | null = null;
  let allCreditExhausted = true;
  let allFreeDailyExhausted = isFreeModel;

  for (const keyIndex of indicesToTry) {
    if (parentSignal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }

    const apiKey = keys[keyIndex];

    const attemptController = new AbortController();
    const onParentAbort = () => attemptController.abort();
    parentSignal?.addEventListener("abort", onParentAbort);

    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    if (timeoutMs && timeoutMs > 0) {
      timeoutId = setTimeout(() => attemptController.abort(), timeoutMs);
    }

    try {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      };
      if (includeAppHeaders && typeof window !== "undefined") {
        headers["HTTP-Referer"] = window.location.href;
        headers["X-Title"] = "StudE";
      }

      const response = await fetchWithOptionalProxy(
        url,
        headers,
        bodyStr,
        attemptController.signal,
        parentSignal,
        useCorsProxyFallback
      );

      if (timeoutId) clearTimeout(timeoutId);
      parentSignal?.removeEventListener("abort", onParentAbort);

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        let errorMsg = response.statusText || String(response.status);
        let errorCode = response.status;
        if (errData.error?.message) errorMsg = errData.error.message;
        else if (typeof errData.detail === "string") errorMsg = errData.detail;
        else if (Array.isArray(errData.detail)) errorMsg = JSON.stringify(errData.detail);
        else if (errData.title) errorMsg = errData.title;
        if (errData.error?.code) errorCode = errData.error.code;

        if (!isCreditExhaustedError(errorCode, errorMsg)) {
          allCreditExhausted = false;
        }
        if (isFreeModelDailyLimitError(errorCode, errorMsg)) {
          dailyFreeExhaustedKeys.add(getDailyFreeKeyToken(apiKey));
        } else {
          allFreeDailyExhausted = false;
        }
        if (errorCode === 401 || /user not found/i.test(errorMsg)) {
          deadApiKeys.add(apiKey);
        }

        const err = new Error(`OpenRouter Error (${payload.model || "unknown"}, key #${keyIndex + 1}): ${errorMsg}`);
        (err as any).status = errorCode;
        (err as any).isCreditExhausted = isCreditExhaustedError(errorCode, errorMsg);
        (err as any).isFreeDailyLimitExhausted = isFreeModelDailyLimitError(errorCode, errorMsg);
        lastError = err;
        console.warn(`[OpenRouter Failover] Key #${keyIndex + 1} failed (${errorCode}: ${errorMsg}). Shifting to next key...`);
        continue;
      }

      const data = await response.json();
      if (data?.error) {
        const errorMsg = data.error.message || JSON.stringify(data.error);
        const errorCode = data.error.code || 500;
        if (!isCreditExhaustedError(errorCode, errorMsg)) {
          allCreditExhausted = false;
        }
        if (isFreeModelDailyLimitError(errorCode, errorMsg)) {
          dailyFreeExhaustedKeys.add(getDailyFreeKeyToken(apiKey));
        } else {
          allFreeDailyExhausted = false;
        }
        if (errorCode === 401 || /user not found/i.test(errorMsg)) {
          deadApiKeys.add(apiKey);
        }
        const err = new Error(`OpenRouter Error (${payload.model || "unknown"}, key #${keyIndex + 1}): ${errorMsg}`);
        (err as any).status = errorCode;
        (err as any).isFreeDailyLimitExhausted = isFreeModelDailyLimitError(errorCode, errorMsg);
        lastError = err;
        console.warn(`[OpenRouter Failover] Key #${keyIndex + 1} returned error payload (${errorMsg}). Shifting to next key...`);
        continue;
      }

      // Success! Remember this working key for subsequent requests
      setActiveKeyIndex(keyIndex);
      return { response, data, apiKeyUsed: apiKey, keyIndex };
    } catch (err: any) {
      if (timeoutId) clearTimeout(timeoutId);
      parentSignal?.removeEventListener("abort", onParentAbort);

      if (err?.name === "AbortError" && parentSignal?.aborted) {
        throw err;
      }

      allCreditExhausted = false;
      allFreeDailyExhausted = false;
      lastError = err instanceof Error ? err : new Error(String(err));
      console.warn(`[OpenRouter Failover] Key #${keyIndex + 1} threw error (${lastError.message}). Shifting to next key...`);
    }
  }

  if (allFreeDailyExhausted) {
    const err = new Error(
      "Daily OpenRouter free-model limit reached across all configured API keys. Add a new OpenRouter API key in Admin Panel (or add credits on OpenRouter). Local StudE commands still work offline!"
    );
    (err as any).status = 429;
    (err as any).isFreeDailyLimitExhausted = true;
    throw err;
  }
  if (allCreditExhausted && lastError) {
    (lastError as any).isCreditExhausted = true;
  }
  throw lastError || new Error("All OpenRouter API keys failed.");
}

/**
 * Calls OpenRouter /api/v1/embeddings with automatic failover across all saved API keys.
 */
export async function fetchOpenRouterEmbeddingsWithFailover(
  text: string,
  model = "nvidia/llama-nemotron-embed-vl-1b-v2:free"
): Promise<number[]> {
  const keys = getOpenRouterApiKeys();
  if (keys.length === 0) {
    throw new Error("OpenRouter API Key is missing. Please configure it in Settings.");
  }

  const startIdx = getActiveKeyStartIndex(keys.length);
  let lastError: Error | null = null;

  for (let offset = 0; offset < keys.length; offset++) {
    const keyIndex = (startIdx + offset) % keys.length;
    const apiKey = keys[keyIndex];

    try {
      const response = await fetch("https://openrouter.ai/api/v1/embeddings", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ model, input: text }),
      });

      if (!response.ok) {
        const errText = await response.text();
        lastError = new Error(`OpenRouter Embedding Error: ${response.statusText} - ${errText}`);
        console.warn(`[OpenRouter Embeddings Failover] Key #${keyIndex + 1} failed. Shifting to next key...`);
        continue;
      }

      const data = await response.json();
      if (data?.data?.[0]?.embedding) {
        setActiveKeyIndex(keyIndex);
        return data.data[0].embedding;
      }
      lastError = new Error("Invalid embedding response format.");
    } catch (err: any) {
      lastError = err instanceof Error ? err : new Error(String(err));
    }
  }

  throw lastError || new Error("All OpenRouter API keys failed for embeddings.");
}
