/* Smart Cutout AI — Main Application Controller (Zero Python, Zero Remote AI Server) */
import { installPrivacyGuard, ALLOWED_MODEL_HOSTS, getBlockedPrivacyEvents } from "./privacy.js";
import { detectHardware, resolveExecutionDelegate } from "./hardware-detection.js";
import { loadModelRegistry } from "./model-registry.js";
import { getModelStatusMap, ensureModelBlob, deleteModelFromCache } from "./model-manager.js";
import { state, setState, subscribe } from "./state.js";
import { initRouter, navigate } from "./router.js";
import { runImageSegmentation } from "./ai/model-router.js";
import { applyMatteWithSpillReduction, sampleBorderBgColor } from "./ai/image-matting.js";
import { refineMask } from "./ai/mask-refinement.js";
import { loadImageFile } from "./image/image-engine.js";
import { compositeCutout } from "./image/alpha-compositor.js";
import { renderMaskPreview } from "./image/image-editor.js";
import { copyCanvasToClipboard, exportCanvas } from "./image/image-export.js";
import { loadVideoMetadata } from "./video/video-decoder.js";
import { runVideoCutout } from "./video/video-engine.js";
import { applyRestoreBrush } from "./editor/brush.js";
import { applyEraserBrush } from "./editor/eraser.js";
import { magicWandRemove } from "./editor/selection.js";
import { MaskHistory } from "./editor/history.js";
import { BACKGROUND_PRESETS, loadLocalBackgroundImage } from "./editor/background-editor.js";
import { deleteProject, listProjects, saveProjectRecord } from "./storage/projects.js";
import { clearAllCachedModels } from "./storage/model-cache.js";

// Install strict runtime privacy guard immediately before anything else runs
installPrivacyGuard((entry) => {
  setState({ privacyBlocks: [...state.privacyBlocks, entry] });
});

// Active Image Editor Session State (in-memory only, never uploaded)
const imgSession = {
  loaded: null,
  rawMask: null,
  alphaMask: null,
  history: new MaskHistory(20),
  tool: "wand", // wand | erase | restore
  viewMode: "final", // final | mask | original
  subject: "human", // human | animal | object | logo
  quality: "balanced", // fast | balanced | high
  prompt: "",
  tolerance: 34,
  feather: 0,
  choke: 0,
  defringe: true,
  removeInnerHoles: false,
  brushSize: 26,
  brushHardness: 0.7,
  brushOpacity: 1,
  globalWand: false,
  background: BACKGROUND_PRESETS[0],
  customColor: "#FFFFFF",
  detections: [],
  modelUsed: "",
  note: "",
  diagnostics: null,
  busy: false,
  progress: { stage: "", pct: 0 },
};

// Active Video Session State
const vidSession = {
  meta: null,
  startTime: 0,
  endTime: 0,
  fps: 12,
  preserveAudio: true,
  smoothingAlpha: 0.62,
  bgType: "transparent", // transparent | solid
  bgColor: "#00B140",
  busy: false,
  progress: { stage: "", pct: 0 },
  resultUrl: null,
  resultMime: "video/webm",
  resultNotes: "",
  abortCtrl: null,
};

let recentProjects = [];
let installPromptEvent = null;

function createDemoLogoBlob() {
  const c = document.createElement("canvas");
  c.width = 640; c.height = 480;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, 640, 480);
  const g = ctx.createLinearGradient(190, 80, 450, 360);
  g.addColorStop(0, "#111827"); g.addColorStop(1, "#3B82F6");
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(320, 215, 118, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath(); ctx.arc(320, 215, 68, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#8B5CF6";
  ctx.beginPath(); ctx.arc(320, 215, 36, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#0F172A";
  ctx.font = "800 42px Inter, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("SMART CUTOUT", 320, 398);
  return new Promise((res) => c.toBlob(res, "image/png"));
}

async function bootstrap() {
  document.documentElement.setAttribute("data-theme", state.theme);

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./service-worker.js").catch(() => {});
  }
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    installPromptEvent = e;
    render();
  });
  window.addEventListener("online", () => setState({ online: true }));
  window.addEventListener("offline", () => setState({ online: false }));

  initRouter();
  subscribe(render);
  render();

  const hardware = await detectHardware();
  const registry = await loadModelRegistry().catch(() => ({ models: [] }));
  const modelStatus = await getModelStatusMap(registry).catch(() => ({}));
  recentProjects = await listProjects().catch(() => []);

  setState({
    hardware,
    registry,
    modelStatus,
    statusText: hardware.webgpuAvailable ? "WebGPU ready (local)" : "WASM CPU ready (local)",
  });
}

function renderShellTop() {
  const tabs = [
    ["dashboard", "Dashboard"],
    ["image", "Image Studio"],
    ["video", "Video Studio"],
    ["models", "Model Manager"],
    ["privacy", "Privacy & Hardware"],
  ];
  return `
    <div class="privacy-banner">
      <span class="privacy-dot"></span>
      PRIVATE LOCAL PROCESSING — Your media stays on this device. Zero Python • Zero Cloud Uploads.
    </div>
    <header class="topbar">
      <a class="brand" data-nav="dashboard">
        <img src="./assets/icons/icon.svg" alt="Smart Cutout AI" />
        <span>Smart Cutout AI</span>
      </a>
      <nav class="nav-tabs">
        ${tabs
          .map(
            ([id, label]) =>
              `<button class="nav-tab ${state.route === id ? "active" : ""}" data-nav="${id}">${label}</button>`
          )
          .join("")}
      </nav>
      <div class="topbar-right">
        ${
          installPromptEvent
            ? `<button class="btn btn-primary" id="btn-install-pwa">Install App</button>`
            : ""
        }
        <button class="btn" id="btn-toggle-theme">${state.theme === "dark" ? "Light" : "Dark"}</button>
      </div>
    </header>
  `;
}

function renderDashboard() {
  const hw = state.hardware;
  const cachedCount = Object.values(state.modelStatus).filter((m) => m.cached).length;
  const totalModels = Object.keys(state.modelStatus).length || 5;
  return `
    <div class="card hero-card">
      <div>
        <span class="badge badge-ok">100% Browser-Based • No Backend</span>
        <h1 style="margin-top:10px">Smart Cutout AI</h1>
        <p>
          Remove backgrounds from humans (hair & fine edges), animals, objects, logos, and videos
          directly on your device using WebGPU and WebAssembly. Your media never leaves this browser.
        </p>
      </div>
      <div class="hero-actions">
        <button class="btn btn-primary" data-nav="image">New Image Project</button>
        <button class="btn" data-nav="video">New Video Project</button>
        <button class="btn" data-nav="models">Model Manager</button>
      </div>
    </div>

    <div class="dashboard-grid">
      <div class="card">
        <div class="tool-label">Hardware Acceleration</div>
        <div class="metric-value">${hw ? (hw.webgpuAvailable ? "WebGPU Ready" : "WASM CPU") : "Checking..."}</div>
        <div class="muted" style="font-size:12px">${hw?.gpuAdapterName || "Detecting local adapter"}</div>
      </div>
      <div class="card">
        <div class="tool-label">Models Cached Offline</div>
        <div class="metric-value">${cachedCount} / ${totalModels}</div>
        <div class="muted" style="font-size:12px">Built-in Logo CV ready immediately • AI models cached on demand</div>
      </div>
      <div class="card">
        <div class="tool-label">Execution Mode</div>
        <div class="segmented" style="margin-top:10px">
          ${["auto", "gpu", "cpu"]
            .map(
              (m) =>
                `<button data-proc-mode="${m}" class="${state.processingMode === m ? "active" : ""}">${m.toUpperCase()}</button>`
            )
            .join("")}
        </div>
        <div class="subtle" style="font-size:11px;margin-top:8px">
          Active delegate: <strong>${resolveExecutionDelegate(state.processingMode, hw)}</strong>
        </div>
      </div>
    </div>

    <div class="card" style="margin-top:16px">
      <h3 class="section-title">Recent Local Projects (IndexedDB)</h3>
      ${
        recentProjects.length === 0
          ? `<div class="muted" style="font-size:12px">No local projects yet. Open Image Studio or Video Studio to start.</div>`
          : `<div class="project-list">
              ${recentProjects
                .slice(0, 8)
                .map(
                  (p) => `
                  <div class="project-item">
                    <div style="display:flex;justify-content:space-between;align-items:center">
                      <strong style="font-size:12px">${escapeHtml(p.name)}</strong>
                      <span class="badge badge-info">${p.type}</span>
                    </div>
                    <div class="subtle" style="font-size:11px">${p.width}×${p.height} • ${escapeHtml(p.modelUsed || "")}</div>
                    <button class="btn btn-danger" style="padding:4px 8px;font-size:11px;align-self:flex-start" data-del-proj="${p.id}">Remove</button>
                  </div>`
                )
                .join("")}
            </div>`
      }
    </div>
  `;
}

function renderImageStudio() {
  const hasImg = Boolean(imgSession.loaded);
  return `
    <div class="editor-layout">
      <!-- Left: Tools -->
      <aside class="editor-side card">
        <div class="tool-group">
          <div class="tool-label">Subject Category (Model Router)</div>
          <div class="segmented">
            ${["human", "animal", "object", "logo"]
              .map(
                (s) =>
                  `<button data-img-subject="${s}" class="${imgSession.subject === s ? "active" : ""}">${s}</button>`
              )
              .join("")}
          </div>
        </div>

        <div class="tool-group">
          <div class="tool-label">Selection / Prompt (optional)</div>
          <input class="input" id="img-prompt" value="${escapeHtml(imgSession.prompt)}" placeholder='e.g. "dog", "car", "person"' />
        </div>

        <div class="tool-group">
          <div class="tool-label">Refinement Tools</div>
          <button class="btn tool-btn ${imgSession.tool === "wand" ? "active" : ""}" data-img-tool="wand">Magic Wand / Click Remove</button>
          <button class="btn tool-btn ${imgSession.tool === "erase" ? "active" : ""}" data-img-tool="erase">Eraser Brush</button>
          <button class="btn tool-btn ${imgSession.tool === "restore" ? "active" : ""}" data-img-tool="restore">Restore Brush</button>
        </div>

        <div class="tool-group">
          <div class="tool-label">View Mode</div>
          <div class="segmented">
            ${["final", "mask", "original"]
              .map(
                (v) =>
                  `<button data-img-view="${v}" class="${imgSession.viewMode === v ? "active" : ""}">${v}</button>`
              )
              .join("")}
          </div>
        </div>

        <div class="tool-group">
          <div class="tool-label">History</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">
            <button class="btn" id="btn-img-undo" ${imgSession.history.canUndo() ? "" : "disabled"}>Undo</button>
            <button class="btn" id="btn-img-redo" ${imgSession.history.canRedo() ? "" : "disabled"}>Redo</button>
          </div>
          <button class="btn" id="btn-img-rerun" ${hasImg ? "" : "disabled"}>Re-Run Cutout</button>
        </div>

        ${
          imgSession.detections.length > 0
            ? `<div class="tool-group">
                <div class="tool-label">Detected Subjects</div>
                <div class="detection-chips">
                  ${imgSession.detections
                    .map((d) => `<span class="badge badge-info">${escapeHtml(d.label)} ${Math.round(d.score * 100)}%</span>`)
                    .join("")}
                </div>
              </div>`
            : ""
        }
      </aside>

      <!-- Center: Canvas Stage -->
      <section class="canvas-stage checker-bg" id="img-dropzone">
        ${
          hasImg
            ? `<div class="canvas-viewport">
                 <canvas id="img-editor-canvas"></canvas>
               </div>`
            : `<div class="dropzone">
                 <h3>Import an Image</h3>
                 <p>Drop a portrait, human, animal, object, car, or logo here. All AI segmentation runs 100% locally in your browser.</p>
                 <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center">
                   <label class="btn btn-primary">
                     Choose Image
                     <input type="file" id="img-file-input" accept="image/*" hidden />
                   </label>
                   <button class="btn" id="btn-img-demo">Try Demo Logo</button>
                 </div>
               </div>`
        }
        ${
          imgSession.busy
            ? `<div class="overlay-busy">
                 <div class="overlay-box">
                   <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:600">
                     <span>${escapeHtml(imgSession.progress.stage || "Processing...")}</span>
                     <span class="mono">${imgSession.progress.pct}%</span>
                   </div>
                   <div class="progress-track"><div class="progress-fill" style="width:${Math.max(6, imgSession.progress.pct)}%"></div></div>
                 </div>
               </div>`
            : ""
        }
      </section>

      <!-- Right: Properties & Export -->
      <aside class="editor-side card">
        ${
          hasImg
            ? `<label class="btn" style="width:100%">
                 Replace Image
                 <input type="file" id="img-file-input" accept="image/*" hidden />
               </label>`
            : ""
        }

        <div class="control-row">
          <div class="control-row-head"><span>Quality</span><span>${imgSession.quality}</span></div>
          <div class="segmented">
            ${["fast", "balanced", "high"]
              .map(
                (q) =>
                  `<button data-img-quality="${q}" class="${imgSession.quality === q ? "active" : ""}">${q}</button>`
              )
              .join("")}
          </div>
        </div>

        <div class="control-row">
          <div class="control-row-head"><span>Brush Size</span><span class="mono">${imgSession.brushSize}px</span></div>
          <input type="range" id="ctrl-brush-size" min="4" max="80" value="${imgSession.brushSize}" />
        </div>

        <div class="control-row">
          <div class="control-row-head"><span>Brush Hardness</span><span class="mono">${Math.round(imgSession.brushHardness * 100)}%</span></div>
          <input type="range" id="ctrl-brush-hard" min="10" max="100" value="${Math.round(imgSession.brushHardness * 100)}" />
        </div>

        <div class="control-row">
          <div class="control-row-head"><span>Edge Feather</span><span class="mono">${imgSession.feather}px</span></div>
          <input type="range" id="ctrl-feather" min="0" max="6" value="${imgSession.feather}" />
        </div>

        <div class="control-row">
          <div class="control-row-head"><span>Mask Expand / Contract</span><span class="mono">${imgSession.choke}px</span></div>
          <input type="range" id="ctrl-choke" min="-3" max="3" value="${imgSession.choke}" />
        </div>

        <div class="control-row">
          <div class="control-row-head"><span>Color / Logo Tolerance</span><span class="mono">${imgSession.tolerance}%</span></div>
          <input type="range" id="ctrl-tol" min="5" max="90" value="${imgSession.tolerance}" />
        </div>

        <label style="display:flex;align-items:center;justify-content:space-between;font-size:12px;cursor:pointer">
          <span>Color Spill Reduction</span>
          <input type="checkbox" id="ctrl-defringe" ${imgSession.defringe ? "checked" : ""} />
        </label>
        <label style="display:flex;align-items:center;justify-content:space-between;font-size:12px;cursor:pointer">
          <span>Remove Inner Holes (Logos)</span>
          <input type="checkbox" id="ctrl-holes" ${imgSession.removeInnerHoles ? "checked" : ""} />
        </label>

        <div class="tool-group">
          <div class="tool-label">Background Replacement</div>
          <div class="swatch-grid">
            ${BACKGROUND_PRESETS.map((p) => {
              const bgStyle =
                p.type === "solid"
                  ? `background:${p.color}`
                  : p.type === "gradient"
                  ? `background:linear-gradient(135deg,${p.from},${p.to})`
                  : p.type === "blur"
                  ? `background:linear-gradient(135deg,#64748B,#94A3B8)`
                  : `background:repeating-conic-gradient(#cbd5e1 0% 25%,#fff 0% 50%) 50%/10px 10px`;
              return `<button class="swatch ${imgSession.background.id === p.id ? "active" : ""}" data-bg-preset="${p.id}" title="${p.label}" style="${bgStyle}"></button>`;
            }).join("")}
          </div>
          <label class="btn" style="margin-top:4px">
            Upload Background Image
            <input type="file" id="bg-img-input" accept="image/*" hidden />
          </label>
        </div>

        <div class="tool-group">
          <div class="tool-label">Export (Local Only)</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">
            <button class="btn btn-primary" id="btn-exp-png" ${hasImg ? "" : "disabled"}>PNG</button>
            <button class="btn" id="btn-exp-webp" ${hasImg ? "" : "disabled"}>WebP</button>
          </div>
          <button class="btn" id="btn-exp-copy" ${hasImg ? "" : "disabled"}>Copy PNG</button>
        </div>

        ${
          imgSession.diagnostics
            ? `<div class="project-item" style="font-size:11px;gap:4px">
                 <div class="tool-label" style="margin:0">Inference Diagnostics</div>
                 <div>Model: <strong>${escapeHtml(imgSession.diagnostics.model || imgSession.modelUsed)}</strong></div>
                 <div>Provider: <strong class="mono">${escapeHtml(imgSession.diagnostics.provider || "cpu")}</strong></div>
                 <div>Proc Res: <strong class="mono">${escapeHtml(imgSession.diagnostics.processingResolution || "—")}</strong></div>
                 ${imgSession.diagnostics.inferenceMs != null ? `<div>Inference: <strong class="mono">${imgSession.diagnostics.inferenceMs} ms</strong></div>` : ""}
                 ${imgSession.diagnostics.loadMs != null ? `<div>Load Time: <strong class="mono">${imgSession.diagnostics.loadMs} ms</strong></div>` : ""}
               </div>`
            : ""
        }
        ${
          imgSession.note
            ? `<div class="subtle" style="font-size:11px;line-height:1.4"><strong>${escapeHtml(imgSession.modelUsed)}</strong>: ${escapeHtml(imgSession.note)}</div>`
            : ""
        }
      </aside>
    </div>
  `;
}

function renderVideoStudio() {
  const m = vidSession.meta;
  return `
    <div class="card">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;margin-bottom:14px">
        <div>
          <h2 class="section-title" style="margin:0">Local Video Background Removal Studio</h2>
          <div class="muted" style="font-size:12px">
            Frame-by-frame local segmentation with temporal EMA smoothing &amp; WebM export.
          </div>
        </div>
        <label class="btn btn-primary">
          Import Video (MP4 / WebM)
          <input type="file" id="vid-file-input" accept="video/*" hidden />
        </label>
      </div>

      ${
        !m
          ? `<div class="dropzone" style="margin:0 auto">
               <h3>No Video Loaded</h3>
               <p>Select an MP4 or WebM clip. Remember: standard MP4 does not support alpha transparency in browsers — use <strong>WebM</strong> for transparency or pick a solid background color.</p>
             </div>`
          : `<div class="video-preview-grid">
               <div class="video-box">
                 <div class="tool-label">Original (${m.width}×${m.height} • ${m.duration.toFixed(1)}s • ~${m.estimatedMemoryMB}MB working)</div>
                 <video id="vid-src-preview" src="${m.url}" controls></video>
               </div>
               <div class="video-box">
                 <div class="tool-label">Processed Output</div>
                 <canvas id="vid-out-canvas" width="${m.width}" height="${m.height}"></canvas>
                 ${
                   vidSession.resultUrl
                     ? `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                          <span class="subtle" style="font-size:11px">${escapeHtml(vidSession.resultNotes)}</span>
                          <a class="btn btn-primary" href="${vidSession.resultUrl}" download="${escapeHtml(m.name)}-cutout.webm">Download WebM</a>
                        </div>`
                     : ""
                 }
               </div>
             </div>

             <div class="timeline-bar">
               <div class="timeline-range">
                 <div class="control-row">
                   <div class="control-row-head"><span>Start Time</span><span class="mono">${vidSession.startTime.toFixed(1)}s</span></div>
                   <input type="range" id="vid-start" min="0" max="${Math.max(0.5, m.duration - 0.5)}" step="0.1" value="${vidSession.startTime}" />
                 </div>
                 <div class="control-row">
                   <div class="control-row-head"><span>End Time</span><span class="mono">${vidSession.endTime.toFixed(1)}s</span></div>
                   <input type="range" id="vid-end" min="0.5" max="${m.duration}" step="0.1" value="${vidSession.endTime}" />
                 </div>
               </div>

               <div style="display:flex;flex-wrap:wrap;gap:14px;align-items:center;justify-content:space-between">
                 <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;font-size:12px">
                   <label>FPS:
                     <select class="select" id="vid-fps" style="width:auto;display:inline-block">
                       ${[8, 12, 15, 24].map((f) => `<option value="${f}" ${vidSession.fps === f ? "selected" : ""}>${f}</option>`).join("")}
                     </select>
                   </label>
                   <label>Background:
                     <select class="select" id="vid-bg" style="width:auto;display:inline-block">
                       <option value="transparent" ${vidSession.bgType === "transparent" ? "selected" : ""}>Transparent (WebM)</option>
                       <option value="solid" ${vidSession.bgType === "solid" ? "selected" : ""}>Green Screen / Solid</option>
                     </select>
                   </label>
                   <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer">
                     <input type="checkbox" id="vid-audio" ${vidSession.preserveAudio ? "checked" : ""} /> Preserve audio
                   </label>
                 </div>
                 <div style="display:flex;gap:8px">
                   ${
                     vidSession.busy
                       ? `<button class="btn btn-danger" id="btn-vid-cancel">Cancel</button>`
                       : `<button class="btn btn-primary" id="btn-vid-run">Process &amp; Export Video</button>`
                   }
                 </div>
               </div>

               ${
                 vidSession.busy || vidSession.progress.pct > 0
                   ? `<div style="display:flex;flex-direction:column;gap:6px">
                        <div style="display:flex;justify-content:space-between;font-size:11px">
                          <span>${escapeHtml(vidSession.progress.stage)}</span>
                          <span class="mono">${vidSession.progress.pct}%</span>
                        </div>
                        <div class="progress-track"><div class="progress-fill" style="width:${vidSession.progress.pct}%"></div></div>
                      </div>`
                   : ""
               }
             </div>`
      }
    </div>
  `;
}

function renderModelsView() {
  const models = state.registry?.models || [];
  return `
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:14px">
        <div>
          <h2 class="section-title" style="margin:0">Local AI Model Manager</h2>
          <div class="muted" style="font-size:12px">Models download once from verified hosts and cache locally in IndexedDB for offline use.</div>
        </div>
        <button class="btn btn-danger" id="btn-clear-models">Clear All Cached Models</button>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:12px">
        ${models
          .map((m) => {
            const st = state.modelStatus[m.id] || { cached: false, builtin: false, sizeMB: m.downloadSizeMB };
            return `
              <div class="project-item">
                <div style="display:flex;justify-content:space-between;gap:8px">
                  <strong style="font-size:13px">${escapeHtml(m.name)}</strong>
                  <span class="badge ${st.cached ? "badge-ok" : "badge-warn"}">${st.builtin ? "Built-in" : st.cached ? "Cached" : "Not Cached"}</span>
                </div>
                <div class="subtle" style="font-size:11px">${escapeHtml(m.provider)} • License: ${escapeHtml(m.license)}</div>
                <div class="muted" style="font-size:11px">Size: ${st.sizeMB} MB • WebGPU: ${m.webgpuCompatible ? "Yes" : "No"} • WASM: ${m.wasmCompatible ? "Yes" : "No"}</div>
                <div class="subtle" style="font-size:11px;line-height:1.4">${escapeHtml(m.limitations)}</div>
                ${
                  !st.builtin
                    ? `<div style="display:flex;gap:8px;margin-top:6px">
                         <button class="btn btn-primary" data-dl-model="${m.id}">${st.cached ? "Re-verify" : "Download"}</button>
                         ${st.cached ? `<button class="btn btn-danger" data-rm-model="${m.id}">Delete</button>` : ""}
                       </div>`
                    : ""
                }
              </div>`;
          })
          .join("")}
      </div>
    </div>
  `;
}

function renderPrivacyView() {
  const hw = state.hardware || {};
  const blocks = getBlockedPrivacyEvents();
  return `
    <div class="dashboard-grid" style="grid-template-columns:repeat(auto-fit,minmax(320px,1fr))">
      <div class="card">
        <h3 class="section-title">Strict Local Privacy Policy</h3>
        <p class="muted" style="font-size:12px;line-height:1.55">
          Smart Cutout AI enforces a strict Content Security Policy and runtime interceptor over
          <span class="mono">fetch</span>, <span class="mono">XMLHttpRequest</span>, and
          <span class="mono">sendBeacon</span>. User media, frames, masks, and audio are never transmitted.
        </p>
        <div class="tool-label" style="margin-top:12px">Allowlisted Static Model Hosts (GET Only)</div>
        <ul style="font-size:12px;padding-left:18px;margin:6px 0">
          ${ALLOWED_MODEL_HOSTS.map((h) => `<li class="mono">${h}</li>`).join("")}
        </ul>
        <div class="badge ${blocks.length === 0 ? "badge-ok" : "badge-err"}" style="margin-top:8px">
          Blocked outbound violations: ${blocks.length}
        </div>
      </div>

      <div class="card">
        <h3 class="section-title">Hardware &amp; Browser Capabilities</h3>
        <div style="font-size:12px;display:flex;flex-direction:column;gap:6px">
          <div>WebGPU: <strong>${hw.webgpuAvailable ? "Available" : "Unavailable (WASM CPU fallback)"}</strong></div>
          <div>GPU Info: <strong>${escapeHtml(hw.gpuAdapterName || "Not exposed")}</strong></div>
          <div>WebAssembly: <strong>${hw.wasmSupported ? "Supported" : "Missing"}</strong></div>
          <div>OffscreenCanvas: <strong>${hw.offscreenCanvas ? "Supported" : "Unavailable"}</strong></div>
          <div>WebCodecs Video: <strong>${hw.webCodecsVideo ? "Supported" : "Unavailable"}</strong></div>
          <div>MediaRecorder WebM VP9: <strong>${hw.mediaRecorderWebmAlpha ? "Supported" : "Fallback"}</strong></div>
          <div>CPU Cores: <strong>${hw.cpuCores ?? "Not exposed"}</strong></div>
          <div>Device Memory (approx): <strong>${hw.deviceMemoryGB ? `${hw.deviceMemoryGB} GB` : "Not exposed"}</strong></div>
          <div>Browser Storage Quota: <strong>${hw.storageQuotaMB ? `${hw.storageUsageMB || 0} / ${hw.storageQuotaMB} MB` : "Not exposed"}</strong></div>
        </div>
      </div>
    </div>
  `;
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function render() {
  const root = document.getElementById("app");
  if (!root) return;

  let body = "";
  if (state.route === "dashboard") body = renderDashboard();
  else if (state.route === "image") body = renderImageStudio();
  else if (state.route === "video") body = renderVideoStudio();
  else if (state.route === "models") body = renderModelsView();
  else if (state.route === "privacy") body = renderPrivacyView();

  root.innerHTML = `
    ${renderShellTop()}
    <main class="view-container">${body}</main>
    <footer class="status-bar">
      <span>Status: <strong>${escapeHtml(state.statusText)}</strong></span>
      <span>${state.online ? "Online (models downloadable)" : "Offline Mode (cached assets only)"}</span>
    </footer>
  `;

  bindEvents();
  if (state.route === "image" && imgSession.loaded && imgSession.alphaMask) {
    drawImageCanvas();
  }
}

function drawImageCanvas() {
  const canvas = document.getElementById("img-editor-canvas");
  if (!canvas || !imgSession.loaded || !imgSession.alphaMask) return;
  const { width, height, imageData, canvas: origCanvas } = imgSession.loaded;

  if (imgSession.viewMode === "original") {
    canvas.width = width; canvas.height = height;
    canvas.getContext("2d").drawImage(origCanvas, 0, 0);
    return;
  }
  if (imgSession.viewMode === "mask") {
    renderMaskPreview(imgSession.alphaMask, width, height, canvas);
    return;
  }

  const bgColor = sampleBorderBgColor(imageData);
  const matted = applyMatteWithSpillReduction(imageData, imgSession.alphaMask, {
    defringe: imgSession.defringe,
    bgColor,
  });
  const cut = document.createElement("canvas");
  cut.width = width; cut.height = height;
  cut.getContext("2d").putImageData(matted, 0, 0);

  canvas.width = width; canvas.height = height;
  compositeCutout(canvas.getContext("2d"), cut, width, height, imgSession.background, origCanvas);
}

async function processLoadedImage(loaded) {
  imgSession.loaded = loaded;
  imgSession.busy = true;
  imgSession.progress = { stage: "Routing to best local model...", pct: 8 };
  setState({ statusText: "Processing" });
  render();

  try {
    const res = await runImageSegmentation({
      canvasEl: loaded.canvas,
      imageData: loaded.imageData,
      subject: imgSession.subject,
      prompt: imgSession.prompt,
      quality: imgSession.quality,
      tolerance: imgSession.tolerance,
      removeInnerHoles: imgSession.removeInnerHoles,
      feather: imgSession.feather,
      choke: imgSession.choke,
      preferredMode: state.processingMode,
      hardware: state.hardware,
      registry: state.registry,
      onProgress: (p) => {
        imgSession.progress = p;
        render();
      },
    });
    imgSession.rawMask = res.rawMask;
    imgSession.alphaMask = res.alphaMask;
    imgSession.detections = res.detections;
    imgSession.modelUsed = res.modelUsed;
    imgSession.note = res.note;
    imgSession.diagnostics = res.diagnostics || null;
    imgSession.history.reset(res.alphaMask);

    await saveProjectRecord({
      name: loaded.name,
      type: "image",
      width: loaded.width,
      height: loaded.height,
      modelUsed: res.modelUsed,
    }).catch(() => {});
    recentProjects = await listProjects().catch(() => recentProjects);
    setState({ statusText: "Completed" });
  } catch (err) {
    imgSession.note = err?.message || "Segmentation failed. Try Logo mode or connect once to cache the AI model.";
    imgSession.modelUsed = "Fallback Notice";
    const full = new Uint8ClampedArray(loaded.width * loaded.height);
    full.fill(255);
    imgSession.rawMask = full;
    imgSession.alphaMask = new Uint8ClampedArray(full);
    imgSession.history.reset(full);
    setState({ statusText: "Failed" });
  } finally {
    imgSession.busy = false;
    const modelStatus = await getModelStatusMap(state.registry || { models: [] }).catch(() => state.modelStatus);
    setState({ modelStatus });
    render();
  }
}

function bindEvents() {
  document.querySelectorAll("[data-nav]").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.preventDefault();
      navigate(el.getAttribute("data-nav"));
    });
  });

  document.getElementById("btn-toggle-theme")?.addEventListener("click", () => {
    setState({ theme: state.theme === "dark" ? "light" : "dark" });
  });

  document.getElementById("btn-install-pwa")?.addEventListener("click", async () => {
    if (!installPromptEvent) return;
    await installPromptEvent.prompt();
    installPromptEvent = null;
    render();
  });

  document.querySelectorAll("[data-proc-mode]").forEach((el) => {
    el.addEventListener("click", () => setState({ processingMode: el.getAttribute("data-proc-mode") }));
  });

  document.querySelectorAll("[data-del-proj]").forEach((el) => {
    el.addEventListener("click", async () => {
      await deleteProject(el.getAttribute("data-del-proj"));
      recentProjects = await listProjects().catch(() => []);
      render();
    });
  });

  // Image Studio bindings
  document.getElementById("img-file-input")?.addEventListener("change", async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const maxDim = imgSession.quality === "fast" ? 960 : imgSession.quality === "balanced" ? 1600 : 2400;
    const loaded = await loadImageFile(f, maxDim);
    processLoadedImage(loaded);
  });

  document.getElementById("btn-img-demo")?.addEventListener("click", async () => {
    imgSession.subject = "logo";
    imgSession.removeInnerHoles = true;
    const blob = await createDemoLogoBlob();
    const loaded = await loadImageFile(new File([blob], "demo-logo.png", { type: "image/png" }), 1200);
    processLoadedImage(loaded);
  });

  const dropzone = document.getElementById("img-dropzone");
  if (dropzone) {
    dropzone.addEventListener("dragover", (e) => e.preventDefault());
    dropzone.addEventListener("drop", async (e) => {
      e.preventDefault();
      const f = e.dataTransfer?.files?.[0];
      if (!f || !f.type.startsWith("image/")) return;
      const loaded = await loadImageFile(f, 1600);
      processLoadedImage(loaded);
    });
  }

  document.querySelectorAll("[data-img-subject]").forEach((el) => {
    el.addEventListener("click", () => {
      imgSession.subject = el.getAttribute("data-img-subject");
      render();
    });
  });
  document.querySelectorAll("[data-img-tool]").forEach((el) => {
    el.addEventListener("click", () => {
      imgSession.tool = el.getAttribute("data-img-tool");
      render();
    });
  });
  document.querySelectorAll("[data-img-view]").forEach((el) => {
    el.addEventListener("click", () => {
      imgSession.viewMode = el.getAttribute("data-img-view");
      render();
    });
  });
  document.querySelectorAll("[data-img-quality]").forEach((el) => {
    el.addEventListener("click", () => {
      imgSession.quality = el.getAttribute("data-img-quality");
      render();
    });
  });

  document.getElementById("img-prompt")?.addEventListener("input", (e) => {
    imgSession.prompt = e.target.value;
  });
  document.getElementById("btn-img-rerun")?.addEventListener("click", () => {
    if (imgSession.loaded) processLoadedImage(imgSession.loaded);
  });
  document.getElementById("btn-img-undo")?.addEventListener("click", () => {
    const m = imgSession.history.undo();
    if (m) { imgSession.alphaMask = m; render(); }
  });
  document.getElementById("btn-img-redo")?.addEventListener("click", () => {
    const m = imgSession.history.redo();
    if (m) { imgSession.alphaMask = m; render(); }
  });

  const bindRange = (id, fn) => {
    document.getElementById(id)?.addEventListener("input", (e) => fn(Number(e.target.value)));
  };
  bindRange("ctrl-brush-size", (v) => { imgSession.brushSize = v; });
  bindRange("ctrl-brush-hard", (v) => { imgSession.brushHardness = v / 100; });
  bindRange("ctrl-feather", (v) => {
    imgSession.feather = v;
    if (imgSession.rawMask && imgSession.loaded) {
      imgSession.alphaMask = refineMask(imgSession.rawMask, imgSession.loaded.width, imgSession.loaded.height, { feather: v, choke: imgSession.choke });
      drawImageCanvas();
    }
  });
  bindRange("ctrl-choke", (v) => {
    imgSession.choke = v;
    if (imgSession.rawMask && imgSession.loaded) {
      imgSession.alphaMask = refineMask(imgSession.rawMask, imgSession.loaded.width, imgSession.loaded.height, { feather: imgSession.feather, choke: v });
      drawImageCanvas();
    }
  });
  bindRange("ctrl-tol", (v) => { imgSession.tolerance = v; });

  document.getElementById("ctrl-defringe")?.addEventListener("change", (e) => {
    imgSession.defringe = e.target.checked; drawImageCanvas();
  });
  document.getElementById("ctrl-holes")?.addEventListener("change", (e) => {
    imgSession.removeInnerHoles = e.target.checked;
  });

  document.querySelectorAll("[data-bg-preset]").forEach((el) => {
    el.addEventListener("click", () => {
      const id = el.getAttribute("data-bg-preset");
      const preset = BACKGROUND_PRESETS.find((p) => p.id === id);
      if (preset) { imgSession.background = preset; render(); }
    });
  });

  document.getElementById("bg-img-input")?.addEventListener("change", async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    imgSession.background = await loadLocalBackgroundImage(f);
    render();
  });

  document.getElementById("btn-exp-png")?.addEventListener("click", () => {
    const c = document.getElementById("img-editor-canvas");
    if (c) exportCanvas(c, imgSession.loaded?.name || "cutout", "png");
  });
  document.getElementById("btn-exp-webp")?.addEventListener("click", () => {
    const c = document.getElementById("img-editor-canvas");
    if (c) exportCanvas(c, imgSession.loaded?.name || "cutout", "webp");
  });
  document.getElementById("btn-exp-copy")?.addEventListener("click", async () => {
    const c = document.getElementById("img-editor-canvas");
    if (c) await copyCanvasToClipboard(c).catch(() => {});
  });

  // Canvas Painting (Eraser / Restore / Magic Wand)
  const canvas = document.getElementById("img-editor-canvas");
  if (canvas && imgSession.loaded && imgSession.alphaMask) {
    let painting = false;
    const coords = (e) => {
      const r = canvas.getBoundingClientRect();
      return {
        x: ((e.clientX - r.left) / r.width) * imgSession.loaded.width,
        y: ((e.clientY - r.top) / r.height) * imgSession.loaded.height,
      };
    };
    const stroke = (e) => {
      const pt = coords(e);
      if (imgSession.tool === "erase") {
        imgSession.alphaMask = applyEraserBrush(imgSession.alphaMask, imgSession.loaded.width, imgSession.loaded.height, pt.x, pt.y, {
          size: imgSession.brushSize,
          hardness: imgSession.brushHardness,
          opacity: imgSession.brushOpacity,
        });
      } else if (imgSession.tool === "restore") {
        imgSession.alphaMask = applyRestoreBrush(imgSession.alphaMask, imgSession.loaded.width, imgSession.loaded.height, pt.x, pt.y, {
          size: imgSession.brushSize,
          hardness: imgSession.brushHardness,
          opacity: imgSession.brushOpacity,
        });
      }
      drawImageCanvas();
    };

    canvas.addEventListener("pointerdown", (e) => {
      if (imgSession.tool === "wand") {
        const pt = coords(e);
        imgSession.alphaMask = magicWandRemove(imgSession.loaded.imageData, imgSession.alphaMask, pt.x, pt.y, {
          tolerance: imgSession.tolerance,
          global: imgSession.globalWand,
        });
        imgSession.history.push(imgSession.alphaMask);
        drawImageCanvas();
        return;
      }
      painting = true;
      stroke(e);
    });
    canvas.addEventListener("pointermove", (e) => {
      if (painting) stroke(e);
    });
    const endPaint = () => {
      if (painting) {
        painting = false;
        imgSession.history.push(imgSession.alphaMask);
      }
    };
    canvas.addEventListener("pointerup", endPaint);
    canvas.addEventListener("pointerleave", endPaint);
  }

  // Video Studio bindings
  document.getElementById("vid-file-input")?.addEventListener("change", async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (vidSession.meta?.url) URL.revokeObjectURL(vidSession.meta.url);
    const meta = await loadVideoMetadata(f);
    vidSession.meta = meta;
    vidSession.startTime = 0;
    vidSession.endTime = meta.duration;
    vidSession.resultUrl = null;
    vidSession.progress = { stage: "", pct: 0 };
    render();
  });

  bindRange("vid-start", (v) => { vidSession.startTime = Math.min(v, vidSession.endTime - 0.5); });
  bindRange("vid-end", (v) => { vidSession.endTime = Math.max(v, vidSession.startTime + 0.5); });
  document.getElementById("vid-fps")?.addEventListener("change", (e) => { vidSession.fps = Number(e.target.value); });
  document.getElementById("vid-bg")?.addEventListener("change", (e) => { vidSession.bgType = e.target.value; });
  document.getElementById("vid-audio")?.addEventListener("change", (e) => { vidSession.preserveAudio = e.target.checked; });

  document.getElementById("btn-vid-cancel")?.addEventListener("click", () => {
    vidSession.abortCtrl?.abort();
  });

  document.getElementById("btn-vid-run")?.addEventListener("click", async () => {
    const outCanvas = document.getElementById("vid-out-canvas");
    if (!vidSession.meta || !outCanvas) return;
    vidSession.busy = true;
    vidSession.abortCtrl = new AbortController();
    vidSession.progress = { stage: "Starting video engine...", pct: 4 };
    setState({ statusText: "Processing" });
    render();

    const res = await runVideoCutout({
      videoMeta: vidSession.meta,
      outCanvas,
      startTime: vidSession.startTime,
      endTime: vidSession.endTime,
      fps: vidSession.fps,
      quality: imgSession.quality,
      background: vidSession.bgType === "transparent" ? { type: "transparent" } : { type: "solid", color: vidSession.bgColor },
      preserveAudio: vidSession.preserveAudio,
      smoothingAlpha: vidSession.smoothingAlpha,
      preferredDelegate: resolveExecutionDelegate(state.processingMode, state.hardware),
      registry: state.registry,
      signal: vidSession.abortCtrl.signal,
      onProgress: (p) => {
        vidSession.progress = p;
        const bar = document.querySelector(".progress-fill");
        if (bar) bar.style.width = `${p.pct}%`;
      },
    });

    if (vidSession.resultUrl) URL.revokeObjectURL(vidSession.resultUrl);
    vidSession.resultUrl = URL.createObjectURL(res.blob);
    vidSession.resultNotes = `${res.framesDone} frames • ${res.modelUsed} (${res.providerUsed}) • ${res.avgMs}ms/f • flicker ${res.avgFlicker} • ${res.audioPreserved ? "Audio kept" : "Video only"}`;
    vidSession.busy = false;
    setState({ statusText: "Completed" });
    render();
  });

  // Model Manager bindings
  document.querySelectorAll("[data-dl-model]").forEach((el) => {
    el.addEventListener("click", async () => {
      const id = el.getAttribute("data-dl-model");
      const m = state.registry?.models?.find((x) => x.id === id);
      if (!m) return;
      setState({ statusText: `Downloading ${m.name}` });
      await ensureModelBlob(m, (p) => setState({ statusText: `${p.stage} (${p.pct}%)` })).catch((err) => {
        setState({ statusText: err.message });
      });
      const modelStatus = await getModelStatusMap(state.registry);
      setState({ modelStatus, statusText: "Model cached" });
    });
  });

  document.querySelectorAll("[data-rm-model]").forEach((el) => {
    el.addEventListener("click", async () => {
      await deleteModelFromCache(el.getAttribute("data-rm-model"));
      const modelStatus = await getModelStatusMap(state.registry);
      setState({ modelStatus });
    });
  });

  document.getElementById("btn-clear-models")?.addEventListener("click", async () => {
    await clearAllCachedModels();
    const modelStatus = await getModelStatusMap(state.registry);
    setState({ modelStatus, statusText: "Cached models cleared" });
  });
}

bootstrap();
