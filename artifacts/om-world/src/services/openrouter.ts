export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  htmlPreview?: string;
  model?: string;
}

export interface OpenRouterStatus {
  keyIndex: number;
  totalKeys: number;
  maskedKey: string;
  model: string;
}

export interface OpenRouterConfig {
  keys: string[];
  preferredModel: string;
  fallbackModels: string[];
}

export const DEFAULT_OPENROUTER_MODELS = [
  "openrouter/free",
  "google/gemma-4-31b-it:free",
  "z-ai/glm-5.3:free",
  "nvidia/nemotron-3.5-lightning:free",
  "nvidia/nemotron-3-ultra-550b-a55b:free",
  "google/gemma-4-26b-a4b-it:free",
  "prime-intellect/intellect-4:free",
  "recursive/flint-v1.1:free",
];

const DEPRECATED_MODELS = new Set([
  "qwen/qwen-2.5-coder-32b-instruct:free",
  "deepseek/deepseek-chat-v3-0324:free",
  "meta-llama/llama-3.3-70b-instruct:free",
  "google/gemini-2.0-flash-exp:free",
]);

export async function fetchLiveFreeModels(): Promise<string[]> {
  try {
    const res = await fetch("https://openrouter.ai/api/v1/models");
    if (!res.ok) return DEFAULT_OPENROUTER_MODELS;
    const json = await res.json();
    const list: any[] = Array.isArray(json?.data) ? json.data : [];
    const freeIds = list
      .filter((m) => {
        const id = String(m?.id || "");
        if (!id) return false;
        if (id === "openrouter/free") return true;
        if (!id.endsWith(":free")) return false;
        // Skip audio/music-only models or tilde-prefixed internal aliases
        if (id.startsWith("~") || id.includes("lyria")) return false;
        return true;
      })
      .map((m) => String(m.id));
    if (!freeIds.length) return DEFAULT_OPENROUTER_MODELS;
    // Keep openrouter/free first as safest auto-router
    const ordered = Array.from(new Set(["openrouter/free", ...freeIds]));
    return ordered;
  } catch {
    return DEFAULT_OPENROUTER_MODELS;
  }
}

const KEYS_STORAGE_KEY = "om_explainer_or_keys_v1";
const MODEL_STORAGE_KEY = "om_explainer_or_model_v1";

export function loadOpenRouterKeys(): string[] {
  try {
    const raw = localStorage.getItem(KEYS_STORAGE_KEY) || "";
    return raw
      .split(/\r?\n/)
      .map((k) => k.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

export function saveOpenRouterKeys(keysText: string): string[] {
  const cleaned = keysText
    .split(/\r?\n/)
    .map((k) => k.trim())
    .filter(Boolean);
  try {
    localStorage.setItem(KEYS_STORAGE_KEY, cleaned.join("\n"));
  } catch {
    // ignore storage errors
  }
  return cleaned;
}

export function loadPreferredModel(): string {
  try {
    const saved = localStorage.getItem(MODEL_STORAGE_KEY);
    if (!saved || DEPRECATED_MODELS.has(saved)) {
      return DEFAULT_OPENROUTER_MODELS[0];
    }
    return saved;
  } catch {
    return DEFAULT_OPENROUTER_MODELS[0];
  }
}

export function savePreferredModel(model: string) {
  try {
    localStorage.setItem(MODEL_STORAGE_KEY, model.trim() || DEFAULT_OPENROUTER_MODELS[0]);
  } catch {
    // ignore storage errors
  }
}

export function maskApiKey(key: string): string {
  if (key.length <= 12) return "••••••••";
  return `${key.slice(0, 6)}…${key.slice(-4)}`;
}

const CHAT_VISUAL_SYSTEM_PROMPT = `You are a realtime interactive visual AI inside a live sandboxed Canvas/SVG/HTML5 studio.
When the user asks to explain, simulate, or modify anything, reply briefly in 1-2 sentences and ALWAYS output a complete, self-contained HTML5 visual inside a single \`\`\`html ... \`\`\` code block.

Rules for the \`\`\`html\`\`\` visual:
- Deep matte-black background (#0A0A0A), crisp subtle borders, neon emerald (#00FF41) highlights, smooth Canvas 2D or SVG animation.
- Include interactive sliders, buttons, or mouse interaction directly inside the HTML so the user can play with it live.
- If the user asks to modify the previous visual in chat, keep the good parts and apply their exact changes.
- Keep your chat text concise; put all visual magic inside \`\`\`html ... \`\`\`.`;

/** Extract complete or in-progress HTML from markdown ```html fence */
export function extractHtmlFromResponse(text: string): {
  replyText: string;
  html: string | null;
  isCompleteHtml: boolean;
} {
  const fenceStart = text.search(/```html\b/i);
  if (fenceStart === -1) {
    // Fallback if model outputs raw <!DOCTYPE html> without fence
    const rawIdx = text.search(/<!doctype\s+html|<html\b/i);
    if (rawIdx !== -1) {
      const htmlPart = text.slice(rawIdx).trim();
      return {
        replyText: text.slice(0, rawIdx).trim() || "Updated live visual.",
        html: htmlPart,
        isCompleteHtml: /<\/html>/i.test(htmlPart),
      };
    }
    return { replyText: text, html: null, isCompleteHtml: false };
  }

  const afterStart = text.slice(fenceStart).replace(/^```html\s*/i, "");
  const fenceEnd = afterStart.indexOf("```");
  const replyBefore = text.slice(0, fenceStart).trim();

  if (fenceEnd === -1) {
    return {
      replyText: replyBefore || "Building live visual…",
      html: afterStart,
      isCompleteHtml: false,
    };
  }

  const html = afterStart.slice(0, fenceEnd).trim();
  const replyAfter = afterStart.slice(fenceEnd + 3).trim();
  const combinedReply = [replyBefore, replyAfter].filter(Boolean).join("\n\n");
  return {
    replyText: combinedReply || "Live visual ready.",
    html,
    isCompleteHtml: true,
  };
}

export async function streamChatWithRotation(
  history: Array<{ role: "user" | "assistant"; content: string }>,
  config: OpenRouterConfig,
  callbacks: {
    onStatus: (status: OpenRouterStatus) => void;
    onToken: (fullText: string) => void;
  },
  signal?: AbortSignal
): Promise<{ fullText: string; status: OpenRouterStatus }> {
  const keys = config.keys.filter(Boolean);
  if (keys.length === 0) {
    throw new Error("No OpenRouter API keys configured. Click Settings to add one or more keys.");
  }

  const liveModels = await fetchLiveFreeModels();
  const models = Array.from(
    new Set(
      [
        DEPRECATED_MODELS.has(config.preferredModel) ? "" : config.preferredModel,
        ...config.fallbackModels,
        ...liveModels,
      ].filter(Boolean)
    )
  );

  let lastError: Error | null = null;

  for (const model of models) {
    for (let kIdx = 0; kIdx < keys.length; kIdx++) {
      const key = keys[kIdx];
      const status: OpenRouterStatus = {
        keyIndex: kIdx + 1,
        totalKeys: keys.length,
        maskedKey: maskApiKey(key),
        model,
      };
      callbacks.onStatus(status);

      try {
        const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST",
          signal,
          headers: {
            Authorization: `Bearer ${key}`,
            "Content-Type": "application/json",
            "HTTP-Referer":
              typeof window !== "undefined" ? window.location.origin : "http://localhost:4000",
            "X-Title": "OM World Realtime Visual Chat",
          },
          body: JSON.stringify({
            model,
            stream: true,
            temperature: 0.45,
            max_tokens: 4500,
            messages: [
              { role: "system", content: CHAT_VISUAL_SYSTEM_PROMPT },
              ...history.slice(-10),
            ],
          }),
        });

        if (!res.ok || !res.body) {
          const errBody = await res.text().catch(() => "");
          throw new Error(`HTTP ${res.status}: ${errBody.slice(0, 160) || res.statusText}`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let fullText = "";

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data:")) continue;
            const payload = trimmed.slice(5).trim();
            if (payload === "[DONE]") continue;
            try {
              const json = JSON.parse(payload);
              const delta = json?.choices?.[0]?.delta?.content;
              if (typeof delta === "string" && delta.length > 0) {
                fullText += delta;
                callbacks.onToken(fullText);
              }
            } catch {
              // ignore partial SSE JSON
            }
          }
        }

        if (!fullText.trim()) {
          throw new Error("Stream completed with empty output");
        }
        return { fullText, status };
      } catch (err: any) {
        if (err?.name === "AbortError") throw err;
        lastError = err;
        continue;
      }
    }
  }

  throw new Error(
    `All ${keys.length} key(s) across ${models.length} model(s) failed. Last error: ${lastError?.message || "Unknown"}`
  );
}

export const DEMO_VISUAL_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: #0A0A0A; color: #E5E7EB; font-family: system-ui, sans-serif; height: 100vh; display: flex; flex-direction: column; overflow: hidden; }
  .bar { display: flex; justify-content: space-between; align-items: center; padding: 10px 16px; border-bottom: 1px solid rgba(255,255,255,0.08); font-family: monospace; font-size: 12px; }
  .pill { color: #00FF41; border: 1px solid rgba(0,255,65,0.35); background: rgba(0,255,65,0.08); padding: 2px 10px; border-radius: 999px; }
  canvas { flex: 1; width: 100%; display: block; }
  .ctrl { display: flex; gap: 16px; align-items: center; flex-wrap: wrap; padding: 10px 16px; border-top: 1px solid rgba(255,255,255,0.08); font-family: monospace; font-size: 11px; }
  label { display: flex; align-items: center; gap: 8px; color: #9CA3AF; }
  input[type="range"] { accent-color: #00FF41; }
</style>
</head>
<body>
  <div class="bar">
    <span>REALTIME WAVE &amp; ORBIT SANDBOX</span>
    <span class="pill" id="info">f = 2.0 Hz | A = 60 px</span>
  </div>
  <canvas id="c"></canvas>
  <div class="ctrl">
    <label>Frequency <input id="freq" type="range" min="1" max="8" step="0.5" value="2" /></label>
    <label>Amplitude <input id="amp" type="range" min="20" max="140" value="60" /></label>
  </div>
<script>
  const c = document.getElementById('c'), ctx = c.getContext('2d');
  const freq = document.getElementById('freq'), amp = document.getElementById('amp'), info = document.getElementById('info');
  let t = 0;
  function resize(){ c.width = c.clientWidth * devicePixelRatio; c.height = c.clientHeight * devicePixelRatio; ctx.setTransform(devicePixelRatio,0,0,devicePixelRatio,0,0); }
  window.addEventListener('resize', resize); resize();
  function loop(){
    const W = c.clientWidth, H = c.clientHeight, f = Number(freq.value), A = Number(amp.value);
    info.textContent = 'f = ' + f.toFixed(1) + ' Hz | A = ' + A + ' px';
    ctx.clearRect(0,0,W,H);
    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
    for(let x=0;x<W;x+=36){ ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x,H); ctx.stroke(); }
    for(let y=0;y<H;y+=36){ ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(W,y); ctx.stroke(); }
    ctx.strokeStyle = '#00FF41'; ctx.lineWidth = 2.4; ctx.beginPath();
    for(let x=0;x<=W;x+=3){
      const y = H/2 + Math.sin((x/W)*Math.PI*2*f - t) * A;
      x === 0 ? ctx.moveTo(x,y) : ctx.lineTo(x,y);
    }
    ctx.stroke();
    t += 0.05; requestAnimationFrame(loop);
  }
  loop();
</script>
</body>
</html>`;
