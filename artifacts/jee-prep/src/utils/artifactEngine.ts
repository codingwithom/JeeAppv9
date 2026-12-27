import { fetchOpenRouterChatWithFailover, getModelsForCategory } from "./openrouter";

export type ArtifactCategory =
  | "threejs-3d"
  | "scientific-sim"
  | "web-app"
  | "game"
  | "chart-dashboard"
  | "svg-diagram"
  | "math-viz";

export interface ArtifactVersion {
  version: number;
  createdAt: string;
  title: string;
  files: {
    "index.html": string;
    "styles.css"?: string;
    "app.js"?: string;
  };
  compiledHtml: string;
}

export interface ArtifactData {
  id: string;
  title: string;
  category: ArtifactCategory;
  currentVersion: number;
  versions: ArtifactVersion[];
}

export interface ArtifactClassification {
  isArtifact: boolean;
  isEdit: boolean;
  category: ArtifactCategory;
}

/**
 * Classifies whether a user prompt requires an executable interactive artifact
 * or a follow-up edit to an active artifact (vs ordinary text/explanation).
 */
export function classifyArtifactRequest(
  query: string,
  hasActiveArtifact: boolean
): ArtifactClassification {
  const lower = (query || "").toLowerCase().trim();

  // Never hijack pure live-news / sports / profile research queries
  if (/\b(today'?s?\s*news|latest news|live score|cricket score|football score|instagram|youtube|mrbeast|arxiv)\b/i.test(lower)) {
    return { isArtifact: false, isEdit: false, category: "web-app" };
  }

  // Explicit explanation-only requests should stay text
  const isExplainOnly = /^(what is|define|explain|why does|how does|tell me about|difference between)\b/i.test(lower) &&
    !/\b(3d|interactive|simulation|simulator|game|calculator|visualizer|visualise|visualize|dashboard|chart|graph|website|app|build|create|generate|make)\b/i.test(lower);
  if (isExplainOnly) {
    return { isArtifact: false, isEdit: false, category: "web-app" };
  }

  // Follow-up edit detection when an artifact is already active in the chat
  if (hasActiveArtifact) {
    const isEditCue = /\b(rotate|faster|slower|orbital|background|color|theme|add|remove|change|modify|update|fix|mobile|responsive|zoom|button|panel|slider|toggle|tab|jee|question|questions|score|reset|restart|bigger|smaller|label|labels)\b/i.test(
      lower
    );
    if (isEditCue && lower.length < 180) {
      return { isArtifact: true, isEdit: true, category: "web-app" };
    }
  }

  // Explicit creation / interactive visualization verbs
  const creationVerb = /\b(create|build|generate|make|design|develop|render|visualize|visualise|simulate|draw|show)\b/i.test(lower);
  const interactiveNoun = /\b(3d|three\.?js|webgl|interactive|periodic table|calculator|game|playable|simulation|simulator|visualizer|vsepr|molecule|molecular|atom|atomic|orbital|platinum|element\s*\d+|dashboard|chart|graph|website|web app|html|svg|diagram|experiment|pendulum|projectile|circuit|optics|wave|solar system|electromagnetic|gravity|gravitational|doppler|harmonic|hybridization|crystal|unit cell|vector|calculus|trigonometric)\b/i.test(
    lower
  );

  if (!(creationVerb && interactiveNoun) && !/\b(playable game|3d model|interactive periodic table|scientific calculator|vsepr.*visualizer|physics simulator)\b/i.test(lower)) {
    return { isArtifact: false, isEdit: false, category: "web-app" };
  }

  let category: ArtifactCategory = "web-app";
  if (/\b(3d|three\.?js|webgl|atom|platinum|element\s*\d+|periodic table|vsepr|molecule|molecular|orbital|crystal|unit cell|solar system|vector)\b/i.test(lower)) {
    category = "threejs-3d";
  } else if (/\b(game|playable|snake|tetris|chess|tic tac toe|pong|flappy|puzzle|quiz game)\b/i.test(lower)) {
    category = "game";
  } else if (/\b(simulat|physics|pendulum|projectile|circuit|optics|wave|chemistry|experiment|electromagnetic|gravity|gravitational|doppler|harmonic)\b/i.test(lower)) {
    category = "scientific-sim";
  } else if (/\b(dashboard|chart|bar chart|pie chart|analytics)\b/i.test(lower)) {
    category = "chart-dashboard";
  } else if (/\b(graph|equation|parabola|sine|cosine|calculus|plot|function|math)\b/i.test(lower)) {
    category = "math-viz";
  } else if (/\b(svg|diagram|flowchart)\b/i.test(lower)) {
    category = "svg-diagram";
  }

  return { isArtifact: true, isEdit: false, category };
}

const RUNTIME_BRIDGE_SCRIPT = `<script>
(function() {
  function sendErr(type, msg) {
    try {
      window.parent.postMessage({ source: "jee-artifact-runtime", type: type, message: String(msg || "Unknown error") }, "*");
    } catch (e) {}
  }
  window.addEventListener("error", function(ev) {
    sendErr("runtime-error", ev.message + (ev.lineno ? " (line " + ev.lineno + ")" : ""));
  });
  window.addEventListener("unhandledrejection", function(ev) {
    sendErr("runtime-error", "Unhandled Promise Rejection: " + (ev.reason && ev.reason.message ? ev.reason.message : ev.reason));
  });
  var origError = console.error;
  console.error = function() {
    try {
      var args = Array.prototype.slice.call(arguments).map(function(a) { return typeof a === "object" ? JSON.stringify(a) : String(a); }).join(" ");
      sendErr("console-error", args);
    } catch (e) {}
    return origError.apply(console, arguments);
  };
})();
</script>`;

function getOrigin(): string {
  return typeof window !== "undefined" && window.location?.origin ? window.location.origin : "http://localhost:3000";
}

function rewriteToLocalLibs(html: string): string {
  const origin = getOrigin();
  return html
    .replace(/https?:\/\/[^"'\s>]*three(?:\.min)?\.js/gi, `${origin}/libs/three.min.js`)
    .replace(/https?:\/\/[^"'\s>]*OrbitControls\.js/gi, `${origin}/libs/OrbitControls.js`)
    .replace(/https?:\/\/[^"'\s>]*matter(?:\.min)?\.js/gi, `${origin}/libs/matter.min.js`)
    .replace(/https?:\/\/[^"'\s>]*plotly[^"'\s>]*\.js/gi, `${origin}/libs/plotly.min.js`)
    .replace(/https?:\/\/[^"'\s>]*p5(?:\.min)?\.js/gi, `${origin}/libs/p5.min.js`)
    .replace(/https?:\/\/[^"'\s>]*math(?:\.min)?\.js/gi, `${origin}/libs/math.min.js`)
    .replace(/https?:\/\/[^"'\s>]*chart(?:\.umd)?(?:\.min)?\.js/gi, `${origin}/libs/chart.umd.min.js`);
}

function getArtifactCspMeta(): string {
  const origin = getOrigin();
  return `<meta http-equiv="Content-Security-Policy" content="default-src 'self' ${origin} 'unsafe-inline' 'unsafe-eval' https://cdn.jsdelivr.net https://unpkg.com https://cdnjs.cloudflare.com data: blob:; img-src * data: blob:; font-src * data:;">`;
}

/**
 * Compiles index.html + optional styles.css + optional app.js into a single
 * sandbox-ready HTML document with CSP, local libs, and runtime error-reporting bridge.
 */
export function compileArtifactFiles(files: {
  "index.html": string;
  "styles.css"?: string;
  "app.js"?: string;
}): string {
  let html = rewriteToLocalLibs(files["index.html"] || "");
  const css = files["styles.css"] || "";
  const js = files["app.js"] || "";

  if (!/<html/i.test(html)) {
    html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head><body>${html}</body></html>`;
  }

  const cspMeta = getArtifactCspMeta();

  // Inject CSP + error bridge in <head>
  if (/<head[^>]*>/i.test(html)) {
    html = html.replace(/<head[^>]*>/i, (m) => `${m}\n${cspMeta}\n${RUNTIME_BRIDGE_SCRIPT}`);
  } else {
    html = html.replace(/<html[^>]*>/i, (m) => `${m}\n<head>${cspMeta}\n${RUNTIME_BRIDGE_SCRIPT}</head>`);
  }

  if (css.trim()) {
    const styleTag = `<style>\n${css}\n</style>`;
    if (/<\/head>/i.test(html)) {
      html = html.replace(/<\/head>/i, `${styleTag}\n</head>`);
    } else {
      html = `${styleTag}\n${html}`;
    }
  }

  if (js.trim()) {
    const scriptTag = `<script>\n${js}\n</script>`;
    if (/<\/body>/i.test(html)) {
      html = html.replace(/<\/body>/i, `${scriptTag}\n</body>`);
    } else {
      html = `${html}\n${scriptTag}`;
    }
  }

  return html;
}

/**
 * Validates generated artifact code before mounting (rejects placeholder stubs & empty output).
 */
export function validateArtifactFiles(files: {
  "index.html": string;
  "styles.css"?: string;
  "app.js"?: string;
}): { valid: boolean; error?: string } {
  const html = (files["index.html"] || "").trim();
  if (!html || html.length < 40) {
    return { valid: false, error: "Generated HTML is empty or too short." };
  }
  const combined = `${html}\n${files["app.js"] || ""}`;
  if (/replace this with actual|\/\/\s*TODO:\s*implement/i.test(combined)) {
    return { valid: false, error: "Generated artifact contains unimplemented placeholder comments." };
  }
  if (files["app.js"]?.trim()) {
    try {
      // Syntax check standalone app.js without executing it
      new Function(files["app.js"]);
    } catch (e: any) {
      return { valid: false, error: `JavaScript syntax error in app.js: ${e.message}` };
    }
  }
  return { valid: true };
}

function buildArtifactSystemPrompt(category: ArtifactCategory, isEdit: boolean): string {
  const origin = getOrigin();
  const localLibsInfo = `\nLOCAL HIGH-SPEED LIBRARIES (hosted locally, load instantaneously):
- Three.js r128: ${origin}/libs/three.min.js
- OrbitControls: ${origin}/libs/OrbitControls.js
- Matter.js (2D rigid body physics): ${origin}/libs/matter.min.js
- Plotly.js (scientific plotting): ${origin}/libs/plotly.min.js
- Chart.js (charts/dashboards): ${origin}/libs/chart.umd.min.js
- p5.js (creative/2D physics): ${origin}/libs/p5.min.js
- Math.js: ${origin}/libs/math.min.js`;

  const threeJsGuidance =
    category === "threejs-3d"
      ? `\nTHREE.JS / 3D LABORATORY REQUIREMENTS:
- Load Three.js & OrbitControls from the local URLs above.
- Include Scene, PerspectiveCamera, WebGLRenderer (with antialias: true and graceful fallback if WebGL unavailable), AmbientLight + DirectionalLight/PointLight, OrbitControls with enableDamping, smooth requestAnimationFrame loop, window resize listener, raycasting/click/hover interaction, and mobile touch support.
- For chemical elements (e.g. Platinum element 78: [Xe] 4f14 5d9 6s1, anomalous configuration, +2/+4 oxidation states, Cisplatin/Zeise's salt/catalytic properties, NCERT + JEE Main/Advanced facts), clearly distinguish simplified Bohr shell view from quantum-mechanical orbital view and provide working interactive tabs/toggles/sliders.`
      : "";

  return `You are an expert scientific simulation engineer and interactive web application builder.
${isEdit ? "You are MODIFYING an existing working artifact based on the user's follow-up instruction. Preserve all existing working features unless asked to change them." : "Generate a COMPLETE, self-contained, immediately executable interactive HTML/CSS/JavaScript application."}
${localLibsInfo}
${threeJsGuidance}

DESIGN & SIMULATION QUALITY REQUIREMENTS:
- Choose the optimal layout for the task (3D Laboratory, Interactive Physics Experiment with live measurements + real-time graph, Mathematical Visualizer, or Molecular Laboratory).
- Use refined Soft UI / modern scientific interface styling with high-contrast readable typography, responsive desktop/tablet/mobile layout, and smooth transitions.
- Separate physics/math calculations (Semi-implicit Euler / RK4 where appropriate) from requestAnimationFrame rendering.
- Every slider, toggle, play/pause, reset, and dropdown MUST genuinely control the simulation and live readouts.

CRITICAL OUTPUT RULES:
1. Return ONLY a valid JSON object matching this exact schema (no markdown outside JSON):
{
  "title": "Short descriptive title",
  "category": "${category}",
  "explanation": "Concise 2-3 sentence summary of what was built, key equations/scientific notes, and how to interact with it.",
  "files": {
    "index.html": "<!DOCTYPE html>...",
    "styles.css": "optional CSS",
    "app.js": "optional JS (prefer global script tags over ES module imports)"
  }
}
2. NEVER output placeholders, TODOs, or instructions like "replace this with actual code".`;
}

function parseArtifactJsonResponse(raw: string): {
  title: string;
  category: ArtifactCategory;
  explanation: string;
  files: { "index.html": string; "styles.css"?: string; "app.js"?: string };
} | null {
  if (!raw) return null;
  let cleaned = raw.trim();
  const jsonFence = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (jsonFence) cleaned = jsonFence[1].trim();
  const braceStart = cleaned.indexOf("{");
  const braceEnd = cleaned.lastIndexOf("}");
  if (braceStart >= 0 && braceEnd > braceStart) {
    cleaned = cleaned.slice(braceStart, braceEnd + 1);
  }
  try {
    const parsed = JSON.parse(cleaned);
    if (parsed?.files && typeof parsed.files["index.html"] === "string") {
      return {
        title: String(parsed.title || "Interactive Artifact"),
        category: parsed.category || "web-app",
        explanation: String(parsed.explanation || "Interactive artifact generated and running below."),
        files: {
          "index.html": parsed.files["index.html"],
          "styles.css": parsed.files["styles.css"] || "",
          "app.js": parsed.files["app.js"] || "",
        },
      };
    }
  } catch {
    // Fallback: if the model returned raw <!DOCTYPE html> directly
    const htmlMatch = raw.match(/(<!DOCTYPE html[\s\S]*<\/html>)/i);
    if (htmlMatch) {
      return {
        title: "Interactive Artifact",
        category: "web-app",
        explanation: "Interactive artifact generated and running below.",
        files: { "index.html": htmlMatch[1] },
      };
    }
  }
  return null;
}

/**
 * Generates a new interactive artifact or edits an existing one.
 */
export async function generateOrEditArtifact(params: {
  prompt: string;
  category: ArtifactCategory;
  existingArtifact?: ArtifactData;
  researchContext?: string;
  signal?: AbortSignal;
}): Promise<{ artifact: ArtifactData; explanation: string }> {
  const { prompt, category, existingArtifact, researchContext, signal } = params;
  const isEdit = Boolean(existingArtifact);
  const systemPrompt = buildArtifactSystemPrompt(existingArtifact?.category || category, isEdit);

  let userContent = prompt;
  if (researchContext && !isEdit) {
    userContent = `${prompt}\n\n[VERIFIED SCIENTIFIC RESEARCH DATA TO USE IN THE SIMULATION]:\n${researchContext.slice(0, 6000)}`;
  }
  if (existingArtifact) {
    const latest = existingArtifact.versions[existingArtifact.versions.length - 1];
    userContent = `EXISTING ARTIFACT TITLE: ${existingArtifact.title}\nEXISTING FILES:\n${JSON.stringify(latest.files).slice(0, 24000)}\n\nUSER EDIT REQUEST: ${prompt}`;
  }

  const models = getModelsForCategory("coding");
  let lastError = "Failed to generate valid executable artifact.";

  for (const model of models) {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    try {
      const { data } = await fetchOpenRouterChatWithFailover(
        {
          model,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userContent },
          ],
          temperature: 0.25,
        },
        { signal, timeoutMs: 45000 }
      );

      const rawText = data?.choices?.[0]?.message?.content || "";
      const parsed = parseArtifactJsonResponse(rawText);
      if (!parsed) {
        lastError = `Model ${model} did not return valid artifact JSON.`;
        continue;
      }

      const validation = validateArtifactFiles(parsed.files);
      if (!validation.valid) {
        lastError = validation.error || "Artifact validation failed.";
        continue;
      }

      const compiledHtml = compileArtifactFiles(parsed.files);
      const nextVersionNum = existingArtifact ? existingArtifact.currentVersion + 1 : 1;
      const newVersion: ArtifactVersion = {
        version: nextVersionNum,
        createdAt: new Date().toISOString(),
        title: parsed.title,
        files: parsed.files,
        compiledHtml,
      };

      const artifact: ArtifactData = existingArtifact
        ? {
            ...existingArtifact,
            title: parsed.title || existingArtifact.title,
            currentVersion: nextVersionNum,
            versions: [...existingArtifact.versions, newVersion],
          }
        : {
            id: `art_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
            title: parsed.title,
            category: parsed.category || category,
            currentVersion: 1,
            versions: [newVersion],
          };

      return { artifact, explanation: parsed.explanation };
    } catch (err: any) {
      if (err?.name === "AbortError" && signal?.aborted) throw err;
      lastError = err?.message || lastError;
    }
  }

  throw new Error(lastError);
}

/**
 * Repairs a broken artifact when the sandboxed iframe reports a runtime/syntax error.
 */
export async function repairArtifactWithAI(params: {
  artifact: ArtifactData;
  runtimeError: string;
  signal?: AbortSignal;
}): Promise<ArtifactData> {
  const { artifact, runtimeError, signal } = params;
  const { artifact: repaired } = await generateOrEditArtifact({
    prompt: `CRITICAL RUNTIME ERROR DETECTED IN SANDBOXED PREVIEW:\n${runtimeError}\n\nFix this error completely so the application runs with zero console/runtime errors while preserving all features.`,
    category: artifact.category,
    existingArtifact: artifact,
    signal,
  });
  return repaired;
}
