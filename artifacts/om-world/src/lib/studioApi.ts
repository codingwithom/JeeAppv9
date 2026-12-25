// Modular REST + WebSocket client for the OM World Python/FastAPI Multi-Model Backend.
// Falls back cleanly to in-browser Neural AI (ISNet) when the backend isn't started yet.

export type QualitySetting = "fast" | "balanced" | "high";
export type SubjectMode = "auto" | "human" | "object" | "logo";
export type StudioMediaMode = "image" | "video";

export interface BackendStatus {
  online: boolean;
  url: string;
  device: "cuda" | "cpu" | "browser";
  cuda_available: boolean;
  torch_installed: boolean;
  ffmpeg_installed: boolean;
  opencv_installed: boolean;
  models: {
    birefnet: boolean;
    modnet: boolean;
    sam2: boolean;
    grounding_dino: boolean;
    rvm: boolean;
  };
}

export interface VideoJobUpdate {
  job_id: string;
  status: "queued" | "running" | "done" | "error";
  stage: string;
  progress: number;
  download_url?: string;
  error?: string | null;
  meta?: {
    engine: string;
    model: string;
    frames?: number;
    format?: string;
  } | null;
}

const DEFAULT_BACKEND_URL = "http://localhost:8000";
const BACKEND_URL_KEY = "om_world_bg_backend_url";

export function getBackendUrl(): string {
  try {
    return (localStorage.getItem(BACKEND_URL_KEY) || DEFAULT_BACKEND_URL).replace(/\/+$/, "");
  } catch {
    return DEFAULT_BACKEND_URL;
  }
}

export function setBackendUrl(url: string): void {
  try {
    localStorage.setItem(BACKEND_URL_KEY, url.replace(/\/+$/, ""));
  } catch {
    // Ignore
  }
}

export async function checkBackendStatus(baseUrl = getBackendUrl()): Promise<BackendStatus> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 1600);
    const res = await fetch(`${baseUrl}/api/status`, { signal: controller.signal });
    window.clearTimeout(timer);
    if (!res.ok) throw new Error("Backend not ready");
    const json = await res.json();
    return {
      online: true,
      url: baseUrl,
      device: json.cuda_available ? "cuda" : "cpu",
      cuda_available: Boolean(json.cuda_available),
      torch_installed: Boolean(json.torch_installed),
      ffmpeg_installed: Boolean(json.ffmpeg_installed),
      opencv_installed: Boolean(json.opencv_installed),
      models: json.models || {
        birefnet: false,
        modnet: false,
        sam2: false,
        grounding_dino: false,
        rvm: false,
      },
    };
  } catch {
    return {
      online: false,
      url: baseUrl,
      device: "browser",
      cuda_available: false,
      torch_installed: false,
      ffmpeg_installed: false,
      opencv_installed: false,
      models: {
        birefnet: false,
        modnet: false,
        sam2: false,
        grounding_dino: false,
        rvm: false,
      },
    };
  }
}

export async function segmentImageViaBackend(
  file: Blob,
  params: {
    subject: SubjectMode;
    quality: QualitySetting;
    prompt: string;
    feather: number;
    choke: number;
    defringe: boolean;
    outputFormat: "png" | "webp";
    bgHex?: string;
  },
  baseUrl = getBackendUrl()
): Promise<{
  imageBase64: string;
  mime: string;
  meta: { engine: string; model: string; reason: string; device: string };
}> {
  const form = new FormData();
  form.append("file", file, "input.png");
  form.append("subject", params.subject);
  form.append("quality", params.quality);
  form.append("prompt", params.prompt);
  form.append("feather", String(params.feather));
  form.append("choke", String(params.choke));
  form.append("defringe", String(params.defringe));
  form.append("output_format", params.outputFormat);
  if (params.bgHex) form.append("bg_hex", params.bgHex);

  const res = await fetch(`${baseUrl}/api/segment/image`, { method: "POST", body: form });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `Backend returned ${res.status}`);
  }
  const json = await res.json();
  return {
    imageBase64: json.image_base64,
    mime: json.mime,
    meta: json.meta,
  };
}

export async function startVideoMattingJob(
  file: File,
  params: { quality: QualitySetting; outputFormat: "webm" | "mp4"; bgHex: string },
  onUpdate: (update: VideoJobUpdate) => void,
  baseUrl = getBackendUrl()
): Promise<VideoJobUpdate> {
  const form = new FormData();
  form.append("file", file);
  form.append("quality", params.quality);
  form.append("output_format", params.outputFormat);
  form.append("bg_hex", params.bgHex);

  const res = await fetch(`${baseUrl}/api/segment/video`, { method: "POST", body: form });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `Failed to start video job (${res.status})`);
  }
  const { job_id, ws_url } = await res.json();

  const wsBase = baseUrl.replace(/^http/, "ws");
  return new Promise<VideoJobUpdate>((resolve, reject) => {
    let settled = false;
    const ws = new WebSocket(`${wsBase}${ws_url}`);

    const finish = (u: VideoJobUpdate) => {
      if (settled) return;
      settled = true;
      try {
        ws.close();
      } catch {
        // Ignore
      }
      if (u.status === "error") reject(new Error(u.error || "Video processing failed"));
      else resolve(u);
    };

    ws.onmessage = (evt) => {
      try {
        const data = JSON.parse(evt.data) as VideoJobUpdate;
        onUpdate(data);
        if (data.status === "done" || data.status === "error") finish(data);
      } catch {
        // Ignore malformed messages
      }
    };

    ws.onerror = async () => {
      // Polling fallback if WebSocket is blocked by proxy
      const poll = async () => {
        if (settled) return;
        try {
          const r = await fetch(`${baseUrl}/api/jobs/${job_id}`);
          const data = (await r.json()) as VideoJobUpdate;
          onUpdate(data);
          if (data.status === "done" || data.status === "error") {
            finish(data);
            return;
          }
          window.setTimeout(poll, 1200);
        } catch (err) {
          if (!settled) {
            settled = true;
            reject(err);
          }
        }
      };
      poll();
    };
  });
}
