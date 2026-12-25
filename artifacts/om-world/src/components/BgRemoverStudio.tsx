import { useCallback, useEffect, useRef, useState, type DragEvent, type MouseEvent } from "react";
import {
  ArrowLeft,
  Check,
  Copy,
  Cpu,
  Download,
  Eraser,
  ImagePlus,
  Paintbrush,
  Redo2,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  SplitSquareHorizontal,
  Undo2,
  Upload,
  Wand2,
} from "lucide-react";
import { applyAlphaMask, removeColorAtPoint } from "@/lib/bgRemover";

type ModelVariant = "isnet_quint8" | "isnet_fp16" | "isnet";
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

interface BgRemoverStudioProps {
  onBack: () => void;
}

export default function BgRemoverStudio({ onBack }: BgRemoverStudioProps) {
  const [model, setModel] = useState<ModelVariant>("isnet_fp16");
  const [device, setDevice] = useState<"gpu" | "cpu">("gpu");
  const [sourceName, setSourceName] = useState("image");
  const [sourceBlob, setSourceBlob] = useState<Blob | null>(null);
  const [originalData, setOriginalData] = useState<ImageData | null>(null);
  const [alphaMask, setAlphaMask] = useState<Uint8ClampedArray | null>(null);
  const [history, setHistory] = useState<Uint8ClampedArray[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);

  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState<{ stage: string; pct: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [infoText, setInfoText] = useState<string>("");

  const [brush, setBrush] = useState<ActiveBrush>("compare");
  const [brushSize, setBrushSize] = useState(26);
  const [wandTolerance, setWandTolerance] = useState(28);
  const [splitPos, setSplitPos] = useState(50);
  const [bgPreset, setBgPreset] = useState<BgPreset>(BG_PRESETS[0]);
  const [customColor, setCustomColor] = useState("#FFFFFF");
  const [copied, setCopied] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isPainting, setIsPainting] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const origCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const runIdRef = useRef(0);

  // Detect WebGPU availability honestly on mount
  useEffect(() => {
    const checkGpu = async () => {
      try {
        if ("gpu" in navigator && (navigator as unknown as { gpu?: { requestAdapter: () => Promise<unknown> } }).gpu) {
          const adapter = await (navigator as unknown as { gpu: { requestAdapter: () => Promise<unknown> } }).gpu.requestAdapter();
          if (adapter) {
            setDevice("gpu");
            return;
          }
        }
      } catch {
        // Ignore
      }
      setDevice("cpu");
    };
    checkGpu();
  }, []);

  const pushHistory = useCallback(
    (mask: Uint8ClampedArray) => {
      setHistory((prev) => {
        const sliced = prev.slice(0, Math.max(0, historyIdx + 1));
        const next = [...sliced, new Uint8ClampedArray(mask)].slice(-20);
        setHistoryIdx(next.length - 1);
        return next;
      });
    },
    [historyIdx]
  );

  // Runs the EXACT @imgly/background-removal pipeline at full native resolution
  const runImglyRemoval = useCallback(
    async (fileBlob: Blob, selectedModel: ModelVariant, selectedDevice: "gpu" | "cpu") => {
      const currentRun = ++runIdRef.current;
      setError(null);
      setProcessing(true);
      setProgress({ stage: "Loading @imgly/background-removal...", pct: 4 });

      const t0 = performance.now();
      try {
        // Decode ORIGINAL image at full resolution (never downscaled before compositing)
        const srcUrl = URL.createObjectURL(fileBlob);
        const origImg = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error("Could not decode image."));
          el.src = srcUrl;
        });
        const origW = origImg.naturalWidth;
        const origH = origImg.naturalHeight;
        const oc = document.createElement("canvas");
        oc.width = origW;
        oc.height = origH;
        const octx = oc.getContext("2d")!;
        octx.drawImage(origImg, 0, 0, origW, origH);
        const origData = octx.getImageData(0, 0, origW, origH);
        URL.revokeObjectURL(srcUrl);

        if (runIdRef.current !== currentRun) return;
        setOriginalData(origData);

        const { removeBackground } = await import("@imgly/background-removal");

        let usedDevice: "gpu" | "cpu" = selectedDevice;
        let resultBlob: Blob;
        const makeOpts = (dev: "gpu" | "cpu") => ({
          model: selectedModel,
          device: dev,
          rescale: true,
          output: { format: "image/png" as const, quality: 1 },
          progress: (key: string, current: number, total: number) => {
            if (runIdRef.current !== currentRun) return;
            const pct = total > 0 ? Math.min(99, Math.round((current / total) * 100)) : 50;
            const k = key.toLowerCase();
            const stage = k.includes("model")
              ? "Downloading ISNet AI model (cached for offline)..."
              : k.includes("wasm")
              ? "Loading WASM runtime..."
              : k.includes("compute") || k.includes("inference")
              ? "Removing background..."
              : `Preparing (${key})...`;
            setProgress({ stage, pct });
          },
        });

        try {
          resultBlob = await removeBackground(fileBlob, makeOpts(selectedDevice));
        } catch (gpuErr) {
          if (selectedDevice === "gpu") {
            usedDevice = "cpu";
            setProgress({ stage: "Retrying on WASM CPU...", pct: 15 });
            resultBlob = await removeBackground(fileBlob, makeOpts("cpu"));
          } else {
            throw gpuErr;
          }
        }

        if (runIdRef.current !== currentRun) return;

        // Read EXACT output alpha channel directly from @imgly/background-removal result PNG
        const outUrl = URL.createObjectURL(resultBlob);
        const outImg = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error("Could not decode output PNG."));
          el.src = outUrl;
        });
        const rc = document.createElement("canvas");
        rc.width = origW;
        rc.height = origH;
        const rctx = rc.getContext("2d")!;
        rctx.drawImage(outImg, 0, 0, origW, origH);
        const outPixels = rctx.getImageData(0, 0, origW, origH).data;
        URL.revokeObjectURL(outUrl);

        const mask = new Uint8ClampedArray(origW * origH);
        for (let p = 0, i = 3; p < origW * origH; p++, i += 4) {
          mask[p] = outPixels[i];
        }

        const elapsed = ((performance.now() - t0) / 1000).toFixed(2);
        setAlphaMask(mask);
        setHistory([new Uint8ClampedArray(mask)]);
        setHistoryIdx(0);
        setSplitPos(50);
        setInfoText(`${selectedModel} • ${usedDevice.toUpperCase()} • ${origW}×${origH} • ${elapsed}s`);
        setProgress(null);
      } catch (err) {
        if (runIdRef.current !== currentRun) return;
        setError(err instanceof Error ? err.message : "Background removal failed.");
        setProgress(null);
      } finally {
        if (runIdRef.current === currentRun) setProcessing(false);
      }
    },
    []
  );

  // Render final composited image on preview canvas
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

    // Apply exact alpha mask with defringe OFF by default to match @imgly website output 1:1
    const cutout = applyAlphaMask(originalData, alphaMask, false);
    const tmp = document.createElement("canvas");
    tmp.width = originalData.width;
    tmp.height = originalData.height;
    tmp.getContext("2d")!.putImageData(cutout, 0, 0);
    ctx.drawImage(tmp, 0, 0);
  }, [originalData, alphaMask, bgPreset]);

  useEffect(() => {
    if (!originalData || !origCanvasRef.current) return;
    origCanvasRef.current.width = originalData.width;
    origCanvasRef.current.height = originalData.height;
    origCanvasRef.current.getContext("2d")!.putImageData(originalData, 0, 0);
  }, [originalData]);

  const handleFile = (file: File | null) => {
    if (!file || !file.type.startsWith("image/")) return;
    setSourceName(file.name.replace(/\.[^.]+$/, ""));
    setSourceBlob(file);
    runImglyRemoval(file, model, device);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    handleFile(e.dataTransfer.files?.[0] || null);
  };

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
    a.href = canvasRef.current.toDataURL(`image/${format}`, 0.98);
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
    <div className="space-y-4 bx-enter">
      {/* Toolbar */}
      <div className="bx-panel p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="bx-btn-light rounded-xl px-3.5 py-2 text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </button>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-[16px] font-semibold text-[#111315]">
                Background Remover (ISNet AI)
              </h2>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D] text-[10px] font-semibold">
                <ShieldCheck className="h-3 w-3" /> 100% Local • Zero Upload
              </span>
            </div>
            <p className="text-[11px] text-[#7D8480]">
              {infoText || "Exact @imgly/background-removal ONNX engine — humans, hair, animals, objects & logos"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <span className="px-3 py-1.5 rounded-full bg-white/80 border border-black/[0.06] text-[11px] font-semibold text-[#5C6360] inline-flex items-center gap-1.5">
            <Cpu className="h-3.5 w-3.5" /> {device.toUpperCase()}
          </span>

          {originalData && alphaMask && (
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
                <Download className="h-3.5 w-3.5" /> Download PNG
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT 8 COLS: Stage */}
        <div
          className={`lg:col-span-8 bx-panel p-5 space-y-4 ${isDragging ? "ring-2 ring-[#222426]" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
        >
          {originalData ? (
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
                    onChange={(e) => handleFile(e.target.files?.[0] || null)}
                  />
                </label>
              </div>

              <div
                className="relative rounded-2xl overflow-hidden border border-black/[0.06] flex items-center justify-center min-h-[380px] select-none"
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
                        const next = removeColorAtPoint(originalData, alphaMask, pt.x, pt.y, wandTolerance, false);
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
                    className={`block max-w-full max-h-[540px] w-auto h-auto ${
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
                  <div className="absolute inset-0 bg-[#F4F6F3]/85 backdrop-blur-sm flex items-center justify-center p-6 z-20">
                    <div className="bx-subcard p-5 w-full max-w-xs space-y-3">
                      <div className="flex items-center justify-between text-[12px] font-semibold text-[#111315]">
                        <span className="inline-flex items-center gap-1.5">
                          <Sparkles className="h-3.5 w-3.5 text-[#F08519]" />
                          {progress?.stage || "Removing background..."}
                        </span>
                        <span className="font-clock text-[#5C6360]">{progress?.pct ?? 20}%</span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-black/[0.08] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#222426] transition-all duration-300"
                          style={{ width: `${Math.max(6, progress?.pct ?? 20)}%` }}
                        />
                      </div>
                      <p className="text-[10px] text-[#7D8480]">
                        Your image stays 100% on this device — only the AI model downloads once and caches locally.
                      </p>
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
                    {brush === "erase" ? "Erase Brush Size" : "Restore Brush Size"}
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
                <div className="bx-subcard px-4 py-3 flex items-center gap-4 text-[12px]">
                  <span className="font-semibold text-[#111315]">Wand Tolerance</span>
                  <input
                    type="range"
                    min={5}
                    max={80}
                    value={wandTolerance}
                    onChange={(e) => setWandTolerance(Number(e.target.value))}
                    className="flex-1 accent-[#222426]"
                  />
                  <span className="font-clock text-[#5C6360]">{wandTolerance}%</span>
                </div>
              )}
            </div>
          ) : (
            <div className="bx-subcard p-12 flex flex-col items-center justify-center text-center min-h-[390px] border-2 border-dashed border-black/[0.09]">
              <div className="h-14 w-14 rounded-2xl bg-[#222426] text-white flex items-center justify-center mb-4">
                <Upload className="h-6 w-6" />
              </div>
              <h3 className="text-[19px] font-semibold text-[#111315]">
                Drop any image to remove its background
              </h3>
              <p className="text-[13px] text-[#5C6360] mt-1.5 max-w-md">
                Powered directly by <strong>@imgly/background-removal (ISNet)</strong> — the exact
                same AI model and full-resolution pipeline as the official demo website.
              </p>
              <label className="bx-btn-dark rounded-xl px-5 py-2.5 text-[13px] font-medium cursor-pointer inline-flex items-center gap-2 mt-6">
                <ImagePlus className="h-4 w-4" /> Upload Image
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleFile(e.target.files?.[0] || null)}
                />
              </label>
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-[#FEE2E2] text-[#DC2626] px-3.5 py-2.5 text-[12px] font-medium">
              {error}
            </div>
          )}
        </div>

        {/* RIGHT 4 COLS: Controls */}
        <div className="lg:col-span-4 bx-panel p-5 space-y-4">
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#7D8480]">
              ISNet AI Model Quality
            </div>
            <div className="grid grid-cols-3 gap-1 bg-white/70 border border-black/[0.05] rounded-xl p-1">
              {(
                [
                  { id: "isnet_quint8", label: "Fast" },
                  { id: "isnet_fp16", label: "Balanced" },
                  { id: "isnet", label: "Max" },
                ] as Array<{ id: ModelVariant; label: string }>
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setModel(m.id)}
                  className={`py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                    model === m.id ? "bg-[#222426] text-white" : "text-[#5C6360]"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <p className="text-[10px] text-[#7D8480]">
              <strong>Balanced (FP16)</strong> matches the official @imgly demo quality. Use{" "}
              <strong>Max</strong> for maximum detail on complex hair &amp; fur.
            </p>
          </div>

          {sourceBlob && (
            <button
              type="button"
              disabled={processing}
              onClick={() => runImglyRemoval(sourceBlob, model, device)}
              className="bx-btn-dark w-full rounded-xl py-2.5 text-[12px] font-semibold cursor-pointer disabled:opacity-60 inline-flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {processing ? "Processing..." : "Re-Run with Selected Model"}
            </button>
          )}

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

          {originalData && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => exportImage("png")}
                className="bx-btn-light rounded-xl py-2 text-[11px] font-semibold cursor-pointer"
              >
                Download .PNG
              </button>
              <button
                type="button"
                onClick={() => exportImage("webp")}
                className="bx-btn-light rounded-xl py-2 text-[11px] font-semibold cursor-pointer"
              >
                Download .WEBP
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
