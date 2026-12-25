import { useCallback, useEffect, useRef, useState, type DragEvent, type MouseEvent } from "react";
import {
  ArrowLeft,
  Check,
  Copy,
  Cpu,
  Download,
  Eraser,
  Film,
  Image as ImageIcon,
  ImagePlus,
  Paintbrush,
  Redo2,
  RefreshCw,
  RotateCcw,
  Sparkles,
  SplitSquareHorizontal,
  Undo2,
  Upload,
  Wand2,
} from "lucide-react";
import {
  applyAlphaMask,
  analyzeImage,
  refineAlphaMask,
  removeBackground,
  removeColorAtPoint,
  runNeuralBackgroundRemoval,
  type BgAnalysisResult,
  type BgRemovalOptions,
} from "@/lib/bgRemover";
import {
  checkBackendStatus,
  getBackendUrl,
  segmentImageViaBackend,
  startVideoMattingJob,
  type BackendStatus,
  type QualitySetting,
  type StudioMediaMode,
  type SubjectMode,
  type VideoJobUpdate,
} from "@/lib/studioApi";
import { BotrixToggle } from "@/components/BotrixWidgets";

type ActiveBrush = "compare" | "wand" | "erase" | "restore";
type BgPreset =
  | { type: "transparent"; label: string }
  | { type: "solid"; label: string; color: string }
  | { type: "gradient"; label: string; from: string; to: string }
  | { type: "blur"; label: string };

const BG_PRESETS: BgPreset[] = [
  { type: "transparent", label: "Transparent" },
  { type: "solid", label: "White", color: "#FFFFFF" },
  { type: "solid", label: "Charcoal", color: "#222426" },
  { type: "solid", label: "Sage", color: "#E3EAE5" },
  { type: "solid", label: "Azure", color: "#3B82F6" },
  { type: "gradient", label: "Sunset", from: "#F97316", to: "#EC4899" },
  { type: "gradient", label: "Indigo", from: "#4F46E5", to: "#06B6D4" },
  { type: "blur", label: "Bokeh Blur" },
];

const QUALITY_MAX_DIM: Record<QualitySetting, number> = {
  fast: 720,
  balanced: 1024,
  high: 1600,
};

function createDemoLogoDataUrl(): string {
  const c = document.createElement("canvas");
  c.width = 640;
  c.height = 480;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, 640, 480);
  const g = ctx.createLinearGradient(190, 80, 450, 360);
  g.addColorStop(0, "#222426");
  g.addColorStop(1, "#4F46E5");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(320, 215, 118, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.arc(320, 215, 68, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#F08519";
  ctx.beginPath();
  ctx.arc(320, 215, 36, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#111315";
  ctx.font = "800 44px 'Plus Jakarta Sans', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("BOTRIX AI", 320, 398);
  return c.toDataURL("image/png");
}

interface BgRemoverStudioProps {
  onBack: () => void;
}

export default function BgRemoverStudio({ onBack }: BgRemoverStudioProps) {
  const [mediaMode, setMediaMode] = useState<StudioMediaMode>("image");
  const [quality, setQuality] = useState<QualitySetting>("balanced");
  const [subject, setSubject] = useState<SubjectMode>("auto");
  const [prompt, setPrompt] = useState("");
  const [backend, setBackend] = useState<BackendStatus | null>(null);
  const [showModelsPanel, setShowModelsPanel] = useState(false);

  // Image state
  const [sourceName, setSourceName] = useState("image");
  const [originalData, setOriginalData] = useState<ImageData | null>(null);
  const [alphaMask, setAlphaMask] = useState<Uint8ClampedArray | null>(null);
  const [history, setHistory] = useState<Uint8ClampedArray[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);
  const [analysis, setAnalysis] = useState<BgAnalysisResult | null>(null);
  const [engineBadge, setEngineBadge] = useState<string>("Ready");
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState<{ stage: string; pct: number } | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [feather, setFeather] = useState(0);
  const [choke, setChoke] = useState(0);
  const [tolerance, setTolerance] = useState(34);
  const [defringe, setDefringe] = useState(true);
  const [removeInnerHoles, setRemoveInnerHoles] = useState(false);

  const [brush, setBrush] = useState<ActiveBrush>("compare");
  const [brushSize, setBrushSize] = useState(26);
  const [splitPos, setSplitPos] = useState(50);
  const [bgPreset, setBgPreset] = useState<BgPreset>(BG_PRESETS[0]);
  const [customColor, setCustomColor] = useState("#FFFFFF");
  const [copied, setCopied] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [isPainting, setIsPainting] = useState(false);
  const [globalWand, setGlobalWand] = useState(false);

  // Video state
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [videoFormat, setVideoFormat] = useState<"webm" | "mp4">("webm");
  const [videoJob, setVideoJob] = useState<VideoJobUpdate | null>(null);
  const [videoRunning, setVideoRunning] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const origCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rawMaskRef = useRef<Uint8ClampedArray | null>(null);
  const runIdRef = useRef(0);

  const refreshBackend = useCallback(async () => {
    const status = await checkBackendStatus();
    setBackend(status);
  }, []);

  useEffect(() => {
    refreshBackend();
  }, [refreshBackend]);

  useEffect(() => {
    return () => {
      if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
    };
  }, [videoPreviewUrl]);

  const pushHistory = useCallback(
    (mask: Uint8ClampedArray) => {
      setHistory((prev) => {
        const sliced = prev.slice(0, Math.max(0, historyIdx + 1));
        const next = [...sliced, new Uint8ClampedArray(mask)].slice(-15);
        setHistoryIdx(next.length - 1);
        return next;
      });
    },
    [historyIdx]
  );

  // Unified multi-model router:
  // 1) If Python FastAPI backend is online & has PyTorch models -> routes BiRefNet/MODNet/SAM2/GroundingDINO
  // 2) If subject === "logo" -> instant deterministic CIELAB edge matte
  // 3) Otherwise -> In-browser ISNet Neural AI (detects humans, hair, animals, objects, logos!)
  const runImagePipeline = useCallback(
    async (
      img: ImageData,
      opts: {
        subject: SubjectMode;
        quality: QualitySetting;
        prompt: string;
        feather: number;
        choke: number;
        tolerance: number;
        defringe: boolean;
        removeInnerHoles: boolean;
      }
    ) => {
      const currentRun = ++runIdRef.current;
      setStatusError(null);
      setProcessing(true);

      const baseInfo = analyzeImage(img);

      // Route A: Backend FastAPI Multi-Model Pipeline (when online + PyTorch available)
      if (backend?.online && (backend.torch_installed || opts.subject === "logo")) {
        setProgress({ stage: "Sending to FastAPI AI Router...", pct: 18 });
        try {
          const off = document.createElement("canvas");
          off.width = img.width;
          off.height = img.height;
          off.getContext("2d")!.putImageData(img, 0, 0);
          const blob = await new Promise<Blob>((resolve, reject) =>
            off.toBlob((b) => (b ? resolve(b) : reject(new Error("Encode error"))), "image/png")
          );
          const res = await segmentImageViaBackend(blob, {
            subject: opts.subject,
            quality: opts.quality,
            prompt: opts.prompt,
            feather: opts.feather,
            choke: opts.choke,
            defringe: opts.defringe,
            outputFormat: "png",
          });
          if (runIdRef.current !== currentRun) return;

          const outImg = await new Promise<HTMLImageElement>((resolve, reject) => {
            const el = new Image();
            el.onload = () => resolve(el);
            el.onerror = () => reject(new Error("Decode failed"));
            el.src = `data:${res.mime};base64,${res.imageBase64}`;
          });
          const oc = document.createElement("canvas");
          oc.width = img.width;
          oc.height = img.height;
          const octx = oc.getContext("2d")!;
          octx.drawImage(outImg, 0, 0, img.width, img.height);
          const pixels = octx.getImageData(0, 0, img.width, img.height).data;
          const mask = new Uint8ClampedArray(img.width * img.height);
          for (let p = 0, i = 3; p < mask.length; p++, i += 4) mask[p] = pixels[i];

          rawMaskRef.current = new Uint8ClampedArray(mask);
          setAlphaMask(mask);
          setAnalysis({
            ...baseInfo,
            confidence: 97,
            reason: `${res.meta.model} (${res.meta.device.toUpperCase()}) • ${res.meta.reason}`,
          });
          setEngineBadge(res.meta.model);
          setHistory([new Uint8ClampedArray(mask)]);
          setHistoryIdx(0);
          setProgress(null);
          setProcessing(false);
          return;
        } catch (err) {
          if (runIdRef.current !== currentRun) return;
          setStatusError(
            err instanceof Error
              ? `Backend error (${err.message}). Using in-browser Neural AI.`
              : "Backend unavailable. Using in-browser Neural AI."
          );
        }
      }

      // Route B: Instant Logo Edge Matte (flat graphics & crisp icons)
      if (opts.subject === "logo") {
        const cvOpts: BgRemovalOptions = {
          mode: "logo",
          tolerance: opts.tolerance,
          feather: opts.feather,
          choke: opts.choke,
          defringe: opts.defringe,
          removeInnerHoles: opts.removeInnerHoles,
          saliencyStrength: 40,
        };
        const { alphaMask: mask, analysis: info } = removeBackground(img, cvOpts);
        rawMaskRef.current = new Uint8ClampedArray(mask);
        setAlphaMask(mask);
        setAnalysis(info);
        setEngineBadge("Logo Edge Matte");
        setHistory([new Uint8ClampedArray(mask)]);
        setHistoryIdx(0);
        setProgress(null);
        setProcessing(false);
        return;
      }

      // Route C: In-Browser Neural AI ISNet (humans, hair, animals, objects, products!)
      const neuralModel = opts.quality === "fast" ? "isnet_quint8" : opts.quality === "high" ? "isnet" : "isnet_fp16";
      setProgress({ stage: `Starting ${neuralModel} (browser AI)...`, pct: 4 });
      try {
        const rawMask = await runNeuralBackgroundRemoval(img, neuralModel, (p) => {
          if (runIdRef.current === currentRun) setProgress({ stage: p.stage, pct: p.progress });
        });
        if (runIdRef.current !== currentRun) return;
        rawMaskRef.current = new Uint8ClampedArray(rawMask);
        const refined = refineAlphaMask(rawMask, img.width, img.height, opts.choke, opts.feather);
        setAlphaMask(refined);
        setAnalysis({
          ...baseInfo,
          confidence: 98,
          reason: `Neural AI (${neuralModel}) • Human hair, animals, objects & logos`,
        });
        setEngineBadge(neuralModel);
        setHistory([new Uint8ClampedArray(refined)]);
        setHistoryIdx(0);
        setProgress(null);
        setProcessing(false);
      } catch (err) {
        if (runIdRef.current !== currentRun) return;
        setStatusError(
          err instanceof Error
            ? `Browser AI failed (${err.message}). Using offline fast fallback.`
            : "Browser AI unavailable offline. Using fast fallback."
        );
        const { alphaMask: fallbackMask, analysis: info } = removeBackground(img, {
          mode: "auto",
          tolerance: opts.tolerance,
          feather: opts.feather,
          choke: opts.choke,
          defringe: opts.defringe,
          removeInnerHoles: opts.removeInnerHoles,
          saliencyStrength: 55,
        });
        rawMaskRef.current = null;
        setAlphaMask(fallbackMask);
        setAnalysis(info);
        setEngineBadge("Offline CV Fallback");
        setHistory([new Uint8ClampedArray(fallbackMask)]);
        setHistoryIdx(0);
        setProgress(null);
        setProcessing(false);
      }
    },
    [backend]
  );

  // Instant matte refinement when slider changes
  useEffect(() => {
    if (!originalData || !rawMaskRef.current) return;
    const refined = refineAlphaMask(
      rawMaskRef.current,
      originalData.width,
      originalData.height,
      choke,
      feather
    );
    setAlphaMask(refined);
  }, [feather, choke, originalData]);

  // Render preview canvas
  useEffect(() => {
    if (!originalData || !alphaMask || !canvasRef.current) return;
    const canvas = canvasRef.current;
    canvas.width = originalData.width;
    canvas.height = originalData.height;
    const ctx = canvas.getContext("2d")!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (bgPreset.type === "solid") {
      ctx.fillStyle = bgPreset.color;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    } else if (bgPreset.type === "gradient") {
      const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
      grad.addColorStop(0, bgPreset.from);
      grad.addColorStop(1, bgPreset.to);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    } else if (bgPreset.type === "blur" && origCanvasRef.current) {
      ctx.save();
      ctx.filter = "blur(14px)";
      ctx.drawImage(origCanvasRef.current, 0, 0, canvas.width, canvas.height);
      ctx.restore();
    }

    const cutout = applyAlphaMask(originalData, alphaMask, defringe, analysis?.bgColors[0]);
    const tmp = document.createElement("canvas");
    tmp.width = originalData.width;
    tmp.height = originalData.height;
    tmp.getContext("2d")!.putImageData(cutout, 0, 0);
    ctx.drawImage(tmp, 0, 0);
  }, [originalData, alphaMask, bgPreset, defringe, analysis]);

  useEffect(() => {
    if (!originalData || !origCanvasRef.current) return;
    origCanvasRef.current.width = originalData.width;
    origCanvasRef.current.height = originalData.height;
    origCanvasRef.current.getContext("2d")!.putImageData(originalData, 0, 0);
  }, [originalData]);

  const loadImageUrl = useCallback(
    (url: string, name: string) => {
      const img = new Image();
      img.onload = () => {
        const maxDim = QUALITY_MAX_DIM[quality];
        let w = img.naturalWidth;
        let h = img.naturalHeight;
        if (Math.max(w, h) > maxDim) {
          const scale = maxDim / Math.max(w, h);
          w = Math.round(w * scale);
          h = Math.round(h * scale);
        }
        const off = document.createElement("canvas");
        off.width = w;
        off.height = h;
        const offCtx = off.getContext("2d")!;
        offCtx.drawImage(img, 0, 0, w, h);
        const data = offCtx.getImageData(0, 0, w, h);
        setSourceName(name.replace(/\.[^.]+$/, ""));
        setOriginalData(data);
        setSplitPos(50);
        runImagePipeline(data, {
          subject,
          quality,
          prompt,
          feather,
          choke,
          tolerance,
          defringe,
          removeInnerHoles,
        });
      };
      img.src = url;
    },
    [quality, subject, prompt, feather, choke, tolerance, defringe, removeInnerHoles, runImagePipeline]
  );

  const handleImageFile = (file: File | null) => {
    if (!file || !file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = () => loadImageUrl(String(reader.result), file.name);
    reader.readAsDataURL(file);
  };

  const handleVideoFile = (file: File | null) => {
    if (!file || !file.type.startsWith("video/")) return;
    if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
    setVideoFile(file);
    setVideoPreviewUrl(URL.createObjectURL(file));
    setVideoJob(null);
    setStatusError(null);
  };

  const handleRunVideo = async () => {
    if (!videoFile) return;
    setVideoRunning(true);
    setStatusError(null);
    try {
      const done = await startVideoMattingJob(
        videoFile,
        {
          quality,
          outputFormat: videoFormat,
          bgHex: bgPreset.type === "solid" ? bgPreset.color : customColor,
        },
        (u) => setVideoJob(u)
      );
      setVideoJob(done);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : "Video matting failed");
    } finally {
      setVideoRunning(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingOver(false);
    const f = e.dataTransfer.files?.[0] || null;
    if (!f) return;
    if (mediaMode === "video" || f.type.startsWith("video/")) {
      setMediaMode("video");
      handleVideoFile(f);
    } else {
      handleImageFile(f);
    }
  };

  // Manual Erase / Restore / Magic Wand
  const getPixelCoords = (e: MouseEvent<HTMLCanvasElement>) => {
    const c = canvasRef.current;
    if (!c || !originalData) return null;
    const r = c.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * originalData.width,
      y: ((e.clientY - r.top) / r.height) * originalData.height,
    };
  };

  const paintAt = (x: number, y: number, mode: "erase" | "restore") => {
    if (!alphaMask || !originalData) return;
    const w = originalData.width;
    const h = originalData.height;
    const next = new Uint8ClampedArray(alphaMask);
    const r = Math.max(2, brushSize);
    const r2 = r * r;
    for (let py = Math.max(0, Math.floor(y - r)); py <= Math.min(h - 1, Math.ceil(y + r)); py++) {
      for (let px = Math.max(0, Math.floor(x - r)); px <= Math.min(w - 1, Math.ceil(x + r)); px++) {
        const d2 = (px - x) ** 2 + (py - y) ** 2;
        if (d2 <= r2) {
          const idx = py * w + px;
          const falloff = 1 - Math.sqrt(d2) / r;
          next[idx] =
            mode === "erase"
              ? Math.min(next[idx], Math.round((1 - Math.min(1, falloff * 1.6)) * 255))
              : Math.max(next[idx], Math.round(Math.min(1, falloff * 1.6) * 255));
        }
      }
    }
    setAlphaMask(next);
  };

  const exportImage = (format: "png" | "webp") => {
    if (!canvasRef.current) return;
    const a = document.createElement("a");
    a.download = `${sourceName}-nobg.${format}`;
    a.href = canvasRef.current.toDataURL(`image/${format}`, 0.96);
    a.click();
  };

  const copyPng = async () => {
    if (!canvasRef.current || !navigator.clipboard) return;
    try {
      const blob = await new Promise<Blob | null>((r) => canvasRef.current!.toBlob(r, "image/png"));
      if (!blob) return;
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="space-y-5 bx-enter">
      {/* Studio Header Bar */}
      <div className="bx-panel p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="bx-btn-light rounded-xl px-3.5 py-2 text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </button>

          {/* Image / Video Mode Switcher */}
          <div className="inline-flex items-center gap-1 bg-white/70 border border-black/[0.06] rounded-xl p-1">
            <button
              type="button"
              onClick={() => setMediaMode("image")}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition ${
                mediaMode === "image" ? "bg-[#222426] text-white" : "text-[#5C6360]"
              }`}
            >
              <ImageIcon className="h-3.5 w-3.5" /> Image Mode
            </button>
            <button
              type="button"
              onClick={() => setMediaMode("video")}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition ${
                mediaMode === "video" ? "bg-[#222426] text-white" : "text-[#5C6360]"
              }`}
            >
              <Film className="h-3.5 w-3.5" /> Video Mode
            </button>
          </div>
        </div>

        {/* Engine Status + Actions */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setShowModelsPanel((v) => !v)}
            className={`px-3 py-1.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              backend?.online
                ? "bg-[#DCFCE7] text-[#15803D]"
                : "bg-white/80 text-[#5C6360] border border-black/[0.06]"
            }`}
          >
            <Cpu className="h-3.5 w-3.5" />
            {backend?.online
              ? `FastAPI (${backend.device.toUpperCase()})`
              : `Browser AI (${engineBadge})`}
          </button>

          <button
            type="button"
            onClick={refreshBackend}
            title="Check backend status"
            className="h-9 w-9 rounded-xl bx-btn-light flex items-center justify-center cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>

          {mediaMode === "image" && originalData && (
            <>
              <button
                type="button"
                onClick={() => {
                  if (historyIdx <= 0) return;
                  const i = historyIdx - 1;
                  setHistoryIdx(i);
                  setAlphaMask(new Uint8ClampedArray(history[i]));
                }}
                disabled={historyIdx <= 0}
                className="h-9 w-9 rounded-xl bx-btn-light flex items-center justify-center disabled:opacity-40 cursor-pointer"
              >
                <Undo2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (historyIdx >= history.length - 1) return;
                  const i = historyIdx + 1;
                  setHistoryIdx(i);
                  setAlphaMask(new Uint8ClampedArray(history[i]));
                }}
                disabled={historyIdx >= history.length - 1}
                className="h-9 w-9 rounded-xl bx-btn-light flex items-center justify-center disabled:opacity-40 cursor-pointer"
              >
                <Redo2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={copyPng}
                className="bx-btn-light rounded-xl px-3.5 py-2 text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-[#15803D]" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Copied" : "Copy"}
              </button>
              <button
                type="button"
                onClick={() => exportImage("png")}
                className="bx-btn-dark rounded-xl px-4 py-2 text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" /> Export PNG
              </button>
            </>
          )}
        </div>
      </div>

      {/* Expandable Multi-Model Architecture Status Panel */}
      {showModelsPanel && (
        <div className="bx-subcard p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-[11px]">
          {[
            { name: "BiRefNet", role: "Human hair & detail", ok: Boolean(backend?.models.birefnet) },
            { name: "MODNet", role: "Fast portrait", ok: Boolean(backend?.models.modnet) },
            { name: "SAM 2", role: "Promptable objects", ok: Boolean(backend?.models.sam2) },
            { name: "Grounding DINO", role: "Text detection", ok: Boolean(backend?.models.grounding_dino) },
            { name: "RVM", role: "Video temporal", ok: Boolean(backend?.models.rvm) },
            { name: "FFmpeg", role: "WebM / MP4 pipe", ok: Boolean(backend?.ffmpeg_installed) },
          ].map((m) => (
            <div key={m.name} className="rounded-xl bg-[#F4F6F3] p-2.5 border border-black/[0.04]">
              <div className="flex items-center justify-between gap-1">
                <span className="font-semibold text-[#111315]">{m.name}</span>
                <span
                  className={`h-2 w-2 rounded-full ${m.ok ? "bg-[#16A34A]" : "bg-[#9CA39F]"}`}
                  title={m.ok ? "Installed" : "Not installed on backend"}
                />
              </div>
              <div className="text-[10px] text-[#7D8480] mt-0.5">{m.role}</div>
            </div>
          ))}
        </div>
      )}

      {/* Main Studio Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT 8 COLS: Stage */}
        <div
          className={`lg:col-span-8 bx-panel p-5 space-y-4 ${
            isDraggingOver ? "ring-2 ring-[#222426]" : ""
          }`}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingOver(true);
          }}
          onDragLeave={() => setIsDraggingOver(false)}
          onDrop={handleDrop}
        >
          {mediaMode === "image" ? (
            originalData ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1 bg-white/70 border border-black/[0.05] rounded-xl p-1">
                    {(
                      [
                        { id: "compare", label: "Compare", icon: SplitSquareHorizontal },
                        { id: "wand", label: "Wand", icon: Wand2 },
                        { id: "erase", label: "Erase", icon: Eraser },
                        { id: "restore", label: "Restore", icon: Paintbrush },
                      ] as const
                    ).map((tool) => {
                      const Icon = tool.icon;
                      return (
                        <button
                          key={tool.id}
                          type="button"
                          onClick={() => setBrush(tool.id)}
                          className={`px-3 py-1.5 rounded-lg text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                            brush === tool.id ? "bg-[#222426] text-white" : "text-[#5C6360]"
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" /> {tool.label}
                        </button>
                      );
                    })}
                  </div>
                  <label className="bx-btn-light rounded-xl px-3.5 py-1.5 text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer">
                    <ImagePlus className="h-3.5 w-3.5" /> New Image
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleImageFile(e.target.files?.[0] || null)}
                    />
                  </label>
                </div>

                <div
                  className="relative rounded-2xl overflow-hidden border border-black/[0.06] flex items-center justify-center min-h-[360px] select-none"
                  style={{
                    backgroundImage:
                      "linear-gradient(45deg, #e5e9e6 25%, transparent 25%), linear-gradient(-45deg, #e5e9e6 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e5e9e6 75%), linear-gradient(-45deg, transparent 75%, #e5e9e6 75%)",
                    backgroundSize: "20px 20px",
                    backgroundPosition: "0 0, 0 10px, 10px -10px, -10px 0",
                    backgroundColor: "#f7f9f7",
                  }}
                >
                  <div className="relative inline-block max-w-full">
                    <canvas
                      ref={canvasRef}
                      onMouseDown={(e) => {
                        if (!originalData || !alphaMask) return;
                        const pt = getPixelCoords(e);
                        if (!pt) return;
                        if (brush === "wand") {
                          const next = removeColorAtPoint(
                            originalData,
                            alphaMask,
                            pt.x,
                            pt.y,
                            tolerance,
                            globalWand
                          );
                          setAlphaMask(next);
                          pushHistory(next);
                        } else if (brush === "erase" || brush === "restore") {
                          setIsPainting(true);
                          paintAt(pt.x, pt.y, brush);
                        }
                      }}
                      onMouseMove={(e) => {
                        if (!isPainting || (brush !== "erase" && brush !== "restore")) return;
                        const pt = getPixelCoords(e);
                        if (pt) paintAt(pt.x, pt.y, brush);
                      }}
                      onMouseUp={() => {
                        if (isPainting && alphaMask) {
                          setIsPainting(false);
                          pushHistory(alphaMask);
                        }
                      }}
                      onMouseLeave={() => {
                        if (isPainting && alphaMask) {
                          setIsPainting(false);
                          pushHistory(alphaMask);
                        }
                      }}
                      className={`block max-w-full max-h-[500px] w-auto h-auto ${
                        brush === "wand" ? "cursor-crosshair" : brush === "compare" ? "cursor-default" : "cursor-cell"
                      }`}
                    />
                    <canvas
                      ref={origCanvasRef}
                      className="pointer-events-none absolute top-0 left-0 w-full h-full"
                      style={{
                        display: brush === "compare" ? "block" : "none",
                        clipPath: `inset(0 ${100 - splitPos}% 0 0)`,
                      }}
                    />
                    {brush === "compare" && (
                      <div
                        className="pointer-events-none absolute top-0 bottom-0 w-[2px] bg-white shadow"
                        style={{ left: `${splitPos}%` }}
                      >
                        <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-8 w-8 rounded-full bg-[#222426] text-white text-[10px] font-bold flex items-center justify-center shadow-lg">
                          ↔
                        </div>
                      </div>
                    )}
                  </div>

                  {processing && (
                    <div className="absolute inset-0 bg-[#F4F6F3]/82 backdrop-blur-sm flex items-center justify-center p-6 z-20">
                      <div className="bx-subcard p-5 w-full max-w-xs space-y-3">
                        <div className="flex items-center justify-between text-[12px] font-semibold text-[#111315]">
                          <span className="inline-flex items-center gap-1.5">
                            <Sparkles className="h-3.5 w-3.5 text-[#F08519]" />
                            {progress?.stage || "Processing..."}
                          </span>
                          <span className="font-clock text-[#5C6360]">{progress?.pct ?? 50}%</span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-black/[0.08] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#222426] transition-all duration-300"
                            style={{ width: `${Math.max(8, progress?.pct ?? 50)}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {brush === "compare" && (
                  <div className="flex items-center gap-3 text-[11px] text-[#5C6360]">
                    <span className="font-semibold">Before</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={splitPos}
                      onChange={(e) => setSplitPos(Number(e.target.value))}
                      className="flex-1 accent-[#222426]"
                    />
                    <span className="font-semibold">After</span>
                  </div>
                )}

                {(brush === "erase" || brush === "restore") && (
                  <div className="bx-subcard px-4 py-3 flex items-center gap-4 text-[12px]">
                    <span className="font-semibold text-[#111315]">
                      {brush === "erase" ? "Erase Size" : "Restore Size"}
                    </span>
                    <input
                      type="range"
                      min={6}
                      max={72}
                      value={brushSize}
                      onChange={(e) => setBrushSize(Number(e.target.value))}
                      className="flex-1 accent-[#222426]"
                    />
                    <span className="font-clock text-[#5C6360]">{brushSize}px</span>
                  </div>
                )}

                {brush === "wand" && (
                  <div className="bx-subcard px-4 py-3 flex items-center justify-between text-[12px]">
                    <span className="text-[#5C6360]">Click a color region to remove it.</span>
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-[#111315]">Global</span>
                      <BotrixToggle checked={globalWand} label="Global match" onChange={setGlobalWand} />
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="bx-subcard p-10 sm:p-14 flex flex-col items-center justify-center text-center min-h-[380px] border-2 border-dashed border-black/[0.09]">
                <div className="h-14 w-14 rounded-2xl bg-[#222426] text-white flex items-center justify-center mb-4">
                  <Upload className="h-6 w-6" />
                </div>
                <h3 className="text-[18px] font-semibold text-[#111315]">
                  Upload any Human, Animal, Object or Logo
                </h3>
                <p className="text-[13px] text-[#5C6360] mt-1.5 max-w-md">
                  Automatically routes to <strong>BiRefNet / MODNet</strong>,{" "}
                  <strong>Grounding DINO + SAM 2</strong> (via FastAPI), or in-browser{" "}
                  <strong>ISNet Neural AI</strong> when running standalone.
                </p>
                <div className="flex flex-wrap gap-2.5 mt-6">
                  <label className="bx-btn-dark rounded-xl px-5 py-2.5 text-[13px] font-medium cursor-pointer inline-flex items-center gap-2">
                    <ImagePlus className="h-4 w-4" /> Upload Image
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleImageFile(e.target.files?.[0] || null)}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => loadImageUrl(createDemoLogoDataUrl(), "botrix-logo")}
                    className="bx-btn-light rounded-xl px-4 py-2.5 text-[12px] font-medium cursor-pointer"
                  >
                    Try Logo Sample
                  </button>
                </div>
              </div>
            )
          ) : (
            /* VIDEO MODE STAGE */
            <div className="space-y-4">
              {!videoFile ? (
                <div className="bx-subcard p-10 sm:p-14 flex flex-col items-center justify-center text-center min-h-[380px] border-2 border-dashed border-black/[0.09]">
                  <div className="h-14 w-14 rounded-2xl bg-[#222426] text-white flex items-center justify-center mb-4">
                    <Film className="h-6 w-6" />
                  </div>
                  <h3 className="text-[18px] font-semibold text-[#111315]">
                    Video Background Removal (RVM + FFmpeg)
                  </h3>
                  <p className="text-[13px] text-[#5C6360] mt-1.5 max-w-md">
                    Temporally consistent frame-by-frame matting with WebSocket progress streaming.
                    Export transparent <strong>WebM (VP9)</strong> or <strong>MP4</strong> with audio.
                  </p>
                  <label className="bx-btn-dark rounded-xl px-5 py-2.5 text-[13px] font-medium cursor-pointer inline-flex items-center gap-2 mt-6">
                    <Upload className="h-4 w-4" /> Upload Video
                    <input
                      type="file"
                      accept="video/mp4,video/webm,video/quicktime"
                      className="hidden"
                      onChange={(e) => handleVideoFile(e.target.files?.[0] || null)}
                    />
                  </label>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="bx-subcard p-3 space-y-2">
                      <div className="text-[11px] font-semibold text-[#5C6360]">Original Input</div>
                      <video src={videoPreviewUrl || undefined} controls className="w-full rounded-xl bg-black max-h-72" />
                    </div>
                    <div className="bx-subcard p-3 space-y-2 flex flex-col justify-between">
                      <div className="text-[11px] font-semibold text-[#5C6360]">
                        Output ({videoFormat.toUpperCase()})
                      </div>
                      {videoJob?.status === "done" && videoJob.download_url ? (
                        <video
                          src={`${getBackendUrl()}${videoJob.download_url}`}
                          controls
                          className="w-full rounded-xl bg-black max-h-72"
                        />
                      ) : (
                        <div className="flex-1 rounded-xl bg-[#F4F6F3] flex items-center justify-center p-6 text-center text-[12px] text-[#7D8480] min-h-[160px]">
                          {videoRunning
                            ? `${videoJob?.stage || "Processing..."} (${videoJob?.progress ?? 5}%)`
                            : "Click Process Video to run Robust Video Matting."}
                        </div>
                      )}
                    </div>
                  </div>

                  {videoJob && videoRunning && (
                    <div className="bx-subcard p-4 space-y-2">
                      <div className="flex justify-between text-[12px] font-semibold">
                        <span>{videoJob.stage}</span>
                        <span className="font-clock">{videoJob.progress}%</span>
                      </div>
                      <div className="h-2 rounded-full bg-black/[0.08] overflow-hidden">
                        <div
                          className="h-full bg-[#222426] rounded-full transition-all duration-300"
                          style={{ width: `${Math.max(5, videoJob.progress)}%` }}
                        />
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex gap-1 bg-white/70 border border-black/[0.05] rounded-xl p-1">
                      {(["webm", "mp4"] as const).map((fmt) => (
                        <button
                          key={fmt}
                          type="button"
                          onClick={() => setVideoFormat(fmt)}
                          className={`px-3.5 py-1.5 rounded-lg text-[11px] font-semibold uppercase cursor-pointer ${
                            videoFormat === fmt ? "bg-[#222426] text-white" : "text-[#5C6360]"
                          }`}
                        >
                          {fmt === "webm" ? "WebM (Alpha)" : "MP4"}
                        </button>
                      ))}
                    </div>

                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={videoRunning || !backend?.online}
                        onClick={handleRunVideo}
                        className="bx-btn-dark rounded-xl px-5 py-2 text-[12px] font-medium disabled:opacity-50 cursor-pointer"
                      >
                        {videoRunning ? "Matting..." : "Process Video"}
                      </button>
                      {videoJob?.status === "done" && videoJob.download_url && (
                        <a
                          href={`${getBackendUrl()}${videoJob.download_url}`}
                          download
                          className="bx-btn-light rounded-xl px-4 py-2 text-[12px] font-medium inline-flex items-center gap-1.5"
                        >
                          <Download className="h-3.5 w-3.5" /> Download
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {!backend?.online && (
                <div className="bx-subcard p-4 text-[11px] text-[#5C6360] space-y-1.5">
                  <div className="font-semibold text-[#111315]">
                    Start the Python FastAPI backend to run Video Mode (RVM + FFmpeg)
                  </div>
                  <code className="block bg-[#F4F6F3] rounded-lg px-3 py-2 font-clock text-[10px] text-[#111315]">
                    cd artifacts/om-world/backend && pip install -r requirements.txt && uvicorn main:app --port 8000
                  </code>
                </div>
              )}
            </div>
          )}

          {statusError && (
            <div className="rounded-xl bg-[#FEE2E2] text-[#DC2626] px-3.5 py-2 text-[11px] font-medium">
              {statusError}
            </div>
          )}
        </div>

        {/* RIGHT 4 COLS: Controls */}
        <div className="lg:col-span-4 bx-panel p-5 space-y-4">
          {/* Quality Setting (Balanced default) */}
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#7D8480]">
              Quality Setting
            </div>
            <div className="grid grid-cols-3 gap-1 bg-white/70 border border-black/[0.05] rounded-xl p-1">
              {(["fast", "balanced", "high"] as QualitySetting[]).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setQuality(q)}
                  className={`py-1.5 rounded-lg text-[11px] font-semibold capitalize cursor-pointer ${
                    quality === q ? "bg-[#222426] text-white" : "text-[#5C6360]"
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          {mediaMode === "image" && (
            <>
              {/* Subject / Model Routing */}
              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#7D8480]">
                  Subject Target
                </div>
                <div className="grid grid-cols-4 gap-1 bg-white/70 border border-black/[0.05] rounded-xl p-1">
                  {(["auto", "human", "object", "logo"] as SubjectMode[]).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setSubject(s)}
                      className={`py-1.5 rounded-lg text-[11px] font-semibold capitalize cursor-pointer ${
                        subject === s ? "bg-[#222426] text-white" : "text-[#5C6360]"
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              {/* Text Prompt (Grounding DINO + SAM 2) */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#7D8480]">
                  Text Prompt (Grounding DINO + SAM 2)
                </div>
                <input
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder='Optional e.g. "person", "dog", "red car"'
                  className="bx-input w-full px-3 py-2 text-[12px]"
                />
              </div>

              {originalData && (
                <button
                  type="button"
                  disabled={processing}
                  onClick={() =>
                    runImagePipeline(originalData, {
                      subject,
                      quality,
                      prompt,
                      feather,
                      choke,
                      tolerance,
                      defringe,
                      removeInnerHoles,
                    })
                  }
                  className="bx-btn-dark w-full rounded-xl py-2.5 text-[12px] font-semibold cursor-pointer disabled:opacity-60 inline-flex items-center justify-center gap-1.5"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {processing ? "Running..." : "Re-Run Segmentation"}
                </button>
              )}

              {/* Edge Refinement */}
              <div className="bx-subcard p-4 space-y-3.5 text-[12px]">
                <div>
                  <div className="flex justify-between mb-1">
                    <span className="font-medium text-[#111315]">Edge Softness (Feather)</span>
                    <span className="font-clock text-[#5C6360]">{feather}px</span>
                  </div>
                  <input type="range" min={0} max={6} value={feather} onChange={(e) => setFeather(Number(e.target.value))} className="w-full accent-[#222426]" />
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <span className="font-medium text-[#111315]">Tighten / Expand (Choke)</span>
                    <span className="font-clock text-[#5C6360]">{choke}px</span>
                  </div>
                  <input type="range" min={-3} max={3} value={choke} onChange={(e) => setChoke(Number(e.target.value))} className="w-full accent-[#222426]" />
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <span className="font-medium text-[#111315]">Wand / Logo Tolerance</span>
                    <span className="font-clock text-[#5C6360]">{tolerance}%</span>
                  </div>
                  <input type="range" min={5} max={90} value={tolerance} onChange={(e) => setTolerance(Number(e.target.value))} className="w-full accent-[#222426]" />
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-black/[0.04]">
                  <span className="font-medium text-[#111315]">Edge De-Fringe</span>
                  <BotrixToggle checked={defringe} label="Edge de-fringe" onChange={setDefringe} />
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-medium text-[#111315]">Remove Inner Holes</span>
                  <BotrixToggle checked={removeInnerHoles} label="Remove inner holes" onChange={setRemoveInnerHoles} />
                </div>
              </div>
            </>
          )}

          {/* Replace Background */}
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#7D8480]">
              Replace Background
            </div>
            <div className="grid grid-cols-4 gap-2">
              {BG_PRESETS.map((preset) => {
                const active = bgPreset.label === preset.label;
                const style =
                  preset.type === "solid"
                    ? { backgroundColor: preset.color }
                    : preset.type === "gradient"
                    ? { background: `linear-gradient(135deg, ${preset.from}, ${preset.to})` }
                    : preset.type === "blur"
                    ? { background: "linear-gradient(135deg, #CBD5E1, #94A3B8)" }
                    : {
                        backgroundImage:
                          "linear-gradient(45deg, #cbd5e1 25%, transparent 25%), linear-gradient(-45deg, #cbd5e1 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #cbd5e1 75%), linear-gradient(-45deg, transparent 75%, #cbd5e1 75%)",
                        backgroundSize: "10px 10px",
                        backgroundColor: "#fff",
                      };
                return (
                  <button
                    key={preset.label}
                    type="button"
                    title={preset.label}
                    onClick={() => setBgPreset(preset)}
                    className={`h-8 rounded-xl border cursor-pointer ${
                      active ? "ring-2 ring-[#222426] border-transparent" : "border-black/[0.08]"
                    }`}
                    style={style}
                  />
                );
              })}
            </div>
            <div className="bx-subcard px-3 py-2 flex items-center justify-between text-[11px]">
              <span className="text-[#5C6360] font-medium">Custom color</span>
              <input
                type="color"
                value={customColor}
                onChange={(e) => {
                  setCustomColor(e.target.value);
                  setBgPreset({ type: "solid", label: "Custom", color: e.target.value });
                }}
                className="h-6 w-9 border-0 bg-transparent cursor-pointer"
              />
            </div>
          </div>

          {mediaMode === "image" && originalData && (
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => exportImage("png")} className="bx-btn-light rounded-xl py-2 text-[11px] font-semibold cursor-pointer">
                Download .PNG
              </button>
              <button type="button" onClick={() => exportImage("webp")} className="bx-btn-light rounded-xl py-2 text-[11px] font-semibold cursor-pointer">
                Download .WEBP
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
