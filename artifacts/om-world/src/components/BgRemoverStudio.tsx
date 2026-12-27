import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ChevronDown,
  Columns2,
  Download,
  Eraser,
  Eye,
  Image as ImageIcon,
  Lock,
  Paintbrush,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Scissors,
  Sparkles,
  Undo2,
  Upload,
} from "lucide-react";

type ToolMode = "erase" | "restore" | "smartErase" | "smartRestore";
type DockTab = "erase" | "bg" | "refine";
type BgMode = "transparent" | "solid" | "gradient" | "blur" | "image";
type ViewMode = "normal" | "red" | "bw" | "darkbg";
type ExportFmt = "png" | "webp" | "jpg" | "jpeg" | "webm" | "mp4";
type VidFpsPreset = "fps60" | "fps30" | "fps24" | "fps12";
type ToastType = "info" | "success" | "warn" | "error";

interface ToastItem {
  id: number;
  msg: string;
  type: ToastType;
}

interface VideoFrameItem {
  imageData: ImageData;
  mask: Uint8ClampedArray;
}

interface BgRemoverStudioProps {
  onBack?: () => void;
}

const SOLID_COLORS = [
  "#ffffff",
  "#0f172a",
  "#ef4444",
  "#3b82f6",
  "#10b981",
  "#fde68a",
  "#fbcfe8",
];

const GRADIENT_PRESETS: Array<[string, string]> = [
  ["#4f46e5", "#0ea5e9"],
  ["#ec4899", "#f59e0b"],
  ["#10b981", "#3b82f6"],
  ["#1e293b", "#475569"],
];

/* =========================================================================
   1. BRIA RMBG-1.4 AI ENGINE (WebGPU with Automatic WASM Fallback)
   ========================================================================= */
class RMBGEngine {
  private onProgress: (title: string, sub: string, pct: number) => void;
  private onToast: (msg: string, type: ToastType) => void;
  private onDeviceChange: (label: string) => void;
  private model: any = null;
  private processor: any = null;
  private transformers: any = null;
  public device: "webgpu" | "wasm" = "wasm";

  constructor(
    onProgress: (title: string, sub: string, pct: number) => void,
    onToast: (msg: string, type: ToastType) => void,
    onDeviceChange: (label: string) => void
  ) {
    this.onProgress = onProgress;
    this.onToast = onToast;
    this.onDeviceChange = onDeviceChange;
  }

  async checkWebGPU(): Promise<boolean> {
    if (!("gpu" in navigator)) return false;
    try {
      const adapter = await (navigator as any).gpu.requestAdapter();
      return !!adapter;
    } catch {
      return false;
    }
  }

  async load() {
    if (this.model && this.processor && this.transformers) return;

    if (!this.transformers) {
      const modUrl = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.3.3";
      this.transformers = await import(/* @vite-ignore */ modUrl);
      this.transformers.env.allowLocalModels = false;
      this.transformers.env.useBrowserCache = true;
    }

    const { AutoModel, AutoProcessor } = this.transformers;
    const hasWebGPU = await this.checkWebGPU();

    const progress_callback = (p: any) => {
      if (p.status === "progress" && typeof p.progress === "number") {
        this.onProgress(
          `Downloading RMBG-1.4 (${Math.round(p.progress)}%)…`,
          "Cached locally in your browser for instant future use.",
          Math.max(5, Math.round(p.progress * 0.85))
        );
      }
    };

    this.onProgress(
      "Initializing BRIA RMBG-1.4…",
      "Detecting GPU / WebAssembly acceleration…",
      10
    );

    // Load Model with automatic WebGPU -> WASM fallback
    try {
      this.device = hasWebGPU ? "webgpu" : "wasm";
      this.model = await AutoModel.from_pretrained("briaai/RMBG-1.4", {
        config: { model_type: "custom" },
        device: this.device,
        progress_callback,
      });
    } catch (err) {
      console.warn("WebGPU load failed, falling back to WASM:", err);
      this.device = "wasm";
      this.onToast("WebGPU unavailable — using WASM CPU engine", "warn");
      this.model = await AutoModel.from_pretrained("briaai/RMBG-1.4", {
        config: { model_type: "custom" },
        device: "wasm",
        progress_callback,
      });
    }

    // Load Processor (1024x1024 high-res)
    this.processor = await AutoProcessor.from_pretrained("briaai/RMBG-1.4", {
      config: {
        do_normalize: true,
        do_pad: false,
        do_rescale: true,
        do_resize: true,
        image_mean: [0.5, 0.5, 0.5],
        feature_extractor_type: "ImageFeatureExtractor",
        image_std: [1, 1, 1],
        resample: 2,
        rescale_factor: 0.00392156862745098,
        size: { width: 1024, height: 1024 },
      },
    });

    this.onDeviceChange(`RMBG-1.4 (${this.device.toUpperCase()})`);
  }

  /** Run 1024x1024 inference on a canvas and return Uint8ClampedArray alpha mask at (width x height) */
  async segmentCanvas(sourceCanvas: HTMLCanvasElement): Promise<Uint8ClampedArray> {
    await this.load();
    const { RawImage } = this.transformers;
    const width = sourceCanvas.width;
    const height = sourceCanvas.height;
    const image = await RawImage.fromCanvas(sourceCanvas);
    const { pixel_values } = await this.processor(image);
    const { output } = await this.model({ input: pixel_values });
    const maskImg = await RawImage.fromTensor(output[0].mul(255).to("uint8")).resize(
      width,
      height
    );

    const channels = maskImg.channels || 1;
    const mask = new Uint8ClampedArray(width * height);
    if (channels === 1) {
      mask.set(maskImg.data);
    } else {
      for (let i = 0; i < mask.length; i++) mask[i] = maskImg.data[i * channels];
    }
    return mask;
  }
}

/* =========================================================================
   2. SMART POST-PROCESSING (S-Curve Cleanup, Morphology, Feather, Defringe)
   ========================================================================= */
class MaskPostProcessor {
  static boxBlur(src: Uint8ClampedArray, w: number, h: number, r: number): Uint8ClampedArray {
    const tmp = new Float32Array(w * h);
    const dst = new Uint8ClampedArray(w * h);
    const div = 1 / (2 * r + 1);
    for (let y = 0; y < h; y++) {
      let sum = 0;
      const row = y * w;
      for (let x = -r; x <= r; x++) sum += src[row + Math.max(0, Math.min(w - 1, x))];
      for (let x = 0; x < w; x++) {
        tmp[row + x] = sum * div;
        sum += src[row + Math.min(w - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let y = -r; y <= r; y++) sum += tmp[Math.max(0, Math.min(h - 1, y)) * w + x];
      for (let y = 0; y < h; y++) {
        dst[y * w + x] = Math.max(0, Math.min(255, Math.round(sum * div)));
        sum += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
      }
    }
    return dst;
  }

  static morph(mask: Uint8ClampedArray, w: number, h: number, radius: number): Uint8ClampedArray {
    if (radius === 0) return mask;
    const dilate = radius > 0;
    const r = Math.abs(radius);
    const tmp = new Uint8ClampedArray(w * h);
    const out = new Uint8ClampedArray(w * h);
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        let best = dilate ? 0 : 255;
        const x0 = Math.max(0, x - r);
        const x1 = Math.min(w - 1, x + r);
        for (let k = x0; k <= x1; k++) {
          const v = mask[row + k];
          if (dilate ? v > best : v < best) best = v;
        }
        tmp[row + x] = best;
      }
    }
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) {
        let best = dilate ? 0 : 255;
        const y0 = Math.max(0, y - r);
        const y1 = Math.min(h - 1, y + r);
        for (let k = y0; k <= y1; k++) {
          const v = tmp[k * w + x];
          if (dilate ? v > best : v < best) best = v;
        }
        out[y * w + x] = best;
      }
    }
    return out;
  }

  /**
   * Smart S-curve alpha cleanup:
   * Snaps residual background haze (< low) to 0 and solid subject (> high) to 255,
   * while keeping smooth anti-aliased hair & edge transitions in between.
   */
  static apply(
    rawMask: Uint8ClampedArray,
    w: number,
    h: number,
    { cleanup, shift, feather }: { cleanup: number; shift: number; feather: number }
  ): Uint8ClampedArray {
    let m: Uint8ClampedArray = new Uint8ClampedArray(rawMask.length);
    const low = cleanup; // default 18
    const high = Math.max(low + 20, 255 - Math.round(cleanup * 1.1)); // default ~235
    const span = high - low;

    for (let i = 0; i < rawMask.length; i++) {
      const v = rawMask[i];
      if (v <= low) {
        m[i] = 0;
      } else if (v >= high) {
        m[i] = 255;
      } else {
        // Smoothstep S-curve for crisp yet natural hair/edge transition
        const t = (v - low) / span;
        const s = t * t * (3 - 2 * t);
        m[i] = Math.round(s * 255);
      }
    }
    if (shift !== 0) m = this.morph(m, w, h, shift);
    if (feather > 0) m = this.boxBlur(m, w, h, feather);
    return m;
  }

  /** Color Decontamination (Defringe) on semi-transparent edge pixels */
  static defringe(rgbaData: Uint8ClampedArray, alphaMask: Uint8ClampedArray, strength: number) {
    if (strength <= 0) return;
    const s = strength / 100;
    for (let i = 0; i < alphaMask.length; i++) {
      const a = alphaMask[i];
      if (a > 6 && a < 246) {
        const p = i * 4;
        const boost = 1 + s * (1 - a / 255) * 0.42;
        rgbaData[p] = Math.min(255, rgbaData[p] * boost);
        rgbaData[p + 1] = Math.min(255, rgbaData[p + 1] * boost);
        rgbaData[p + 2] = Math.min(255, rgbaData[p + 2] * boost);
      }
    }
  }
}

/* =========================================================================
   3. OM WORLD — SMARTCUT AI (BRIA RMBG-1.4) COMPONENT
   ========================================================================= */
export default function BgRemoverStudio({ onBack }: BgRemoverStudioProps) {
  // Screen & Engine state
  const [screen, setScreen] = useState<"upload" | "workspace">("upload");
  const [mediaType, setMediaType] = useState<"image" | "video" | null>(null);
  const [engineBadge, setEngineBadge] = useState("RMBG-1.4");
  const [dragOver, setDragOver] = useState(false);

  // Progress overlay
  const [progress, setProgress] = useState<{
    open: boolean;
    title: string;
    sub: string;
    pct: number;
    cancellable: boolean;
  }>({ open: false, title: "Loading AI Model…", sub: "", pct: 10, cancellable: false });

  // Toasts
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastIdRef = useRef(0);

  // History buttons
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  // Viewport & Controls UI
  const [zoomPct, setZoomPct] = useState(100);
  const [compareOn, setCompareOn] = useState(false);
  const [splitRatio, setSplitRatio] = useState(0.5);
  const [dlMenuOpen, setDlMenuOpen] = useState(false);

  // Dock state
  const [dockTab, setDockTab] = useState<DockTab>("erase");
  const [activeTool, setActiveTool] = useState<ToolMode>("erase");
  const [brushSize, setBrushSize] = useState(36);
  const [brushSoft, setBrushSoft] = useState(30);
  const [tolerance, setTolerance] = useState(34);

  // Background state
  const [bgMode, setBgMode] = useState<BgMode>("transparent");
  const [bgColor, setBgColor] = useState("#ffffff");
  const [bgGrad, setBgGrad] = useState<[string, string]>(["#4f46e5", "#0ea5e9"]);
  const [bgBlur, setBgBlur] = useState(14);

  // Refine state
  const [cleanup, setCleanup] = useState(18);
  const [shift, setShift] = useState(0);
  const [feather, setFeather] = useState(0);
  const [defringe, setDefringe] = useState(35);
  const [viewMode, setViewMode] = useState<ViewMode>("normal");

  // Video UI state
  const [vidQuality, setVidQuality] = useState<VidFpsPreset>("fps60");
  const [vidFrameIdx, setVidFrameIdx] = useState(0);
  const [vidFrameCount, setVidFrameCount] = useState(0);
  const [vidPlaying, setVidPlaying] = useState(false);

  // Uploaded file metadata (preserve original extension on export)
  const [uploadExt, setUploadExt] = useState<ExportFmt>("png");
  const uploadExtRef = useRef<ExportFmt>("png");
  const uploadBaseNameRef = useRef<string>("smartcut");

  // DOM refs
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mainCanvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const brushCursorRef = useRef<HTMLDivElement>(null);
  const sourceVideoRef = useRef<HTMLVideoElement>(null);

  // Mutable working refs (exact parity with SmartCutApp class state)
  const sourceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<RMBGEngine | null>(null);
  const mediaTypeRef = useRef<"image" | "video" | null>(null);
  const sizeRef = useRef({ w: 0, h: 0 });
  const [imageDims, setImageDims] = useState({ w: 0, h: 0 });
  const aiRawMaskRef = useRef<Uint8ClampedArray | null>(null);
  const currentMaskRef = useRef<Uint8ClampedArray | null>(null);
  const undoStackRef = useRef<Uint8ClampedArray[]>([]);
  const redoStackRef = useRef<Uint8ClampedArray[]>([]);
  const maxHistory = 30;

  const refineRef = useRef({ cleanup: 18, shift: 0, feather: 0, defringe: 35 });
  const bgRef = useRef<{
    mode: BgMode;
    color: string;
    grad: [string, string];
    blur: number;
    image: HTMLImageElement | null;
  }>({
    mode: "transparent",
    color: "#ffffff",
    grad: ["#4f46e5", "#0ea5e9"],
    blur: 14,
    image: null,
  });
  const viewModeRef = useRef<ViewMode>("normal");
  const compareOnRef = useRef(false);
  const splitRatioRef = useRef(0.5);
  const holdOriginalRef = useRef(false);
  const activeToolRef = useRef<ToolMode>("erase");
  const brushSizeRef = useRef(36);
  const brushSoftRef = useRef(30);
  const toleranceRef = useRef(34);

  const zoomRef = useRef(1);
  const panRef = useRef({ x: 0, y: 0 });
  const spaceDownRef = useRef(false);
  const isPanningRef = useRef(false);
  const panStartRef = useRef({ x: 0, y: 0 });
  const isDrawingRef = useRef(false);
  const dragSplitRef = useRef(false);

  const videoFramesRef = useRef<VideoFrameItem[]>([]);
  const videoFpsRef = useRef(60);
  const curFrameIdxRef = useRef(0);
  const vidPlayingRef = useRef(false);
  const cancelVideoRef = useRef(false);
  const vidQualityRef = useRef<VidFpsPreset>("fps60");

  // Keep refs synced with state
  useEffect(() => { refineRef.current = { cleanup, shift, feather, defringe }; }, [cleanup, shift, feather, defringe]);
  useEffect(() => { bgRef.current = { ...bgRef.current, mode: bgMode, color: bgColor, grad: bgGrad, blur: bgBlur }; }, [bgMode, bgColor, bgGrad, bgBlur]);
  useEffect(() => { viewModeRef.current = viewMode; }, [viewMode]);
  useEffect(() => { compareOnRef.current = compareOn; }, [compareOn]);
  useEffect(() => { splitRatioRef.current = splitRatio; }, [splitRatio]);
  useEffect(() => { activeToolRef.current = activeTool; }, [activeTool]);
  useEffect(() => { brushSizeRef.current = brushSize; }, [brushSize]);
  useEffect(() => { brushSoftRef.current = brushSoft; }, [brushSoft]);
  useEffect(() => { toleranceRef.current = tolerance; }, [tolerance]);
  useEffect(() => { vidQualityRef.current = vidQuality; }, [vidQuality]);

  const toast = useCallback((msg: string, type: ToastType = "info") => {
    const id = ++toastIdRef.current;
    setToasts((prev) => [...prev, { id, msg, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3000);
  }, []);

  const showProgress = useCallback(
    (title: string, sub: string, pct: number, cancellable = false) => {
      setProgress({
        open: true,
        title,
        sub,
        pct: Math.max(4, Math.min(100, pct)),
        cancellable,
      });
    },
    []
  );

  const hideProgress = useCallback(() => {
    setProgress((p) => ({ ...p, open: false }));
  }, []);

  const getSourceCanvas = useCallback(() => {
    if (!sourceCanvasRef.current) {
      sourceCanvasRef.current = document.createElement("canvas");
    }
    return sourceCanvasRef.current;
  }, []);

  const getEngine = useCallback(() => {
    if (!engineRef.current) {
      engineRef.current = new RMBGEngine(
        (t, s, p) => showProgress(t, s, p, false),
        toast,
        setEngineBadge
      );
    }
    return engineRef.current;
  }, [showProgress, toast]);

  const updateHistoryButtons = useCallback(() => {
    setCanUndo(undoStackRef.current.length > 0);
    setCanRedo(redoStackRef.current.length > 0);
  }, []);

  const syncCurrentVideoFrameMask = useCallback(() => {
    if (
      mediaTypeRef.current === "video" &&
      currentMaskRef.current &&
      videoFramesRef.current[curFrameIdxRef.current]
    ) {
      videoFramesRef.current[curFrameIdxRef.current].mask = new Uint8ClampedArray(
        currentMaskRef.current
      );
    }
  }, []);

  const drawBackground = useCallback(
    (ctx: CanvasRenderingContext2D, w: number, h: number) => {
      const bg = bgRef.current;
      const srcCanvas = getSourceCanvas();
      if (bg.mode === "transparent") return;
      if (bg.mode === "solid") {
        ctx.fillStyle = bg.color;
        ctx.fillRect(0, 0, w, h);
      } else if (bg.mode === "gradient") {
        const g = ctx.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, bg.grad[0]);
        g.addColorStop(1, bg.grad[1]);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      } else if (bg.mode === "blur") {
        ctx.save();
        ctx.filter = `blur(${bg.blur}px)`;
        ctx.drawImage(srcCanvas, 0, 0);
        ctx.restore();
      } else if (bg.mode === "image" && bg.image) {
        ctx.drawImage(bg.image, 0, 0, w, h);
      }
    },
    [getSourceCanvas]
  );

  const renderCanvas = useCallback(() => {
    const mainCanvas = mainCanvasRef.current;
    const { w, h } = sizeRef.current;
    const curMask = currentMaskRef.current;
    if (!mainCanvas || !w || !curMask) return;

    const ctx = mainCanvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    const srcCanvas = getSourceCanvas();
    const srcCtx = srcCanvas.getContext("2d", { willReadFrequently: true });
    if (!srcCtx) return;

    ctx.clearRect(0, 0, w, h);

    if (holdOriginalRef.current) {
      ctx.drawImage(srcCanvas, 0, 0);
      return;
    }

    const mask = MaskPostProcessor.apply(curMask, w, h, refineRef.current);

    if (viewModeRef.current === "bw") {
      const out = ctx.createImageData(w, h);
      for (let i = 0; i < mask.length; i++) {
        const v = mask[i];
        const p = i * 4;
        out.data[p] = v;
        out.data[p + 1] = v;
        out.data[p + 2] = v;
        out.data[p + 3] = 255;
      }
      ctx.putImageData(out, 0, 0);
      return;
    }

    if (viewModeRef.current === "red") {
      ctx.drawImage(srcCanvas, 0, 0);
      const ov = ctx.createImageData(w, h);
      for (let i = 0; i < mask.length; i++) {
        const p = i * 4;
        ov.data[p] = 239;
        ov.data[p + 1] = 68;
        ov.data[p + 2] = 68;
        ov.data[p + 3] = Math.round((255 - mask[i]) * 0.6);
      }
      const tmp = document.createElement("canvas");
      tmp.width = w;
      tmp.height = h;
      tmp.getContext("2d")?.putImageData(ov, 0, 0);
      ctx.drawImage(tmp, 0, 0);
      return;
    }

    if (viewModeRef.current === "darkbg") {
      // Dark background + crisp white/translucent subject cutout
      ctx.fillStyle = "#0b0d12";
      ctx.fillRect(0, 0, w, h);
      const out = ctx.createImageData(w, h);
      const srcData = srcCtx.getImageData(0, 0, w, h).data;
      for (let i = 0; i < mask.length; i++) {
        const a = mask[i];
        const p = i * 4;
        if (a > 0) {
          const alphaNorm = a / 255;
          // Blend slightly white subject silhouette with faint original detail on dark bg
          out.data[p] = Math.round(255 * 0.78 + srcData[p] * 0.22);
          out.data[p + 1] = Math.round(255 * 0.78 + srcData[p + 1] * 0.22);
          out.data[p + 2] = Math.round(255 * 0.78 + srcData[p + 2] * 0.22);
          out.data[p + 3] = Math.round(255 * alphaNorm);
        } else {
          out.data[p] = 11;
          out.data[p + 1] = 13;
          out.data[p + 2] = 18;
          out.data[p + 3] = 255;
        }
      }
      const tmp = document.createElement("canvas");
      tmp.width = w;
      tmp.height = h;
      tmp.getContext("2d")?.putImageData(out, 0, 0);
      ctx.drawImage(tmp, 0, 0);
      return;
    }

    // While actively brushing with Erase or Restore, show darkish original underneath for easy comparison
    const showBrushGuide =
      isDrawingRef.current &&
      (activeToolRef.current === "erase" || activeToolRef.current === "restore");
    if (showBrushGuide) {
      ctx.drawImage(srcCanvas, 0, 0);
      ctx.fillStyle = "rgba(10, 12, 16, 0.62)";
      ctx.fillRect(0, 0, w, h);
    } else {
      drawBackground(ctx, w, h);
    }

    const fgData = srcCtx.getImageData(0, 0, w, h);
    MaskPostProcessor.defringe(fgData.data, mask, refineRef.current.defringe);
    for (let i = 0; i < mask.length; i++) fgData.data[i * 4 + 3] = mask[i];

    const fgCanvas = document.createElement("canvas");
    fgCanvas.width = w;
    fgCanvas.height = h;
    fgCanvas.getContext("2d")?.putImageData(fgData, 0, 0);
    ctx.drawImage(fgCanvas, 0, 0);

    if (compareOnRef.current) {
      const splitX = Math.round(w * splitRatioRef.current);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, splitX, h);
      ctx.clip();
      ctx.drawImage(srcCanvas, 0, 0);
      ctx.restore();
    }
  }, [drawBackground, getSourceCanvas]);

  // Re-render when reactive visual options change
  useEffect(() => {
    if (screen === "workspace" && currentMaskRef.current) {
      renderCanvas();
    }
  }, [bgMode, bgColor, bgGrad, bgBlur, cleanup, shift, feather, defringe, viewMode, compareOn, splitRatio, screen, renderCanvas]);

  const updateTransform = useCallback(() => {
    const { w, h } = sizeRef.current;
    if (stageRef.current) {
      if (w > 0 && h > 0) {
        stageRef.current.style.width = `${w}px`;
        stageRef.current.style.height = `${h}px`;
      }
      stageRef.current.style.transform = `translate(${panRef.current.x}px, ${panRef.current.y}px) scale(${zoomRef.current})`;
    }
    if (mainCanvasRef.current && w > 0 && h > 0) {
      mainCanvasRef.current.style.width = `${w}px`;
      mainCanvasRef.current.style.height = `${h}px`;
    }
    setZoomPct(Math.round(zoomRef.current * 100));
  }, []);

  const fitToScreen = useCallback(() => {
    const { w, h } = sizeRef.current;
    const viewport = viewportRef.current;
    if (!w || !h || !viewport) return;
    const rect = viewport.getBoundingClientRect();
    if (rect.width < 20 || rect.height < 20) return;
    const scale = Math.min((rect.width - 32) / w, (rect.height - 32) / h, 1);
    zoomRef.current = Math.max(0.05, Math.min(4, scale));
    panRef.current = { x: 0, y: 0 };
    updateTransform();
  }, [updateTransform]);

  const setExactSize = useCallback(() => {
    if (!sizeRef.current.w || !sizeRef.current.h) return;
    zoomRef.current = 1;
    panRef.current = { x: 0, y: 0 };
    updateTransform();
  }, [updateTransform]);

  // Auto-fit when entering workspace or when viewport resizes so no part of any image is ever hidden
  useEffect(() => {
    if (screen !== "workspace") return;
    const id = window.requestAnimationFrame(() => fitToScreen());
    const viewport = viewportRef.current;
    if (!viewport || typeof ResizeObserver === "undefined") {
      return () => window.cancelAnimationFrame(id);
    }
    const ro = new ResizeObserver(() => fitToScreen());
    ro.observe(viewport);
    return () => {
      window.cancelAnimationFrame(id);
      ro.disconnect();
    };
  }, [screen, fitToScreen]);

  const pushHistory = useCallback(() => {
    if (!currentMaskRef.current) return;
    undoStackRef.current.push(new Uint8ClampedArray(currentMaskRef.current));
    if (undoStackRef.current.length > maxHistory) undoStackRef.current.shift();
    redoStackRef.current = [];
    updateHistoryButtons();
  }, [updateHistoryButtons]);

  const undo = useCallback(() => {
    if (!undoStackRef.current.length || !currentMaskRef.current) return;
    redoStackRef.current.push(new Uint8ClampedArray(currentMaskRef.current));
    currentMaskRef.current = undoStackRef.current.pop()!;
    syncCurrentVideoFrameMask();
    updateHistoryButtons();
    renderCanvas();
  }, [syncCurrentVideoFrameMask, updateHistoryButtons, renderCanvas]);

  const redo = useCallback(() => {
    if (!redoStackRef.current.length || !currentMaskRef.current) return;
    undoStackRef.current.push(new Uint8ClampedArray(currentMaskRef.current));
    currentMaskRef.current = redoStackRef.current.pop()!;
    syncCurrentVideoFrameMask();
    updateHistoryButtons();
    renderCanvas();
  }, [syncCurrentVideoFrameMask, updateHistoryButtons, renderCanvas]);

  const showVideoFrame = useCallback(
    (idx: number) => {
      const frames = videoFramesRef.current;
      if (!frames.length) return;
      const clamped = Math.max(0, Math.min(frames.length - 1, idx));
      curFrameIdxRef.current = clamped;
      const frame = frames[clamped];
      const srcCtx = getSourceCanvas().getContext("2d", { willReadFrequently: true });
      srcCtx?.putImageData(frame.imageData, 0, 0);
      currentMaskRef.current = new Uint8ClampedArray(frame.mask);
      aiRawMaskRef.current = new Uint8ClampedArray(frame.mask);
      setVidFrameIdx(clamped);
      renderCanvas();
    },
    [getSourceCanvas, renderCanvas]
  );

  const processImageElement = useCallback(
    async (img: HTMLImageElement | HTMLCanvasElement) => {
      mediaTypeRef.current = "image";
      setMediaType("image");
      const w = img instanceof HTMLImageElement ? img.naturalWidth || img.width : img.width;
      const h = img instanceof HTMLImageElement ? img.naturalHeight || img.height : img.height;
      sizeRef.current = { w, h };
      setImageDims({ w, h });

      const srcCanvas = getSourceCanvas();
      srcCanvas.width = w;
      srcCanvas.height = h;
      srcCanvas.getContext("2d", { willReadFrequently: true })?.drawImage(img, 0, 0, w, h);

      undoStackRef.current = [];
      redoStackRef.current = [];
      updateHistoryButtons();
      setVidFrameCount(0);
      setVidFrameIdx(0);
      compareOnRef.current = false;
      setCompareOn(false);
      setScreen("workspace");

      requestAnimationFrame(async () => {
        if (mainCanvasRef.current) {
          mainCanvasRef.current.width = w;
          mainCanvasRef.current.height = h;
          mainCanvasRef.current.style.width = `${w}px`;
          mainCanvasRef.current.style.height = `${h}px`;
          mainCanvasRef.current.getContext("2d")?.drawImage(srcCanvas, 0, 0);
        }
        if (stageRef.current) {
          stageRef.current.style.width = `${w}px`;
          stageRef.current.style.height = `${h}px`;
        }
        fitToScreen();
        requestAnimationFrame(() => fitToScreen());
        try {
          showProgress(
            "Detecting subject & removing background…",
            "Running high-resolution BRIA RMBG-1.4 (1024×1024)…",
            88
          );
          const mask = await getEngine().segmentCanvas(srcCanvas);
          aiRawMaskRef.current = new Uint8ClampedArray(mask);
          currentMaskRef.current = new Uint8ClampedArray(mask);
          renderCanvas();
          toast("Background removed cleanly!", "success");
        } catch (err: any) {
          console.error(err);
          toast(`AI Error: ${err?.message || err}`, "error");
        } finally {
          hideProgress();
        }
      });
    },
    [fitToScreen, getEngine, getSourceCanvas, hideProgress, renderCanvas, showProgress, toast, updateHistoryButtons]
  );

  const processVideoFrames = useCallback(async () => {
    const video = sourceVideoRef.current;
    if (!video) return;
    cancelVideoRef.current = false;
    vidPlayingRef.current = false;
    setVidPlaying(false);
    videoFramesRef.current = [];

    const fpsMap: Record<VidFpsPreset, number> = {
      fps60: 60,
      fps30: 30,
      fps24: 24,
      fps12: 12,
    };
    const fps = fpsMap[vidQualityRef.current] ?? 60;
    videoFpsRef.current = fps;
    const maxDuration = Math.min(video.duration, 10);
    const total = Math.max(1, Math.floor(maxDuration * fps));
    const srcCanvas = getSourceCanvas();
    const srcCtx = srcCanvas.getContext("2d", { willReadFrequently: true });
    if (!srcCtx) return;

    try {
      const engine = getEngine();
      await engine.load();
      let prevMask: Uint8ClampedArray | null = null;
      const emaBeta = 0.68;

      for (let f = 0; f < total; f++) {
        if (cancelVideoRef.current) break;
        video.currentTime = f / fps;
        await new Promise((res) => {
          video.onseeked = res;
        });
        srcCtx.drawImage(video, 0, 0, sizeRef.current.w, sizeRef.current.h);
        const frameImg = srcCtx.getImageData(0, 0, sizeRef.current.w, sizeRef.current.h);

        const pct = Math.round(((f + 1) / total) * 100);
        showProgress(
          `Processing Video Frame ${f + 1} / ${total} (${fps} fps)`,
          "Applying RMBG-1.4 + Temporal Smoothing…",
          pct,
          true
        );

        const mask = await engine.segmentCanvas(srcCanvas);
        if (prevMask) {
          for (let i = 0; i < mask.length; i++) {
            mask[i] = Math.round(emaBeta * mask[i] + (1 - emaBeta) * prevMask[i]);
          }
        }
        prevMask = mask;
        videoFramesRef.current.push({ imageData: frameImg, mask });
      }

      if (videoFramesRef.current.length > 0) {
        setVidFrameCount(videoFramesRef.current.length);
        showVideoFrame(0);
        toast(`Processed ${videoFramesRef.current.length} frames at ${fps} fps!`, "success");
      }
    } catch (err: any) {
      console.error(err);
      toast(`Video AI Error: ${err?.message || err}`, "error");
    } finally {
      hideProgress();
    }
  }, [getEngine, getSourceCanvas, hideProgress, showProgress, showVideoFrame, toast]);

  const loadVideoFile = useCallback(
    async (file: File) => {
      const video = sourceVideoRef.current;
      if (!video) return;
      mediaTypeRef.current = "video";
      setMediaType("video");
      video.src = URL.createObjectURL(file);
      video.load();
      await new Promise((res, rej) => {
        video.onloadedmetadata = res;
        video.onerror = rej;
      });

      const maxDim = 960;
      const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
      const w = Math.round(video.videoWidth * scale);
      const h = Math.round(video.videoHeight * scale);
      sizeRef.current = { w, h };
      setImageDims({ w, h });

      const srcCanvas = getSourceCanvas();
      srcCanvas.width = w;
      srcCanvas.height = h;

      compareOnRef.current = false;
      setCompareOn(false);
      setScreen("workspace");
      requestAnimationFrame(async () => {
        if (mainCanvasRef.current) {
          mainCanvasRef.current.width = w;
          mainCanvasRef.current.height = h;
          mainCanvasRef.current.style.width = `${w}px`;
          mainCanvasRef.current.style.height = `${h}px`;
        }
        if (stageRef.current) {
          stageRef.current.style.width = `${w}px`;
          stageRef.current.style.height = `${h}px`;
        }
        fitToScreen();
        requestAnimationFrame(() => fitToScreen());
        await processVideoFrames();
      });
    },
    [fitToScreen, getSourceCanvas, processVideoFrames]
  );

  const handleFile = useCallback(
    async (file: File | null | undefined) => {
      if (!file) return;
      const parts = file.name.split(".");
      const rawExt = (parts.length > 1 ? parts.pop() || "" : "").toLowerCase();
      const baseName = parts.join(".") || "smartcut";
      uploadBaseNameRef.current = baseName;

      if (file.type.startsWith("video/")) {
        const ext: ExportFmt = rawExt === "mp4" || file.type.includes("mp4") ? "mp4" : "webm";
        uploadExtRef.current = ext;
        setUploadExt(ext);
        await loadVideoFile(file);
      } else if (file.type.startsWith("image/")) {
        const ext: ExportFmt =
          rawExt === "jpg"
            ? "jpg"
            : rawExt === "jpeg"
            ? "jpeg"
            : rawExt === "webp"
            ? "webp"
            : "png";
        uploadExtRef.current = ext;
        setUploadExt(ext);
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = async () => {
          URL.revokeObjectURL(url);
          await processImageElement(img);
        };
        img.onerror = () => toast("Could not decode image", "error");
        img.src = url;
      }
    },
    [loadVideoFile, processImageElement, toast]
  );

  const loadSample = useCallback(
    (type: "portrait" | "product") => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      const url =
        type === "portrait"
          ? "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=900&q=85"
          : "https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=900&q=85";
      img.onload = () => processImageElement(img);
      img.onerror = () => {
        const c = document.createElement("canvas");
        c.width = 800;
        c.height = 600;
        const ctx = c.getContext("2d");
        if (ctx) {
          const g = ctx.createLinearGradient(0, 0, 800, 600);
          g.addColorStop(0, "#0f172a");
          g.addColorStop(1, "#334155");
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, 800, 600);
          ctx.fillStyle = type === "portrait" ? "#f59e0b" : "#ef4444";
          ctx.beginPath();
          ctx.arc(400, 300, 150, 0, Math.PI * 2);
          ctx.fill();
        }
        processImageElement(c);
      };
      img.src = url;
    },
    [processImageElement]
  );

  const getCoords = useCallback((e: MouseEvent | React.MouseEvent) => {
    const canvas = mainCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
    return {
      x: ((e.clientX - rect.left) / rect.width) * sizeRef.current.w,
      y: ((e.clientY - rect.top) / rect.height) * sizeRef.current.h,
    };
  }, []);

  const paintBrush = useCallback((x: number, y: number) => {
    const mask = currentMaskRef.current;
    if (!mask) return;
    const { w, h } = sizeRef.current;
    const size = brushSizeRef.current;
    const soft = brushSoftRef.current / 100;
    const hardness = 1 - soft;
    const r = Math.max(2, Math.round(size / 2));
    const isRestore = activeToolRef.current === "restore";

    const x0 = Math.max(0, Math.floor(x - r));
    const x1 = Math.min(w - 1, Math.ceil(x + r));
    const y0 = Math.max(0, Math.floor(y - r));
    const y1 = Math.min(h - 1, Math.ceil(y + r));

    for (let py = y0; py <= y1; py++) {
      for (let px = x0; px <= x1; px++) {
        const dist = Math.hypot(px - x, py - y);
        if (dist > r) continue;
        const norm = dist / r;
        const str = norm <= hardness ? 1 : (1 - norm) / Math.max(0.01, 1 - hardness);
        const idx = py * w + px;
        if (isRestore) mask[idx] = Math.min(255, Math.round(mask[idx] + 255 * str));
        else mask[idx] = Math.max(0, Math.round(mask[idx] - 255 * str));
      }
    }
  }, []);

  const smartMagicClick = useCallback(
    (startX: number, startY: number, isRestore: boolean) => {
      const mask = currentMaskRef.current;
      if (!mask) return;
      const { w, h } = sizeRef.current;
      const sx = Math.round(startX);
      const sy = Math.round(startY);
      if (sx < 0 || sy < 0 || sx >= w || sy >= h) return;

      const srcCtx = getSourceCanvas().getContext("2d", { willReadFrequently: true });
      if (!srcCtx) return;

      pushHistory();
      const src = srcCtx.getImageData(0, 0, w, h).data;
      const tol = toleranceRef.current;
      const tolSq = tol * tol * 3;
      const edgeTolSq = tol * 0.7 * (tol * 0.7) * 3;

      const seedIdx = (sy * w + sx) * 4;
      const sr = src[seedIdx];
      const sg = src[seedIdx + 1];
      const sb = src[seedIdx + 2];

      const visited = new Uint8Array(w * h);
      const stack = [sx, sy];
      visited[sy * w + sx] = 1;
      const targetVal = isRestore ? 255 : 0;

      while (stack.length > 0) {
        const y = stack.pop()!;
        const x = stack.pop()!;
        const pos = y * w + x;
        mask[pos] = targetVal;

        const pIdx = pos * 4;
        const pr = src[pIdx];
        const pg = src[pIdx + 1];
        const pb = src[pIdx + 2];

        const neighbors = [
          [x + 1, y],
          [x - 1, y],
          [x, y + 1],
          [x, y - 1],
        ];
        for (const [nx, ny] of neighbors) {
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const nPos = ny * w + nx;
          if (visited[nPos]) continue;
          const nIdx = nPos * 4;
          const nr = src[nIdx];
          const ng = src[nIdx + 1];
          const nb = src[nIdx + 2];

          const dSeed = (nr - sr) ** 2 + (ng - sg) ** 2 + (nb - sb) ** 2;
          const dLocal = (nr - pr) ** 2 + (ng - pg) ** 2 + (nb - pb) ** 2;
          if (dSeed <= tolSq && dLocal <= edgeTolSq) {
            visited[nPos] = 1;
            stack.push(nx, ny);
          }
        }
      }
      syncCurrentVideoFrameMask();
      renderCanvas();
      toast(isRestore ? "Restored clicked region" : "Erased clicked background region", "info");
    },
    [getSourceCanvas, pushHistory, renderCanvas, syncCurrentVideoFrameMask, toast]
  );

  const exportVideoFile = useCallback(async (targetExt: "mp4" | "webm") => {
    const frames = videoFramesRef.current;
    const mainCanvas = mainCanvasRef.current;
    if (!frames.length || !mainCanvas) return;

    const prevView = viewModeRef.current;
    const prevCmp = compareOnRef.current;
    viewModeRef.current = "normal";
    compareOnRef.current = false;

    const fps = videoFpsRef.current;
    const stream = mainCanvas.captureStream(fps);

    // Pick native MP4 codec if requested & supported by browser, otherwise VP9/WebM
    let mime = "video/webm";
    let usedFallback = false;
    if (targetExt === "mp4") {
      if (MediaRecorder.isTypeSupported("video/mp4;codecs=avc1")) {
        mime = "video/mp4;codecs=avc1";
      } else if (MediaRecorder.isTypeSupported("video/mp4")) {
        mime = "video/mp4";
      } else {
        usedFallback = true;
        mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
          ? "video/webm;codecs=vp9"
          : "video/webm";
      }
    } else {
      mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
        ? "video/webm;codecs=vp9"
        : "video/webm";
    }

    const rec = new MediaRecorder(stream, {
      mimeType: mime,
      videoBitsPerSecond: fps >= 50 ? 14000000 : 8000000,
    });
    const chunks: BlobPart[] = [];
    rec.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    rec.start();

    const frameIntervalMs = 1000 / fps;
    const startTime = performance.now();
    for (let i = 0; i < frames.length; i++) {
      showVideoFrame(i);
      showProgress(
        `Exporting ${targetExt.toUpperCase()} (${i + 1}/${frames.length})`,
        `Encoding at ${fps} fps…`,
        Math.round(((i + 1) / frames.length) * 100)
      );
      const nextTime = startTime + (i + 1) * frameIntervalMs;
      const wait = Math.max(0, nextTime - performance.now());
      await new Promise((r) => setTimeout(r, wait));
    }

    rec.stop();
    await new Promise((res) => {
      rec.onstop = res;
    });
    hideProgress();

    const blob = new Blob(chunks, { type: mime });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${uploadBaseNameRef.current}_cutout.${targetExt}`;
    a.click();

    viewModeRef.current = prevView;
    compareOnRef.current = prevCmp;
    renderCanvas();
    if (usedFallback) {
      toast(
        `Saved as .mp4 at ${fps} fps (browser encoded via WebM stream — native MP4 codec not supported here)`,
        "warn"
      );
    } else {
      toast(`Exported .${targetExt.toUpperCase()} video at ${fps} fps!`, "success");
    }
  }, [hideProgress, renderCanvas, showProgress, showVideoFrame, toast]);

  const exportMedia = useCallback(
    async (fmt: ExportFmt) => {
      if ((fmt === "webm" || fmt === "mp4") && mediaTypeRef.current === "video") {
        await exportVideoFile(fmt);
        return;
      }
      const mainCanvas = mainCanvasRef.current;
      if (!mainCanvas) return;

      const { w, h } = sizeRef.current;
      if (w > 0 && h > 0 && (mainCanvas.width !== w || mainCanvas.height !== h)) {
        mainCanvas.width = w;
        mainCanvas.height = h;
      }

      const prevView = viewModeRef.current;
      const prevCmp = compareOnRef.current;
      viewModeRef.current = "normal";
      compareOnRef.current = false;
      renderCanvas();

      const mime =
        fmt === "jpg" || fmt === "jpeg"
          ? "image/jpeg"
          : fmt === "webp"
          ? "image/webp"
          : "image/png";
      const link = document.createElement("a");
      link.download = `${uploadBaseNameRef.current}_cutout.${fmt}`;
      link.href = mainCanvas.toDataURL(mime, 0.96);
      link.click();

      viewModeRef.current = prevView;
      compareOnRef.current = prevCmp;
      renderCanvas();
      toast(`Downloaded .${fmt.toUpperCase()} (${sizeRef.current.w}×${sizeRef.current.h})`, "success");
    },
    [exportVideoFile, renderCanvas, toast]
  );

  const resetAllEdits = useCallback(() => {
    if (aiRawMaskRef.current && currentMaskRef.current) {
      pushHistory();
      currentMaskRef.current = new Uint8ClampedArray(aiRawMaskRef.current);
      syncCurrentVideoFrameMask();
    }
    bgRef.current = {
      mode: "transparent",
      color: "#ffffff",
      grad: ["#4f46e5", "#0ea5e9"],
      blur: 14,
      image: null,
    };
    setBgMode("transparent");
    setBgColor("#ffffff");
    setBgGrad(["#4f46e5", "#0ea5e9"]);
    setBgBlur(14);
    refineRef.current = { cleanup: 18, shift: 0, feather: 0, defringe: 35 };
    setCleanup(18);
    setShift(0);
    setFeather(0);
    setDefringe(35);
    viewModeRef.current = "normal";
    setViewMode("normal");
    compareOnRef.current = false;
    setCompareOn(false);
    fitToScreen();
    renderCanvas();
    toast("All mask, background, and refine edits reset to default", "info");
  }, [fitToScreen, pushHistory, renderCanvas, syncCurrentVideoFrameMask, toast]);

  // Global window events: paste, mousemove, mouseup, keyboard shortcuts
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const item = Array.from(e.clipboardData?.items || []).find((i) =>
        i.type.startsWith("image/")
      );
      if (item) handleFile(item.getAsFile());
    };

    const onMouseMove = (e: MouseEvent) => {
      if (dragSplitRef.current && mainCanvasRef.current) {
        const rect = mainCanvasRef.current.getBoundingClientRect();
        const ratio = Math.max(0.05, Math.min(0.95, (e.clientX - rect.left) / rect.width));
        splitRatioRef.current = ratio;
        setSplitRatio(ratio);
        renderCanvas();
        return;
      }

      if (isPanningRef.current) {
        panRef.current = {
          x: e.clientX - panStartRef.current.x,
          y: e.clientY - panStartRef.current.y,
        };
        updateTransform();
        return;
      }

      const cursor = brushCursorRef.current;
      const vp = viewportRef.current;
      const isBrushTool =
        (activeToolRef.current === "erase" || activeToolRef.current === "restore") &&
        currentMaskRef.current &&
        !spaceDownRef.current;
      if (cursor && vp && isBrushTool) {
        const vpRect = vp.getBoundingClientRect();
        const inside =
          e.clientX >= vpRect.left &&
          e.clientX <= vpRect.right &&
          e.clientY >= vpRect.top &&
          e.clientY <= vpRect.bottom;
        if (inside) {
          const sz = Math.max(6, brushSizeRef.current * zoomRef.current);
          cursor.style.display = "block";
          cursor.style.width = `${sz}px`;
          cursor.style.height = `${sz}px`;
          cursor.style.left = `${e.clientX - vpRect.left - sz / 2}px`;
          cursor.style.top = `${e.clientY - vpRect.top - sz / 2}px`;
          if (stageRef.current) stageRef.current.style.cursor = "none";
        } else {
          cursor.style.display = "none";
          if (stageRef.current) stageRef.current.style.cursor = "default";
        }
      } else if (cursor) {
        cursor.style.display = "none";
      }

      if (!isDrawingRef.current) return;
      const pt = getCoords(e);
      paintBrush(pt.x, pt.y);
      renderCanvas();
    };

    const onMouseUp = () => {
      dragSplitRef.current = false;
      if (isDrawingRef.current) {
        isDrawingRef.current = false;
        syncCurrentVideoFrameMask();
        renderCanvas(); // Snap back from darkish brush-compare guide to clean cutout
      }
      if (isPanningRef.current) {
        isPanningRef.current = false;
        if (stageRef.current) {
          stageRef.current.style.cursor = activeToolRef.current.startsWith("smart")
            ? "crosshair"
            : "none";
        }
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        spaceDownRef.current = true;
        if (stageRef.current) stageRef.current.style.cursor = "grab";
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        undo();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        spaceDownRef.current = false;
        if (stageRef.current) {
          stageRef.current.style.cursor = activeToolRef.current.startsWith("smart")
            ? "crosshair"
            : "none";
        }
      }
    };

    const onWindowClick = () => setDlMenuOpen(false);

    window.addEventListener("paste", onPaste);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("click", onWindowClick);

    return () => {
      window.removeEventListener("paste", onPaste);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("click", onWindowClick);
    };
  }, [getCoords, handleFile, paintBrush, redo, renderCanvas, syncCurrentVideoFrameMask, undo, updateTransform]);

  // Video playback loop
  useEffect(() => {
    vidPlayingRef.current = vidPlaying;
    if (!vidPlaying || !videoFramesRef.current.length) return;
    let raf = 0;
    let timer = 0;
    const loop = () => {
      if (!vidPlayingRef.current) return;
      showVideoFrame((curFrameIdxRef.current + 1) % videoFramesRef.current.length);
      timer = window.setTimeout(() => {
        raf = requestAnimationFrame(loop);
      }, 1000 / videoFpsRef.current);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
  }, [vidPlaying, showVideoFrame]);

  const handleStageMouseDown = (e: React.MouseEvent) => {
    if (!currentMaskRef.current) return;
    // Right-click hold (button 2), Middle-click (button 1), or Space + drag -> Pan/move zoomed image
    if (spaceDownRef.current || e.button === 1 || e.button === 2) {
      e.preventDefault();
      isPanningRef.current = true;
      panStartRef.current = { x: e.clientX - panRef.current.x, y: e.clientY - panRef.current.y };
      if (stageRef.current) stageRef.current.style.cursor = "grabbing";
      return;
    }
    if (e.button !== 0) return;
    const pt = getCoords(e);
    if (activeToolRef.current === "smartErase" || activeToolRef.current === "smartRestore") {
      smartMagicClick(pt.x, pt.y, activeToolRef.current === "smartRestore");
      return;
    }
    pushHistory();
    isDrawingRef.current = true;
    paintBrush(pt.x, pt.y);
    renderCanvas();
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (!sizeRef.current.w) return;
    e.preventDefault();
    zoomRef.current = Math.max(0.05, Math.min(5, zoomRef.current * (e.deltaY < 0 ? 1.12 : 0.89)));
    updateTransform();
  };

  const checkerboardStyle: React.CSSProperties = {
    backgroundColor: "#ffffff",
    backgroundImage:
      "linear-gradient(45deg, #e5e7eb 25%, transparent 25%), linear-gradient(-45deg, #e5e7eb 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e5e7eb 75%), linear-gradient(-45deg, transparent 75%, #e5e7eb 75%)",
    backgroundSize: "16px 16px",
    backgroundPosition: "0 0, 0 8px, 8px -8px, -8px 0",
  };

  return (
    <div className="space-y-4 bx-enter select-none">
      {/* Hidden File Input & Video Source */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.[0]) handleFile(e.target.files[0]);
          e.target.value = "";
        }}
      />
      <video ref={sourceVideoRef} className="hidden" playsInline muted crossOrigin="anonymous" />

      {/* Brush Cursor Preview moved inside viewport below to prevent transform offset */}

      {/* ==================== STEP 1: UPLOAD SCREEN (OM WORLD UI) ==================== */}
      {screen === "upload" && (
        <div className="bx-panel p-5 sm:p-8 flex flex-col items-center">
          {/* Header Row */}
          <div className="w-full flex items-center justify-between gap-3 flex-wrap mb-8">
            <div className="flex items-center gap-3">
              {onBack && (
                <button
                  type="button"
                  onClick={onBack}
                  className="bx-btn-light rounded-xl px-3 py-1.5 text-[12px] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Back
                </button>
              )}
              <div className="h-10 w-10 rounded-2xl bg-[#222426] text-white flex items-center justify-center shadow-sm">
                <Scissors className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-[18px] font-semibold text-[#111315] leading-tight">
                  SmartCut AI <span className="text-[#5C6360] font-normal">Studio</span>
                </h2>
                <p className="text-[11px] text-[#7D8480]">
                  Remove Image &amp; Video Backgrounds Locally
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold bg-[#DCFCE7] text-[#15803D]">
              <span className="w-2 h-2 rounded-full bg-[#16A34A]" />
              100% Local AI (RMBG-1.4)
            </span>
          </div>

          {/* Hero */}
          <div className="text-center max-w-xl mb-7">
            <h1 className="text-[28px] sm:text-[34px] font-bold tracking-tight text-[#111315] mb-2">
              Remove Image &amp; Video Backgrounds
            </h1>
            <p className="text-[13px] sm:text-[14px] text-[#5C6360]">
              100% automatic, high-precision cutout powered by{" "}
              <strong className="text-[#111315]">BRIA RMBG-1.4</strong> right inside your browser.
            </p>
          </div>

          {/* Drop Zone */}
          <div
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              if (e.dataTransfer.files?.[0]) handleFile(e.dataTransfer.files[0]);
            }}
            className={`w-full max-w-lg bx-subcard p-8 sm:p-10 text-center border-2 border-dashed cursor-pointer transition-all ${
              dragOver
                ? "border-[#222426] bg-white scale-[1.01]"
                : "border-black/15 hover:border-[#222426]/60"
            }`}
          >
            <div className="w-16 h-16 mx-auto mb-5 rounded-2xl bg-[#ECF0EC] flex items-center justify-center text-[#111315]">
              <Upload className="w-7 h-7" />
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                fileInputRef.current?.click();
              }}
              className="bx-btn-dark px-7 py-3 rounded-full text-[14px] font-semibold cursor-pointer inline-flex items-center gap-2"
            >
              <Upload className="w-4 h-4" />
              Upload Image or Video
            </button>
            <p className="mt-4 text-[12px] text-[#5C6360]">
              or drop a file here, or paste with{" "}
              <kbd className="px-1.5 py-0.5 rounded bg-[#ECF0EC] border border-black/10 text-[11px] font-mono text-[#111315]">
                Ctrl+V
              </kbd>
            </p>
            <p className="mt-1.5 text-[11px] text-[#7D8480]">JPG, PNG, WEBP, MP4, WebM</p>
          </div>

          {/* Samples */}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2 text-[12px]">
            <span className="text-[#7D8480]">No image handy? Try a sample:</span>
            <button
              type="button"
              onClick={() => loadSample("portrait")}
              className="bx-btn-light px-3.5 py-1.5 rounded-full font-medium cursor-pointer"
            >
              Portrait Sample
            </button>
            <button
              type="button"
              onClick={() => loadSample("product")}
              className="bx-btn-light px-3.5 py-1.5 rounded-full font-medium cursor-pointer"
            >
              Product / Object Sample
            </button>
          </div>

          {/* Privacy Footer */}
          <div className="mt-7 flex items-center gap-1.5 text-[11px] text-[#7D8480]">
            <Lock className="w-3.5 h-3.5 text-[#15803D]" />
            <span>100% Local AI (RMBG-1.4) — Nothing is uploaded to any server.</span>
          </div>
        </div>
      )}

      {/* ==================== STEP 2 & 3: WORKSPACE (OM WORLD UI) ==================== */}
      {screen === "workspace" && (
        <div className="bx-panel overflow-hidden flex flex-col min-h-[76vh]">
          {/* TOP BAR */}
          <div className="px-3 sm:px-4 py-2.5 border-b border-black/[0.06] bg-white/60 flex items-center justify-between gap-2 flex-wrap">
            {/* Left: New Upload + Undo / Redo */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  vidPlayingRef.current = false;
                  setVidPlaying(false);
                  setScreen("upload");
                }}
                className="bx-btn-light rounded-xl px-3 py-1.5 text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">New Upload</span>
              </button>
              <div className="h-5 w-px bg-black/10 mx-0.5" />
              <button
                type="button"
                title="Undo (Ctrl+Z)"
                disabled={!canUndo}
                onClick={undo}
                className="p-2 rounded-xl hover:bg-black/5 disabled:opacity-35 cursor-pointer"
              >
                <Undo2 className="w-4 h-4 text-[#111315]" />
              </button>
              <button
                type="button"
                title="Redo (Ctrl+Y)"
                disabled={!canRedo}
                onClick={redo}
                className="p-2 rounded-xl hover:bg-black/5 disabled:opacity-35 cursor-pointer"
              >
                <Redo2 className="w-4 h-4 text-[#111315]" />
              </button>
            </div>

            {/* Center: Compare + Hold Original + Zoom */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setCompareOn((v) => !v)}
                className={`rounded-xl px-3 py-1.5 text-[12px] font-medium inline-flex items-center gap-1.5 border cursor-pointer transition ${
                  compareOn
                    ? "bg-[#222426] text-white border-[#222426]"
                    : "bg-white/80 text-[#111315] border-black/10 hover:bg-white"
                }`}
              >
                <Columns2 className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Compare</span>
              </button>
              <button
                type="button"
                title="Press & Hold to see Original"
                onMouseDown={() => {
                  holdOriginalRef.current = true;
                  renderCanvas();
                }}
                onMouseUp={() => {
                  holdOriginalRef.current = false;
                  renderCanvas();
                }}
                onMouseLeave={() => {
                  if (holdOriginalRef.current) {
                    holdOriginalRef.current = false;
                    renderCanvas();
                  }
                }}
                onTouchStart={(e) => {
                  e.preventDefault();
                  holdOriginalRef.current = true;
                  renderCanvas();
                }}
                onTouchEnd={() => {
                  holdOriginalRef.current = false;
                  renderCanvas();
                }}
                className="bx-btn-light rounded-xl px-2.5 py-1.5 text-[12px] font-medium cursor-pointer"
              >
                Hold Original
              </button>
              <div className="hidden sm:flex items-center bg-[#ECF0EC] rounded-xl p-0.5 text-[12px]">
                <button
                  type="button"
                  onClick={() => {
                    zoomRef.current = Math.max(0.05, zoomRef.current / 1.25);
                    updateTransform();
                  }}
                  className="px-2 py-1 rounded-lg hover:bg-white font-bold cursor-pointer"
                >
                  −
                </button>
                <span className="w-11 text-center font-medium tabular">{zoomPct}%</span>
                <button
                  type="button"
                  onClick={() => {
                    zoomRef.current = Math.min(5, zoomRef.current * 1.25);
                    updateTransform();
                  }}
                  className="px-2 py-1 rounded-lg hover:bg-white font-bold cursor-pointer"
                >
                  +
                </button>
                <button
                  type="button"
                  onClick={setExactSize}
                  title="View at exact 1:1 original pixel size"
                  className="px-2 py-1 rounded-lg hover:bg-white text-[#5C6360] cursor-pointer"
                >
                  1:1
                </button>
                <button
                  type="button"
                  onClick={fitToScreen}
                  className="px-2 py-1 rounded-lg hover:bg-white text-[#5C6360] cursor-pointer"
                >
                  Fit
                </button>
              </div>
              {imageDims.w > 0 && imageDims.h > 0 && (
                <span
                  title="Exact uploaded image pixel dimensions (preserved on canvas & export)"
                  className="hidden md:inline-flex items-center px-2.5 py-1 rounded-xl text-[11px] font-mono font-medium bg-[#ECF0EC] text-[#5C6360] tabular"
                >
                  {imageDims.w}×{imageDims.h}px
                </span>
              )}
            </div>

            {/* Right: Reset All + Engine Badge + Download Dropdown */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={resetAllEdits}
                title="Reset all mask, background & refine edits to default"
                className="bx-btn-light rounded-xl px-2.5 py-1.5 text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Reset All</span>
              </button>
              <span className="hidden lg:inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#DCFCE7] text-[#15803D]">
                {engineBadge}
              </span>
              <div className="relative flex items-center">
                <button
                  type="button"
                  onClick={() => exportMedia(uploadExt)}
                  className="bx-btn-dark flex items-center gap-1.5 pl-3.5 pr-2.5 py-1.5 rounded-l-full text-[12px] font-semibold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download {uploadExt.toUpperCase()}</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setDlMenuOpen((v) => !v);
                  }}
                  className="bg-[#222426] hover:bg-black text-white px-2 py-1.5 rounded-r-full border-l border-white/15 cursor-pointer"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
                {dlMenuOpen && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute right-0 top-10 w-52 rounded-2xl bg-white border border-black/10 shadow-xl p-1.5 z-50 text-[12px]"
                  >
                    <button
                      type="button"
                      onClick={() => { setDlMenuOpen(false); exportMedia("png"); }}
                      className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#ECF0EC] font-medium cursor-pointer"
                    >
                      PNG (Transparent)
                    </button>
                    <button
                      type="button"
                      onClick={() => { setDlMenuOpen(false); exportMedia("webp"); }}
                      className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#ECF0EC] font-medium cursor-pointer"
                    >
                      WebP (Transparent)
                    </button>
                    <button
                      type="button"
                      onClick={() => { setDlMenuOpen(false); exportMedia("jpg"); }}
                      className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#ECF0EC] font-medium cursor-pointer"
                    >
                      JPG (With Background)
                    </button>
                    {mediaType === "video" && (
                      <>
                        <button
                          type="button"
                          onClick={() => { setDlMenuOpen(false); exportMedia("mp4"); }}
                          className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#ECF0EC] font-semibold text-[#111315] cursor-pointer"
                        >
                          MP4 Video Export ({videoFpsRef.current} fps)
                        </button>
                        <button
                          type="button"
                          onClick={() => { setDlMenuOpen(false); exportMedia("webm"); }}
                          className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#ECF0EC] font-semibold text-[#15803D] cursor-pointer"
                        >
                          WebM Video Export ({videoFpsRef.current} fps)
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* MAIN WORKSPACE: CANVAS + 3-TAB RIGHT DOCK */}
          <div className="flex-1 flex flex-col lg:flex-row min-h-[540px]">
            {/* CENTER CANVAS VIEWPORT */}
            <div className="flex-1 flex flex-col min-w-0 relative">
              <div
                ref={viewportRef}
                onWheel={handleWheel}
                onContextMenu={(e) => e.preventDefault()}
                className="flex-1 relative overflow-hidden flex items-center justify-center bg-[#E4EAE6]/60 min-h-[420px]"
              >
                {/* Single aligned brush cursor (absolute inside viewportRef — zero transform offset) */}
                <div
                  ref={brushCursorRef}
                  className="absolute pointer-events-none rounded-full border-2 border-[#222426] z-40"
                  style={{ display: "none", boxShadow: "0 0 0 1px rgba(255,255,255,0.9)" }}
                />
                <div
                  ref={stageRef}
                  onMouseDown={handleStageMouseDown}
                  onContextMenu={(e) => e.preventDefault()}
                  className="relative shrink-0 rounded-xl shadow-2xl shadow-black/15 overflow-hidden"
                  style={{
                    ...checkerboardStyle,
                    width: imageDims.w > 0 ? `${imageDims.w}px` : undefined,
                    height: imageDims.h > 0 ? `${imageDims.h}px` : undefined,
                    transformOrigin: "center center",
                    cursor: activeTool.startsWith("smart") ? "crosshair" : "none",
                  }}
                >
                  <canvas
                    ref={mainCanvasRef}
                    className="block max-w-none"
                    style={{
                      width: imageDims.w > 0 ? `${imageDims.w}px` : undefined,
                      height: imageDims.h > 0 ? `${imageDims.h}px` : undefined,
                    }}
                  />
                  {compareOn && (
                    <div
                      onMouseDown={(e) => {
                        dragSplitRef.current = true;
                        e.stopPropagation();
                      }}
                      className="absolute top-0 bottom-0 w-0.5 bg-[#222426] cursor-ew-resize z-20"
                      style={{ left: `${splitRatio * 100}%` }}
                    >
                      <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-8 h-8 rounded-full bg-[#222426] text-white shadow-lg flex items-center justify-center border-2 border-white text-[11px] font-bold">
                        ⇆
                      </div>
                    </div>
                  )}
                </div>

                {/* Progress Overlay */}
                {progress.open && (
                  <div className="absolute inset-0 bg-white/75 backdrop-blur-sm flex items-center justify-center z-40 p-4">
                    <div className="bx-subcard p-6 max-w-sm w-full text-center shadow-2xl">
                      <div className="w-10 h-10 mx-auto mb-3 rounded-full border-4 border-black/10 border-t-[#222426] animate-spin" />
                      <h3 className="font-semibold text-[14px] text-[#111315] mb-1">
                        {progress.title}
                      </h3>
                      <p className="text-[11px] text-[#5C6360] mb-3">{progress.sub}</p>
                      <div className="w-full h-2 bg-[#ECF0EC] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#222426] transition-all duration-150"
                          style={{ width: `${progress.pct}%` }}
                        />
                      </div>
                      {progress.cancellable && (
                        <button
                          type="button"
                          onClick={() => {
                            cancelVideoRef.current = true;
                            hideProgress();
                          }}
                          className="mt-4 px-4 py-1.5 rounded-full bg-[#FEE2E2] text-[#DC2626] text-[11px] font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* VIDEO PLAYER BAR */}
              {mediaType === "video" && (
                <div className="bg-white/80 border-t border-black/[0.06] px-4 py-2.5 flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setVidPlaying((p) => !p)}
                    className="w-8 h-8 rounded-full bg-[#222426] text-white flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => showVideoFrame(vidFrameIdx - 1)}
                    className="bx-btn-light px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer"
                  >
                    ◀ 1f
                  </button>
                  <button
                    type="button"
                    onClick={() => showVideoFrame(vidFrameIdx + 1)}
                    className="bx-btn-light px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer"
                  >
                    1f ▶
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, vidFrameCount - 1)}
                    value={vidFrameIdx}
                    onChange={(e) => showVideoFrame(parseInt(e.target.value, 10))}
                    className="flex-1 min-w-[120px] accent-[#222426]"
                  />
                  <span className="text-[11px] font-mono text-[#5C6360]">
                    Frame {vidFrameCount > 0 ? vidFrameIdx + 1 : 0} / {vidFrameCount}
                  </span>
                  <select
                    value={vidQuality}
                    onChange={(e) => setVidQuality(e.target.value as VidFpsPreset)}
                    className="bx-input text-[11px] px-2 py-1"
                  >
                    <option value="fps60">60 fps (Ultra Smooth)</option>
                    <option value="fps30">30 fps (Smooth)</option>
                    <option value="fps24">24 fps (HQ)</option>
                    <option value="fps12">12 fps (Fast)</option>
                  </select>
                  <button
                    type="button"
                    onClick={processVideoFrames}
                    className="bx-btn-dark px-3 py-1.5 rounded-xl text-[11px] font-semibold cursor-pointer"
                  >
                    Re-Run AI Video
                  </button>
                </div>
              )}
            </div>

            {/* RIGHT 3-TAB DOCK */}
            <aside className="w-full lg:w-80 bg-white/70 border-t lg:border-t-0 lg:border-l border-black/[0.06] flex flex-col shrink-0">
              {/* 3 Simple Tabs */}
              <div className="p-2.5 border-b border-black/[0.06]">
                <div className="grid grid-cols-3 gap-1 bg-[#ECF0EC] p-1 rounded-2xl text-[11px] font-semibold">
                  {(
                    [
                      { id: "erase", label: "Erase / Restore" },
                      { id: "bg", label: "Background" },
                      { id: "refine", label: "Refine Mask" },
                    ] as Array<{ id: DockTab; label: string }>
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setDockTab(t.id)}
                      className={`py-2 rounded-xl transition cursor-pointer ${
                        dockTab === t.id
                          ? "bg-[#222426] text-white shadow-sm"
                          : "text-[#5C6360] hover:text-[#111315]"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-4 text-[12px]">
                {/* TAB 1: ERASE / RESTORE */}
                {dockTab === "erase" && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { id: "erase", label: "Erase Brush", Icon: Eraser, cls: "" },
                          { id: "restore", label: "Restore Brush", Icon: Paintbrush, cls: "" },
                          { id: "smartErase", label: "Smart Erase Click", Icon: Sparkles, cls: "text-[#DC2626]" },
                          { id: "smartRestore", label: "Smart Restore Click", Icon: Sparkles, cls: "text-[#15803D]" },
                        ] as Array<{ id: ToolMode; label: string; Icon: any; cls: string }>
                      ).map(({ id, label, Icon, cls }) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setActiveTool(id)}
                          className={`flex flex-col items-center gap-1.5 p-3 rounded-2xl border text-[11px] font-semibold transition cursor-pointer ${
                            activeTool === id
                              ? "border-[#222426] bg-[#222426] text-white"
                              : "border-black/10 bg-white/80 text-[#111315] hover:bg-white"
                          }`}
                        >
                          <Icon className={`w-4 h-4 ${activeTool === id ? "text-white" : cls}`} />
                          <span className="text-center leading-tight">{label}</span>
                        </button>
                      ))}
                    </div>

                    {!activeTool.startsWith("smart") ? (
                      <div className="space-y-3 pt-1">
                        <div>
                          <div className="flex justify-between mb-1.5 text-[#5C6360] font-medium">
                            <span>Brush Size</span>
                            <span className="tabular">{brushSize}px</span>
                          </div>
                          <input
                            type="range"
                            min={4}
                            max={140}
                            value={brushSize}
                            onChange={(e) => setBrushSize(parseInt(e.target.value, 10))}
                            className="w-full accent-[#222426]"
                          />
                        </div>
                        <div>
                          <div className="flex justify-between mb-1.5 text-[#5C6360] font-medium">
                            <span>Softness</span>
                            <span className="tabular">{brushSoft}%</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            value={brushSoft}
                            onChange={(e) => setBrushSoft(parseInt(e.target.value, 10))}
                            className="w-full accent-[#222426]"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2 pt-1">
                        <div className="flex justify-between text-[#5C6360] font-medium">
                          <span>Smart Click Tolerance</span>
                          <span className="tabular">{tolerance}</span>
                        </div>
                        <input
                          type="range"
                          min={8}
                          max={85}
                          value={tolerance}
                          onChange={(e) => setTolerance(parseInt(e.target.value, 10))}
                          className="w-full accent-[#222426]"
                        />
                        <p className="text-[11px] text-[#7D8480] leading-relaxed">
                          Click any missed background hole (e.g. between arms/legs) or subject area
                          to erase/restore that connected region.
                        </p>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        if (!aiRawMaskRef.current) return;
                        pushHistory();
                        currentMaskRef.current = new Uint8ClampedArray(aiRawMaskRef.current);
                        syncCurrentVideoFrameMask();
                        renderCanvas();
                        toast("Mask reset to fresh AI cutout", "info");
                      }}
                      className="bx-btn-light w-full py-2.5 rounded-xl font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reset Mask to Fresh AI Cutout
                    </button>
                  </div>
                )}

                {/* TAB 2: BACKGROUND */}
                {dockTab === "bg" && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setBgMode("transparent")}
                        className={`px-3 py-2.5 rounded-xl border text-[11px] font-semibold cursor-pointer ${
                          bgMode === "transparent"
                            ? "border-[#222426] bg-[#222426] text-white"
                            : "border-black/10 bg-white/80 text-[#111315]"
                        }`}
                      >
                        Transparent
                      </button>
                      <button
                        type="button"
                        onClick={() => setBgMode("blur")}
                        className={`px-3 py-2.5 rounded-xl border text-[11px] font-semibold cursor-pointer ${
                          bgMode === "blur"
                            ? "border-[#222426] bg-[#222426] text-white"
                            : "border-black/10 bg-white/80 text-[#111315]"
                        }`}
                      >
                        Blur Original
                      </button>
                    </div>

                    {bgMode === "blur" && (
                      <div className="p-3 rounded-2xl bg-[#ECF0EC] space-y-2">
                        <div className="flex justify-between font-medium text-[#111315]">
                          <span>Blur Intensity</span>
                          <span className="tabular">{bgBlur}px</span>
                        </div>
                        <input
                          type="range"
                          min={2}
                          max={40}
                          value={bgBlur}
                          onChange={(e) => setBgBlur(parseInt(e.target.value, 10))}
                          className="w-full accent-[#222426]"
                        />
                      </div>
                    )}

                    <div className="space-y-2">
                      <div className="font-medium text-[#5C6360]">Solid Colors</div>
                      <div className="flex flex-wrap items-center gap-2">
                        {SOLID_COLORS.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => {
                              setBgMode("solid");
                              setBgColor(hex);
                            }}
                            className={`w-8 h-8 rounded-full border shadow-sm cursor-pointer ${
                              bgMode === "solid" && bgColor === hex
                                ? "ring-2 ring-offset-2 ring-[#222426] border-transparent"
                                : "border-black/15"
                            }`}
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                        <label
                          className="w-8 h-8 rounded-full border-2 border-dashed border-black/30 flex items-center justify-center cursor-pointer overflow-hidden"
                          title="Custom Color"
                        >
                          <input
                            type="color"
                            value={bgColor}
                            onChange={(e) => {
                              setBgMode("solid");
                              setBgColor(e.target.value);
                            }}
                            className="opacity-0 w-full h-full cursor-pointer"
                          />
                        </label>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="font-medium text-[#5C6360]">Gradients</div>
                      <div className="grid grid-cols-4 gap-2">
                        {GRADIENT_PRESETS.map(([a, b]) => (
                          <button
                            key={`${a}-${b}`}
                            type="button"
                            onClick={() => {
                              setBgMode("gradient");
                              setBgGrad([a, b]);
                            }}
                            className="h-9 rounded-xl cursor-pointer shadow-sm"
                            style={{ background: `linear-gradient(135deg, ${a}, ${b})` }}
                          />
                        ))}
                      </div>
                    </div>

                    <div className="pt-1">
                      <label className="w-full py-2.5 rounded-xl border border-dashed border-black/25 hover:border-[#222426] cursor-pointer font-medium inline-flex items-center justify-center gap-1.5 text-[#111315] transition">
                        <ImageIcon className="w-3.5 h-3.5" />
                        Upload Background Image
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const img = new Image();
                            img.onload = () => {
                              bgRef.current.image = img;
                              bgRef.current.mode = "image";
                              setBgMode("image");
                              renderCanvas();
                            };
                            img.src = URL.createObjectURL(f);
                          }}
                        />
                      </label>
                    </div>
                  </div>
                )}

                {/* TAB 3: REFINE MASK */}
                {dockTab === "refine" && (
                  <div className="space-y-4">
                    <div className="space-y-3">
                      <div>
                        <div className="flex justify-between mb-1 font-medium text-[#5C6360]">
                          <span>Mask Cleanup (Remove Haze)</span>
                          <span className="tabular">{cleanup}</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={60}
                          value={cleanup}
                          onChange={(e) => setCleanup(parseInt(e.target.value, 10))}
                          className="w-full accent-[#222426]"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between mb-1 font-medium text-[#5C6360]">
                          <span>Edge Shift (Shrink / Expand)</span>
                          <span className="tabular">{shift}px</span>
                        </div>
                        <input
                          type="range"
                          min={-5}
                          max={5}
                          value={shift}
                          onChange={(e) => setShift(parseInt(e.target.value, 10))}
                          className="w-full accent-[#222426]"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between mb-1 font-medium text-[#5C6360]">
                          <span>Smooth / Feather</span>
                          <span className="tabular">{feather}px</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={8}
                          value={feather}
                          onChange={(e) => setFeather(parseInt(e.target.value, 10))}
                          className="w-full accent-[#222426]"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between mb-1 font-medium text-[#5C6360]">
                          <span>Edge Defringe (Hair Halo)</span>
                          <span className="tabular">{defringe}%</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={defringe}
                          onChange={(e) => setDefringe(parseInt(e.target.value, 10))}
                          className="w-full accent-[#222426]"
                        />
                      </div>
                    </div>

                    <div className="pt-3 border-t border-black/[0.06] space-y-2">
                      <div className="font-medium text-[#5C6360] inline-flex items-center gap-1.5">
                        <Eye className="w-3.5 h-3.5" /> Mask View Mode
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(
                          [
                            { id: "normal", label: "Normal" },
                            { id: "darkbg", label: "Dark BG + White" },
                            { id: "red", label: "Red Overlay" },
                            { id: "bw", label: "B&W Mask" },
                          ] as Array<{ id: ViewMode; label: string }>
                        ).map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setViewMode(m.id)}
                            className={`py-2 rounded-xl border text-[11px] font-semibold cursor-pointer ${
                              viewMode === m.id
                                ? "border-[#222426] bg-[#222426] text-white"
                                : "border-black/10 bg-white/80 text-[#111315]"
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </aside>
          </div>
        </div>
      )}

      {/* Toast Notifications */}
      <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 flex flex-col gap-2 pointer-events-none">
        {toasts.map((t) => {
          const cls =
            t.type === "success"
              ? "bg-[#15803D] text-white"
              : t.type === "warn"
              ? "bg-amber-500 text-white"
              : t.type === "error"
              ? "bg-[#DC2626] text-white"
              : "bg-[#222426] text-white";
          return (
            <div
              key={t.id}
              className={`px-4 py-2 rounded-full shadow-xl text-[12px] font-medium ${cls}`}
            >
              {t.msg}
            </div>
          );
        })}
      </div>
    </div>
  );
}
