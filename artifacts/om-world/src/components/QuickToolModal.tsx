import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Check,
  Copy,
  Download,
  FolderOpen,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import type { ToolModule } from "@/lib/modules";

interface QuickToolModalProps {
  tool: ToolModule | null;
  onClose: () => void;
}

const NOTES_KEY = "om_world_quick_notes";
const TODOS_KEY = "om_world_todos";

interface TodoItem {
  id: string;
  text: string;
  done: boolean;
}

function evaluateExpression(expr: string): number {
  const cleaned = expr.replace(/\s+/g, "");
  if (!/^[0-9+\-*/().]+$/.test(cleaned)) throw new Error("Invalid characters");
  let pos = 0;

  const parseExpr = (): number => {
    let val = parseTerm();
    while (pos < cleaned.length && (cleaned[pos] === "+" || cleaned[pos] === "-")) {
      const op = cleaned[pos++];
      const rhs = parseTerm();
      val = op === "+" ? val + rhs : val - rhs;
    }
    return val;
  };

  const parseTerm = (): number => {
    let val = parseFactor();
    while (pos < cleaned.length && (cleaned[pos] === "*" || cleaned[pos] === "/")) {
      const op = cleaned[pos++];
      const rhs = parseFactor();
      if (op === "/" && rhs === 0) throw new Error("Division by zero");
      val = op === "*" ? val * rhs : val / rhs;
    }
    return val;
  };

  const parseFactor = (): number => {
    if (cleaned[pos] === "+") {
      pos++;
      return parseFactor();
    }
    if (cleaned[pos] === "-") {
      pos++;
      return -parseFactor();
    }
    if (cleaned[pos] === "(") {
      pos++;
      const val = parseExpr();
      if (cleaned[pos] !== ")") throw new Error("Unmatched parenthesis");
      pos++;
      return val;
    }
    const start = pos;
    while (pos < cleaned.length && /[0-9.]/.test(cleaned[pos])) pos++;
    if (start === pos) throw new Error("Unexpected token");
    const num = Number(cleaned.slice(start, pos));
    if (!Number.isFinite(num)) throw new Error("Invalid number");
    return num;
  };

  const result = parseExpr();
  if (pos !== cleaned.length) throw new Error("Unexpected trailing input");
  return result;
}

function FileOpenerTool() {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleSelect = (selected: File | null) => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(selected);
    setTextContent(null);
    setPreviewUrl(null);
    if (!selected) return;

    const isText =
      selected.type.startsWith("text/") ||
      /\.(json|md|csv|js|ts|tsx|py|html|css|xml|log|txt)$/i.test(selected.name);
    if (isText && selected.size < 2_000_000) {
      const reader = new FileReader();
      reader.onload = () => setTextContent(String(reader.result ?? ""));
      reader.readAsText(selected);
    } else {
      setPreviewUrl(URL.createObjectURL(selected));
    }
  };

  const formatSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <div className="space-y-4">
      <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300/80 hover:border-[#3B82F6] rounded-2xl p-6 text-center cursor-pointer transition frost-inset">
        <FolderOpen className="h-8 w-8 text-[#F59E0B] mb-2" />
        <span className="text-sm font-bold text-[#0F172A]">Click or drop any local file to preview</span>
        <span className="text-xs text-[#475569] mt-1">
          Opens 100% locally in your browser — nothing is uploaded
        </span>
        <input type="file" className="hidden" onChange={(e) => handleSelect(e.target.files?.[0] || null)} />
      </label>

      {file && (
        <div className="space-y-3">
          <div className="frost-inset p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div>
              <span className="font-bold text-[#0F172A]">{file.name}</span>
              <span className="text-[#475569] ml-2">
                {formatSize(file.size)} • {file.type || "unknown type"}
              </span>
            </div>
            <button onClick={() => handleSelect(null)} className="text-[#EF4444] font-semibold hover:underline cursor-pointer">
              Clear
            </button>
          </div>
          {textContent !== null && (
            <pre className="frost-inset p-4 text-xs overflow-auto max-h-80 whitespace-pre-wrap font-mono text-[#0F172A]">
              {textContent}
            </pre>
          )}
          {previewUrl && file.type.startsWith("image/") && (
            <img src={previewUrl} alt={file.name} className="max-h-96 mx-auto rounded-xl shadow-md" />
          )}
          {previewUrl && file.type.startsWith("video/") && (
            <video src={previewUrl} controls className="w-full max-h-96 rounded-xl bg-black" />
          )}
          {previewUrl && file.type.startsWith("audio/") && <audio src={previewUrl} controls className="w-full" />}
          {previewUrl && file.type === "application/pdf" && (
            <iframe src={previewUrl} title={file.name} className="w-full h-96 rounded-xl border border-slate-200" />
          )}
          {previewUrl &&
            !file.type.startsWith("image/") &&
            !file.type.startsWith("video/") &&
            !file.type.startsWith("audio/") &&
            file.type !== "application/pdf" && (
              <div className="frost-inset p-4 text-xs text-[#475569]">
                Binary preview not available for this MIME type, but file metadata is loaded.
              </div>
            )}
        </div>
      )}
    </div>
  );
}

function ImageEditorTool() {
  const [imgSrc, setImgSrc] = useState<string | null>(null);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturation, setSaturation] = useState(100);
  const [blur, setBlur] = useState(0);
  const [grayscale, setGrayscale] = useState(0);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const filterString = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%) blur(${blur}px) grayscale(${grayscale}%)`;

  const reset = () => {
    setBrightness(100);
    setContrast(100);
    setSaturation(100);
    setBlur(0);
    setGrayscale(0);
  };

  const downloadEdited = () => {
    const img = imgRef.current;
    if (!img) return;
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth || img.width;
    canvas.height = img.naturalHeight || img.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.filter = filterString;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const link = document.createElement("a");
    link.download = "om-world-edited.png";
    link.href = canvas.toDataURL("image/png");
    link.click();
  };

  const handleFile = (file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setImgSrc(String(reader.result));
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <label className="px-4 py-2 rounded-full frost-primary-btn text-xs font-semibold cursor-pointer">
          Choose Image
          <input type="file" accept="image/*" className="hidden" onChange={(e) => handleFile(e.target.files?.[0] || null)} />
        </label>
        {imgSrc && (
          <div className="flex items-center gap-2">
            <button onClick={reset} className="px-3 py-2 rounded-full frost-inset text-xs font-semibold text-[#475569] flex items-center gap-1.5 cursor-pointer tactile">
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </button>
            <button onClick={downloadEdited} className="px-3.5 py-2 rounded-full bg-[#10B981] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer tactile shadow-md shadow-emerald-500/25">
              <Download className="h-3.5 w-3.5" /> Export PNG
            </button>
          </div>
        )}
      </div>

      {imgSrc ? (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
          <div className="md:col-span-7 frost-inset p-3 flex items-center justify-center min-h-[220px]">
            <img ref={imgRef} src={imgSrc} alt="Preview" style={{ filter: filterString }} className="max-h-72 rounded-xl object-contain" />
          </div>
          <div className="md:col-span-5 space-y-3 text-xs">
            {[
              { label: "Brightness", value: brightness, min: 20, max: 200, unit: "%", set: setBrightness },
              { label: "Contrast", value: contrast, min: 20, max: 200, unit: "%", set: setContrast },
              { label: "Saturation", value: saturation, min: 0, max: 200, unit: "%", set: setSaturation },
              { label: "Blur", value: blur, min: 0, max: 12, unit: "px", set: setBlur },
              { label: "Grayscale", value: grayscale, min: 0, max: 100, unit: "%", set: setGrayscale },
            ].map((s) => (
              <div key={s.label}>
                <div className="flex justify-between mb-1">
                  <span className="font-semibold text-[#0F172A]">{s.label}</span>
                  <span className="font-clock text-[#475569]">
                    {s.value}
                    {s.unit}
                  </span>
                </div>
                <input type="range" min={s.min} max={s.max} value={s.value} onChange={(e) => s.set(Number(e.target.value))} className="w-full accent-[#3B82F6]" />
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="frost-inset p-10 text-center text-xs text-[#475569]">
          Pick an image from your device to adjust filters and export offline.
        </div>
      )}
    </div>
  );
}

function NotesTool() {
  const [text, setText] = useState(() => localStorage.getItem(NOTES_KEY) || "");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(NOTES_KEY, text);
    } catch {
      // Ignore
    }
  }, [text]);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs">
        <span className="text-[#475569]">Auto-saved offline to localStorage</span>
        <div className="flex gap-2">
          <button
            onClick={() => {
              navigator.clipboard?.writeText(text).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              });
            }}
            className="px-3 py-1.5 rounded-full frost-inset flex items-center gap-1 font-semibold text-[#0F172A] cursor-pointer tactile"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-[#10B981]" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copied" : "Copy"}
          </button>
          <button onClick={() => setText("")} className="px-3 py-1.5 rounded-full frost-inset font-semibold text-[#EF4444] cursor-pointer tactile">
            Clear
          </button>
        </div>
      </div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Write quick ideas, reminders, snippets, or plans here..."
        className="w-full h-64 frost-inset p-4 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#3B82F6]/35 resize-none"
      />
    </div>
  );
}

function TodosTool() {
  const [items, setItems] = useState<TodoItem[]>(() => {
    try {
      const raw = localStorage.getItem(TODOS_KEY);
      if (raw) return JSON.parse(raw) as TodoItem[];
    } catch {
      // Ignore
    }
    return [
      { id: "1", text: "Review OM World modules and pick what to keep", done: false },
      { id: "2", text: "Plan StudE & CloudUpload API bridge", done: false },
    ];
  });
  const [draft, setDraft] = useState("");

  useEffect(() => {
    try {
      localStorage.setItem(TODOS_KEY, JSON.stringify(items));
    } catch {
      // Ignore
    }
  }, [items]);

  const add = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    setItems((prev) => [{ id: String(Date.now()), text: trimmed, done: false }, ...prev]);
    setDraft("");
  };

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
          placeholder="Add a task..."
          className="flex-1 frost-inset px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#3B82F6]/35"
        />
        <button onClick={add} className="px-4 py-2.5 rounded-full frost-primary-btn text-xs font-semibold flex items-center gap-1 cursor-pointer">
          <Plus className="h-4 w-4" /> Add
        </button>
      </div>
      <div className="space-y-2 max-h-72 overflow-y-auto">
        {items.length === 0 ? (
          <p className="text-xs text-[#94A3B8] text-center py-6">No tasks yet.</p>
        ) : (
          items.map((item) => (
            <div key={item.id} className="frost-inset px-3.5 py-2.5 flex items-center justify-between gap-3">
              <label className="flex items-center gap-2.5 text-sm cursor-pointer flex-1 text-[#0F172A]">
                <input
                  type="checkbox"
                  checked={item.done}
                  onChange={() =>
                    setItems((prev) => prev.map((t) => (t.id === item.id ? { ...t, done: !t.done } : t)))
                  }
                  className="h-4 w-4 accent-[#3B82F6]"
                />
                <span className={item.done ? "line-through text-[#94A3B8]" : ""}>{item.text}</span>
              </label>
              <button onClick={() => setItems((prev) => prev.filter((t) => t.id !== item.id))} className="text-[#94A3B8] hover:text-[#EF4444] cursor-pointer">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function PasswordGenTool() {
  const [length, setLength] = useState(18);
  const [upper, setUpper] = useState(true);
  const [numbers, setNumbers] = useState(true);
  const [symbols, setSymbols] = useState(true);
  const [password, setPassword] = useState("");
  const [copied, setCopied] = useState(false);

  const generate = () => {
    let chars = "abcdefghijklmnopqrstuvwxyz";
    if (upper) chars += "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    if (numbers) chars += "0123456789";
    if (symbols) chars += "!@#$%^&*()-_=+[]{};:,.?";
    const buf = new Uint32Array(length);
    crypto.getRandomValues(buf);
    setPassword(Array.from(buf, (n) => chars[n % chars.length]).join(""));
  };

  useEffect(() => {
    generate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [length, upper, numbers, symbols]);

  return (
    <div className="space-y-4">
      <div className="frost-inset p-4 flex items-center justify-between gap-3">
        <code className="text-sm sm:text-base font-clock break-all flex-1 text-[#0F172A]">{password}</code>
        <div className="flex gap-2 shrink-0">
          <button
            onClick={() => {
              navigator.clipboard?.writeText(password);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
            className="p-2.5 rounded-full frost-primary-btn cursor-pointer"
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          </button>
          <button onClick={generate} className="p-2.5 rounded-full frost-inset text-[#475569] cursor-pointer tactile">
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>
      <div>
        <div className="flex justify-between text-xs mb-1.5 font-semibold text-[#0F172A]">
          <span>Length</span>
          <span className="font-clock">{length} chars</span>
        </div>
        <input type="range" min={8} max={48} value={length} onChange={(e) => setLength(Number(e.target.value))} className="w-full accent-[#3B82F6]" />
      </div>
      <div className="flex flex-wrap gap-4 text-xs font-medium text-[#475569]">
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={upper} onChange={(e) => setUpper(e.target.checked)} className="accent-[#3B82F6]" /> Uppercase
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={numbers} onChange={(e) => setNumbers(e.target.checked)} className="accent-[#3B82F6]" /> Numbers
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={symbols} onChange={(e) => setSymbols(e.target.checked)} className="accent-[#3B82F6]" /> Symbols
        </label>
      </div>
    </div>
  );
}

function TimerTool() {
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running]);

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const secs = String(secondsLeft % 60).padStart(2, "0");

  return (
    <div className="space-y-5 text-center">
      <div className="text-5xl sm:text-6xl font-extrabold font-clock tracking-tight py-4 text-[#0F172A]">
        {mins}:{secs}
      </div>
      <div className="flex justify-center gap-2 flex-wrap">
        {[1, 5, 15, 25, 45].map((m) => (
          <button
            key={m}
            onClick={() => {
              setRunning(false);
              setSecondsLeft(m * 60);
            }}
            className="px-3.5 py-1.5 rounded-full frost-inset text-xs font-bold text-[#475569] hover:text-[#0F172A] cursor-pointer tactile"
          >
            {m}m
          </button>
        ))}
      </div>
      <div className="flex justify-center gap-3">
        <button onClick={() => setRunning((r) => !r)} className="px-6 py-2.5 rounded-full frost-primary-btn text-sm font-semibold flex items-center gap-2 cursor-pointer">
          {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          {running ? "Pause" : "Start"}
        </button>
        <button
          onClick={() => {
            setRunning(false);
            setSecondsLeft(25 * 60);
          }}
          className="px-4 py-2.5 rounded-full frost-inset text-sm font-semibold text-[#475569] flex items-center gap-2 cursor-pointer tactile"
        >
          <RotateCcw className="h-4 w-4" /> Reset
        </button>
      </div>
    </div>
  );
}

function CalculatorTool() {
  const [expr, setExpr] = useState("12 * (4 + 6)");
  let output = "";
  let isError = false;
  try {
    if (expr.trim()) output = String(evaluateExpression(expr));
  } catch (e) {
    output = e instanceof Error ? e.message : "Error";
    isError = true;
  }

  return (
    <div className="space-y-4">
      <input
        value={expr}
        onChange={(e) => setExpr(e.target.value)}
        placeholder="Type expression e.g. (25 + 15) * 3"
        className="w-full frost-inset px-4 py-3 text-base font-clock text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#3B82F6]/35"
      />
      <div className={`frost-inset p-5 text-right font-clock text-2xl font-bold ${isError ? "text-[#EF4444] text-sm" : "text-[#0F172A]"}`}>
        {output || "0"}
      </div>
      <div className="grid grid-cols-4 gap-2">
        {["7", "8", "9", "/", "4", "5", "6", "*", "1", "2", "3", "-", "0", ".", "(", ")"].map((k) => (
          <button key={k} onClick={() => setExpr((e) => e + k)} className="py-2.5 rounded-xl frost-inset font-clock text-sm font-bold text-[#0F172A] cursor-pointer tactile">
            {k}
          </button>
        ))}
        <button onClick={() => setExpr((e) => e + "+")} className="py-2.5 rounded-xl frost-inset font-clock text-sm font-bold text-[#0F172A] cursor-pointer tactile">+</button>
        <button onClick={() => setExpr((e) => e.slice(0, -1))} className="py-2.5 rounded-xl frost-inset text-xs font-bold text-[#475569] cursor-pointer tactile">DEL</button>
        <button onClick={() => setExpr("")} className="col-span-2 py-2.5 rounded-xl bg-[#EF4444]/12 text-[#EF4444] text-xs font-bold cursor-pointer tactile">Clear</button>
      </div>
    </div>
  );
}

function ColorPickerTool() {
  const [hex, setHex] = useState("#3B82F6");
  const [copied, setCopied] = useState<string | null>(null);
  const r = parseInt(hex.slice(1, 3), 16) || 0;
  const g = parseInt(hex.slice(3, 5), 16) || 0;
  const b = parseInt(hex.slice(5, 7), 16) || 0;
  const rgb = `rgb(${r}, ${g}, ${b})`;
  const gradient = `linear-gradient(135deg, ${hex}, #6366F1)`;

  const copy = (value: string, label: string) => {
    navigator.clipboard?.writeText(value);
    setCopied(label);
    setTimeout(() => setCopied(null), 1200);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        <input type="color" value={hex} onChange={(e) => setHex(e.target.value)} className="h-16 w-20 rounded-2xl border border-slate-200 bg-transparent cursor-pointer" />
        <div className="flex-1 h-16 rounded-2xl border border-white/70 shadow-sm" style={{ background: gradient }} />
      </div>
      <div className="space-y-2">
        {[
          { label: "HEX", value: hex.toUpperCase() },
          { label: "RGB", value: rgb },
          { label: "Gradient CSS", value: `background: ${gradient};` },
        ].map((row) => (
          <div key={row.label} className="frost-inset p-3 flex items-center justify-between gap-2 text-xs">
            <div>
              <span className="font-bold text-[#94A3B8] mr-2">{row.label}</span>
              <code className="font-clock text-[#0F172A]">{row.value}</code>
            </div>
            <button onClick={() => copy(row.value, row.label)} className="px-3 py-1 rounded-full bg-white/80 text-[#0F172A] font-semibold cursor-pointer tactile">
              {copied === row.label ? "Copied!" : "Copy"}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function QuickToolModal({ tool, onClose }: QuickToolModalProps) {
  return (
    <AnimatePresence>
      {tool && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 frost-backdrop flex items-center justify-center p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 12 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="frost-card w-full max-w-2xl max-h-[88vh] overflow-y-auto shadow-2xl"
            style={{ background: "#F6F8F6" }}
          >
            <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-6 py-4 border-b border-black/[0.06] bg-[#F6F8F6]/95 backdrop-blur-md">
              <div>
                <h3 className="text-lg font-extrabold tracking-tight text-[#0F172A]">{tool.name}</h3>
                <p className="text-xs text-[#475569]">{tool.description}</p>
              </div>
              <button onClick={onClose} className="p-2 rounded-full frost-inset text-[#475569] hover:text-[#0F172A] cursor-pointer tactile" aria-label="Close">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-6">
              {tool.interactiveId === "file-opener" && <FileOpenerTool />}
              {tool.interactiveId === "image-editor" && <ImageEditorTool />}
              {tool.interactiveId === "notes" && <NotesTool />}
              {tool.interactiveId === "todos" && <TodosTool />}
              {tool.interactiveId === "password-gen" && <PasswordGenTool />}
              {tool.interactiveId === "timer" && <TimerTool />}
              {tool.interactiveId === "calculator" && <CalculatorTool />}
              {tool.interactiveId === "color-picker" && <ColorPickerTool />}
              {!tool.interactiveId && (
                <div className="frost-inset p-6 text-center space-y-2">
                  <p className="text-sm font-bold text-[#0F172A]">Module Ready for Next Phase</p>
                  <p className="text-xs text-[#475569] max-w-md mx-auto">
                    This card is included so you can decide whether to keep or remove it before we
                    build the full offline engine or connect your live StudE / CloudUpload APIs.
                  </p>
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
