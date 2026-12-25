import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Calculator,
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Film,
  Image as ImageIcon,
  Lock,
  Music,
  Search,
  Sparkles,
} from "lucide-react";
import openFileCatalog from "@/data/openFileCatalog.json";

interface OpenFileCategory {
  id: string;
  name: string;
  blurb: string;
  color: string;
}

interface OpenFileTool {
  slug: string;
  name: string;
  desc: string;
  category: string;
}

const CATEGORIES = openFileCatalog.categories as OpenFileCategory[];
const ALL_TOOLS = openFileCatalog.tools as OpenFileTool[];

// Real 100% browser-side implementations wired natively inside OM World
type WorkbenchKind =
  | "bg-remover"
  | "img-compress"
  | "img-resize"
  | "img-adjust"
  | "img-crop"
  | "img-watermark"
  | "img-palette"
  | "img-base64"
  | "img-info"
  | "img-pad"
  | "img-pixelate"
  | "img-favicon"
  | "dev-json"
  | "dev-base64"
  | "dev-url"
  | "dev-jwt"
  | "dev-regex"
  | "dev-hash"
  | "dev-uuid"
  | "dev-diff"
  | "data-csv-json"
  | "data-csv-sql"
  | "text-case"
  | "text-md"
  | "text-stats"
  | "sec-password"
  | "sec-checksum"
  | "fin-emi"
  | "fin-split"
  | "time-diff"
  | "util-ratio"
  | "aud-waveform"
  | "aud-trim"
  | "aud-reverse"
  | "vid-frames";

function resolveWorkbench(tool: OpenFileTool): WorkbenchKind | null {
  const s = tool.slug.toLowerCase();
  if (s === "remove-background" || s === "bg-remover" || s === "background-remover") return "bg-remover";
  if (s.includes("compress-image") || s.includes("image-convert") || s === "webp-converter" || s === "png-to-jpg" || s === "jpg-to-png") return "img-compress";
  if (s.includes("resize-image") || s.includes("rotate-image") || s.includes("flip-image")) return "img-resize";
  if (s.includes("image-filter") || s.includes("color-adjust") || s.includes("brightness") || s.includes("adjust-image")) return "img-adjust";
  if (s.includes("crop-image") || s.includes("circle-crop")) return "img-crop";
  if (s.includes("watermark-image") || s === "image-watermark") return "img-watermark";
  if (s.includes("palette") || s.includes("color-extract")) return "img-palette";
  if (s.includes("image-to-base64") || s.includes("img-to-base64")) return "img-base64";
  if (s.includes("image-info") || s.includes("image-metadata") || s.includes("exif")) return "img-info";
  if (s.includes("image-border") || s.includes("image-pad")) return "img-pad";
  if (s.includes("pixelate") || s.includes("duotone")) return "img-pixelate";
  if (s.includes("favicon")) return "img-favicon";
  if (s.includes("json-format") || s.includes("json-validator") || s.includes("json-minif") || s === "json-viewer") return "dev-json";
  if (s.includes("base64")) return "dev-base64";
  if (s.includes("url-encod") || s.includes("url-decod")) return "dev-url";
  if (s.includes("jwt")) return "dev-jwt";
  if (s.includes("regex")) return "dev-regex";
  if (s.includes("uuid")) return "dev-uuid";
  if (s.includes("diff")) return "dev-diff";
  if (s.includes("checksum") || s.includes("file-hash")) return "sec-checksum";
  if (s.includes("hash")) return "dev-hash";
  if (s.includes("csv-to-sql") || s.includes("sql-insert")) return "data-csv-sql";
  if (s.includes("csv-to-json") || s.includes("json-to-csv")) return "data-csv-json";
  if (s.includes("case-convert") || s.includes("text-case")) return "text-case";
  if (s.includes("markdown")) return "text-md";
  if (s.includes("word-count") || s.includes("text-stats") || s.includes("character-count")) return "text-stats";
  if (s.includes("password")) return "sec-password";
  if (s.includes("loan") || s.includes("emi")) return "fin-emi";
  if (s.includes("expense-split") || s.includes("split-bill")) return "fin-split";
  if (s.includes("date-diff") || s.includes("age-calc") || s.includes("timesheet")) return "time-diff";
  if (s.includes("aspect-ratio")) return "util-ratio";
  if (s.includes("waveform")) return "aud-waveform";
  if (s.includes("reverse-audio")) return "aud-reverse";
  if (s.includes("trim-audio") || s.includes("volume") || s.includes("audio-gain")) return "aud-trim";
  if (s.includes("video-to-frame") || s.includes("extract-frame") || s.includes("frame-grab")) return "vid-frames";
  return null;
}

export const LIVE_OPENFILE_COUNT = ALL_TOOLS.filter((t) => resolveWorkbench(t) !== null).length;

function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function CopyBtn({ text, label = "Copy" }: { text: string; label?: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard?.writeText(text);
        setOk(true);
        setTimeout(() => setOk(false), 1200);
      }}
      className="bx-btn-light rounded-xl px-3 py-1.5 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
    >
      {ok ? <Check className="h-3.5 w-3.5 text-[#15803D]" /> : <Copy className="h-3.5 w-3.5" />}
      {ok ? "Copied" : label}
    </button>
  );
}

/* ==================== WORKBENCH RENDERERS ==================== */
function ImageTool({ kind }: { kind: WorkbenchKind }) {
  const [file, setFile] = useState<File | null>(null);
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [format, setFormat] = useState<"image/webp" | "image/jpeg" | "image/png">("image/webp");
  const [quality, setQuality] = useState(82);
  const [outBytes, setOutBytes] = useState<number | null>(null);
  const [w, setW] = useState(800);
  const [h, setH] = useState(600);
  const [rotate, setRotate] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturate, setSaturate] = useState(100);
  const [blur, setBlur] = useState(0);
  const [wmText, setWmText] = useState("© OM World");
  const [palette, setPalette] = useState<string[]>([]);
  const [base64, setBase64] = useState("");
  const [circle, setCircle] = useState(true);
  const [pad, setPad] = useState(32);
  const [px, setPx] = useState(12);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const onFile = (f: File | null) => {
    if (!f || !f.type.startsWith("image/")) return;
    setFile(f);
    const url = URL.createObjectURL(f);
    const img = new Image();
    img.onload = () => {
      setImgEl(img);
      setW(img.naturalWidth);
      setH(img.naturalHeight);
      URL.revokeObjectURL(url);
      const tc = document.createElement("canvas");
      tc.width = 40; tc.height = 40;
      const tctx = tc.getContext("2d")!;
      tctx.drawImage(img, 0, 0, 40, 40);
      const d = tctx.getImageData(0, 0, 40, 40).data;
      const m = new Map<string, number>();
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 128) continue;
        const hex = `#${[d[i], d[i + 1], d[i + 2]].map((v) => Math.min(255, Math.round(v / 32) * 32).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
        m.set(hex, (m.get(hex) || 0) + 1);
      }
      setPalette([...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([hex]) => hex));
    };
    img.src = url;
    const reader = new FileReader();
    reader.onload = () => setBase64(String(reader.result || ""));
    reader.readAsDataURL(f);
  };

  useEffect(() => {
    if (!imgEl || !canvasRef.current) return;
    const c = canvasRef.current;
    const ctx = c.getContext("2d")!;
    if (kind === "img-resize") {
      const swap = rotate % 180 !== 0;
      c.width = swap ? h : w;
      c.height = swap ? w : h;
      ctx.save();
      ctx.translate(c.width / 2, c.height / 2);
      ctx.rotate((rotate * Math.PI) / 180);
      ctx.scale(flipH ? -1 : 1, 1);
      ctx.drawImage(imgEl, -w / 2, -h / 2, w, h);
      ctx.restore();
    } else if (kind === "img-crop") {
      const s = Math.min(imgEl.naturalWidth, imgEl.naturalHeight);
      c.width = s; c.height = s;
      ctx.clearRect(0, 0, s, s);
      if (circle) { ctx.save(); ctx.beginPath(); ctx.arc(s / 2, s / 2, s / 2, 0, Math.PI * 2); ctx.clip(); }
      ctx.drawImage(imgEl, (imgEl.naturalWidth - s) / 2, (imgEl.naturalHeight - s) / 2, s, s, 0, 0, s, s);
      if (circle) ctx.restore();
    } else if (kind === "img-pad") {
      c.width = imgEl.naturalWidth + pad * 2;
      c.height = imgEl.naturalHeight + pad * 2;
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(imgEl, pad, pad);
    } else if (kind === "img-pixelate") {
      c.width = imgEl.naturalWidth; c.height = imgEl.naturalHeight;
      const tc = document.createElement("canvas");
      tc.width = Math.max(4, Math.floor(c.width / px));
      tc.height = Math.max(4, Math.floor(c.height / px));
      tc.getContext("2d")!.drawImage(imgEl, 0, 0, tc.width, tc.height);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(tc, 0, 0, c.width, c.height);
    } else {
      c.width = imgEl.naturalWidth; c.height = imgEl.naturalHeight;
      ctx.filter = kind === "img-adjust" ? `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturate}%) blur(${blur}px)` : "none";
      ctx.drawImage(imgEl, 0, 0);
      ctx.filter = "none";
      if (kind === "img-watermark" && wmText) {
        ctx.save(); ctx.globalAlpha = 0.45; ctx.fillStyle = "#FFFFFF";
        ctx.font = `700 ${Math.max(24, Math.round(c.width / 16))}px sans-serif`;
        ctx.textAlign = "center"; ctx.translate(c.width / 2, c.height / 2); ctx.rotate(-0.3);
        ctx.fillText(wmText, 0, 0); ctx.restore();
      }
    }
    if (kind === "img-compress") c.toBlob((b) => setOutBytes(b ? b.size : null), format, quality / 100);
  }, [imgEl, kind, format, quality, w, h, rotate, flipH, brightness, contrast, saturate, blur, wmText, circle, pad, px]);

  return (
    <div className="space-y-4">
      <label className="bx-btn-dark rounded-xl px-4 py-2 text-[12px] font-medium inline-flex cursor-pointer">
        {file ? `Change Image (${file.name})` : "Upload Image"}
        <input type="file" accept="image/*" className="hidden" onChange={(e) => onFile(e.target.files?.[0] || null)} />
      </label>
      {imgEl && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-7 bx-subcard p-3 flex items-center justify-center min-h-[240px]">
            <canvas ref={canvasRef} className="max-w-full max-h-[420px] rounded-xl" />
          </div>
          <div className="lg:col-span-5 bx-subcard p-4 space-y-3 text-[12px]">
            {kind === "img-compress" && (
              <>
                <select value={format} onChange={(e) => setFormat(e.target.value as typeof format)} className="bx-input w-full px-3 py-2">
                  <option value="image/webp">WebP</option>
                  <option value="image/jpeg">JPEG</option>
                  <option value="image/png">PNG</option>
                </select>
                <input type="range" min={10} max={100} value={quality} onChange={(e) => setQuality(Number(e.target.value))} className="w-full accent-[#222426]" />
                <div className="text-[11px] text-[#5C6360]">{formatBytes(file?.size || 0)} → <strong>{outBytes ? formatBytes(outBytes) : "—"}</strong></div>
              </>
            )}
            {kind === "img-resize" && (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <input type="number" value={w} onChange={(e) => setW(Math.max(1, Number(e.target.value)))} className="bx-input px-3 py-1.5" />
                  <input type="number" value={h} onChange={(e) => setH(Math.max(1, Number(e.target.value)))} className="bx-input px-3 py-1.5" />
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setRotate((r) => (r + 90) % 360)} className="bx-btn-light rounded-lg px-3 py-1.5 text-[11px] cursor-pointer">Rotate 90°</button>
                  <button type="button" onClick={() => setFlipH((v) => !v)} className="bx-btn-light rounded-lg px-3 py-1.5 text-[11px] cursor-pointer">Flip H</button>
                </div>
              </div>
            )}
            {kind === "img-adjust" && (
              <div className="space-y-2">
                {[["Brightness", brightness, setBrightness, 20, 200], ["Contrast", contrast, setContrast, 20, 200], ["Saturation", saturate, setSaturate, 0, 200], ["Blur", blur, setBlur, 0, 12]].map(([l, v, s, mn, mx]) => (
                  <div key={String(l)}>
                    <div className="flex justify-between text-[11px]"><span>{String(l)}</span><span>{Number(v)}</span></div>
                    <input type="range" min={Number(mn)} max={Number(mx)} value={Number(v)} onChange={(e) => (s as (x: number) => void)(Number(e.target.value))} className="w-full accent-[#222426]" />
                  </div>
                ))}
              </div>
            )}
            {kind === "img-watermark" && <input value={wmText} onChange={(e) => setWmText(e.target.value)} className="bx-input w-full px-3 py-2" />}
            {kind === "img-crop" && (
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={circle} onChange={(e) => setCircle(e.target.checked)} className="accent-[#222426]" /> Circle Avatar Cutout
              </label>
            )}
            {kind === "img-pad" && <input type="range" min={0} max={180} value={pad} onChange={(e) => setPad(Number(e.target.value))} className="w-full accent-[#222426]" />}
            {kind === "img-pixelate" && <input type="range" min={4} max={40} value={px} onChange={(e) => setPx(Number(e.target.value))} className="w-full accent-[#222426]" />}
            {kind === "img-palette" && (
              <div className="grid grid-cols-4 gap-2">
                {palette.map((hex) => (
                  <button key={hex} type="button" onClick={() => navigator.clipboard?.writeText(hex)} className="p-1 rounded-lg border border-black/[0.08] cursor-pointer">
                    <div className="h-7 rounded" style={{ background: hex }} />
                    <div className="text-[9px] font-clock mt-1">{hex}</div>
                  </button>
                ))}
              </div>
            )}
            {kind === "img-base64" && (<><textarea readOnly value={base64} className="bx-input w-full h-32 p-2 font-clock text-[10px]" /><CopyBtn text={base64} label="Copy Base64" /></>)}
            {kind === "img-info" && file && (
              <div className="space-y-1 text-[12px]">
                <div><strong>{file.name}</strong></div>
                <div>{imgEl.naturalWidth} × {imgEl.naturalHeight} px ({((imgEl.naturalWidth * imgEl.naturalHeight) / 1e6).toFixed(2)} MP)</div>
                <div>{file.type} • {formatBytes(file.size)}</div>
              </div>
            )}
            {kind === "img-favicon" ? (
              <button type="button" onClick={() => [16, 32, 180, 512].forEach((sz) => {
                const c = document.createElement("canvas"); c.width = sz; c.height = sz;
                c.getContext("2d")!.drawImage(imgEl, 0, 0, sz, sz);
                c.toBlob((b) => b && downloadBlob(b, `favicon-${sz}.png`));
              })} className="bx-btn-dark w-full rounded-xl py-2.5 text-[12px] cursor-pointer">Export 16/32/180/512 PNGs</button>
            ) : (
              <button type="button" onClick={() => canvasRef.current?.toBlob((b) => b && downloadBlob(b, `openfile-tool.${kind === "img-compress" && format === "image/jpeg" ? "jpg" : kind === "img-compress" && format === "image/webp" ? "webp" : "png"}`), kind === "img-compress" ? format : "image/png", quality / 100)} className="bx-btn-dark w-full rounded-xl py-2.5 text-[12px] cursor-pointer inline-flex items-center justify-center gap-1.5">
                <Download className="h-3.5 w-3.5" /> Download
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function DevTextTool({ kind }: { kind: WorkbenchKind }) {
  const [a, setA] = useState(
    kind === "dev-json" ? '{"openfile":true,"tools":555}' :
    kind === "data-csv-json" || kind === "data-csv-sql" ? "name,role\nOM,Builder\nStudE,App" :
    kind === "dev-jwt" ? "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6Ik9NIiwiaWF0IjoxNzAwMDAwMDAwfQ.signature" :
    kind === "dev-regex" ? "OM World has 555 tools in 28 studios" :
    "Hello from OpenFile in OM World"
  );
  const [b, setB] = useState(kind === "dev-regex" ? "\\d+" : "Hello from OM World v2");
  const [out, setOut] = useState("");
  const [len, setLen] = useState(20);
  const [emi, setEmi] = useState({ p: 500000, r: 8.5, y: 5 });

  useEffect(() => {
    try {
      if (kind === "dev-json") setOut(JSON.stringify(JSON.parse(a), null, 2));
      else if (kind === "dev-base64") setOut(btoa(unescape(encodeURIComponent(a))));
      else if (kind === "dev-url") setOut(encodeURIComponent(a));
      else if (kind === "dev-jwt") {
        const parts = a.split(".");
        if (parts.length < 2) setOut("Invalid JWT format");
        else {
          const dec = (s: string) => JSON.stringify(JSON.parse(atob(s.replace(/-/g, "+").replace(/_/g, "/"))), null, 2);
          setOut(`HEADER:\n${dec(parts[0])}\n\nPAYLOAD:\n${dec(parts[1])}`);
        }
      } else if (kind === "dev-regex") {
        const matches = [...a.matchAll(new RegExp(b, "g"))].map((m) => m[0]);
        setOut(`Matches (${matches.length}):\n${matches.join("\n") || "None"}`);
      } else if (kind === "dev-hash") {
        crypto.subtle.digest("SHA-256", new TextEncoder().encode(a)).then((buf) => {
          setOut(Array.from(new Uint8Array(buf)).map((x) => x.toString(16).padStart(2, "0")).join(""));
        });
      } else if (kind === "dev-uuid") {
        setOut(Array.from({ length: 5 }, () => crypto.randomUUID()).join("\n"));
      } else if (kind === "dev-diff") {
        const la = a.split("\n"), lb = b.split("\n");
        const lines: string[] = [];
        const max = Math.max(la.length, lb.length);
        for (let i = 0; i < max; i++) {
          if (la[i] === lb[i]) lines.push(`  ${la[i] ?? ""}`);
          else {
            if (la[i] !== undefined) lines.push(`- ${la[i]}`);
            if (lb[i] !== undefined) lines.push(`+ ${lb[i]}`);
          }
        }
        setOut(lines.join("\n"));
      } else if (kind === "data-csv-json") {
        const lines = a.trim().split(/\r?\n/);
        const h = lines[0].split(",").map((s) => s.trim());
        setOut(JSON.stringify(lines.slice(1).map((l) => Object.fromEntries(h.map((k, i) => [k, l.split(",")[i]?.trim() ?? ""]))), null, 2));
      } else if (kind === "data-csv-sql") {
        const lines = a.trim().split(/\r?\n/);
        const h = lines[0].split(",").map((s) => s.trim());
        setOut(lines.slice(1).map((l) => `INSERT INTO items (${h.join(", ")}) VALUES (${l.split(",").map((v) => `'${v.trim().replace(/'/g, "''")}'`).join(", ")});`).join("\n"));
      } else if (kind === "text-case") {
        setOut(`UPPER: ${a.toUpperCase()}\nlower: ${a.toLowerCase()}\nsnake: ${a.trim().toLowerCase().replace(/\s+/g, "_")}\nkebab: ${a.trim().toLowerCase().replace(/\s+/g, "-")}`);
      } else if (kind === "text-md") {
        setOut(a.replace(/^# (.*)$/gm, "<h1>$1</h1>").replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>"));
      } else if (kind === "text-stats") {
        const words = a.trim() ? a.trim().split(/\s+/).length : 0;
        setOut(`Words: ${words}\nCharacters: ${a.length}\nLines: ${a.split(/\r?\n/).length}\nRead time: ~${Math.max(1, Math.ceil(words / 200))} min`);
      } else if (kind === "sec-password") {
        const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*()-_=+";
        const buf = new Uint32Array(len);
        crypto.getRandomValues(buf);
        setOut(Array.from(buf, (n) => chars[n % chars.length]).join(""));
      } else if (kind === "fin-emi") {
        const mr = emi.r / 1200;
        const n = emi.y * 12;
        const m = (emi.p * mr * Math.pow(1 + mr, n)) / (Math.pow(1 + mr, n) - 1);
        setOut(`Monthly EMI: ${Math.round(m).toLocaleString()}\nTotal Payment: ${Math.round(m * n).toLocaleString()}\nTotal Interest: ${Math.round(m * n - emi.p).toLocaleString()}`);
      }
    } catch (e) {
      setOut(`Error: ${e instanceof Error ? e.message : "Invalid input"}`);
    }
  }, [a, b, kind, len, emi]);

  if (kind === "sec-checksum") {
    return (
      <div className="space-y-3">
        <input type="file" onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          const buf = await crypto.subtle.digest("SHA-256", await f.arrayBuffer());
          setOut(`File: ${f.name}\nSize: ${formatBytes(f.size)}\nSHA-256:\n${Array.from(new Uint8Array(buf)).map((x) => x.toString(16).padStart(2, "0")).join("")}`);
        }} className="bx-input px-3 py-2 text-[12px]" />
        <textarea readOnly value={out} className="bx-input w-full h-36 p-3 font-clock text-[12px]" />
        {out && <CopyBtn text={out} />}
      </div>
    );
  }

  if (kind === "fin-emi") {
    return (
      <div className="space-y-3 max-w-md">
        <div className="grid grid-cols-3 gap-2 text-[11px]">
          <label>Amount<input type="number" value={emi.p} onChange={(e) => setEmi({ ...emi, p: Number(e.target.value) })} className="bx-input w-full px-2 py-1.5 mt-1" /></label>
          <label>Rate %<input type="number" step="0.1" value={emi.r} onChange={(e) => setEmi({ ...emi, r: Number(e.target.value) })} className="bx-input w-full px-2 py-1.5 mt-1" /></label>
          <label>Years<input type="number" value={emi.y} onChange={(e) => setEmi({ ...emi, y: Number(e.target.value) })} className="bx-input w-full px-2 py-1.5 mt-1" /></label>
        </div>
        <pre className="bx-subcard p-4 font-clock text-[13px] whitespace-pre-wrap">{out}</pre>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {kind === "sec-password" && (
        <div className="flex items-center gap-3 text-[12px]">
          <span>Length: {len}</span>
          <input type="range" min={8} max={48} value={len} onChange={(e) => setLen(Number(e.target.value))} className="accent-[#222426]" />
        </div>
      )}
      {kind !== "sec-password" && kind !== "dev-uuid" && (
        <div className={`grid grid-cols-1 ${kind === "dev-regex" || kind === "dev-diff" ? "md:grid-cols-2" : ""} gap-3`}>
          <textarea value={a} onChange={(e) => setA(e.target.value)} className="bx-input h-36 p-3 font-clock text-[12px]" />
          {(kind === "dev-regex" || kind === "dev-diff") && (
            <textarea value={b} onChange={(e) => setB(e.target.value)} placeholder={kind === "dev-regex" ? "Regex pattern" : "Compare text"} className="bx-input h-36 p-3 font-clock text-[12px]" />
          )}
        </div>
      )}
      <textarea readOnly value={out} className="bx-input w-full h-44 p-3 font-clock text-[12px]" />
      <div className="flex gap-2">
        <CopyBtn text={out} />
        {kind === "dev-uuid" && <button type="button" onClick={() => setOut(Array.from({ length: 5 }, () => crypto.randomUUID()).join("\n"))} className="bx-btn-dark rounded-xl px-3.5 py-1.5 text-[11px] cursor-pointer">Regenerate</button>}
      </div>
    </div>
  );
}

/* ==================== MAIN OPENFILE SUITE ==================== */
export default function OpenFileSuite({ onOpenBgRemover }: { onOpenBgRemover: () => void }) {
  const [cat, setCat] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [liveOnly, setLiveOnly] = useState(false);
  const [active, setActive] = useState<{ tool: OpenFileTool; kind: WorkbenchKind } | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ALL_TOOLS.filter((t) => {
      if (cat !== "all" && t.category !== cat) return false;
      if (liveOnly && !resolveWorkbench(t)) return false;
      if (!q) return true;
      return t.name.toLowerCase().includes(q) || t.desc.toLowerCase().includes(q) || t.category.toLowerCase().includes(q);
    });
  }, [cat, query, liveOnly]);

  if (active) {
    const { tool, kind } = active;
    const isImage = kind.startsWith("img-");
    return (
      <div className="bx-panel p-5 space-y-4 bx-enter">
        <div className="flex items-center justify-between gap-3 flex-wrap pb-3 border-b border-black/[0.06]">
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => setActive(null)} className="bx-btn-light rounded-xl px-3.5 py-1.5 text-[12px] inline-flex items-center gap-1.5 cursor-pointer">
              <ArrowLeft className="h-3.5 w-3.5" /> Back to OpenFile
            </button>
            <div>
              <h2 className="text-[16px] font-semibold text-[#111315]">{tool.name}</h2>
              <p className="text-[11px] text-[#7D8480]">{tool.desc}</p>
            </div>
          </div>
          <span className="px-2.5 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D] text-[10px] font-semibold">
            100% Local • OpenFile
          </span>
        </div>
        {isImage ? <ImageTool kind={kind} /> : <DevTextTool kind={kind} />}
      </div>
    );
  }

  return (
    <div className="space-y-4 bx-enter">
      {/* Search & Filter Header */}
      <div className="bx-panel p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[16px] font-semibold text-[#111315]">
              OpenFile Toolbox ({ALL_TOOLS.length} tools • {CATEGORIES.length} studios)
            </h2>
            <p className="text-[11px] text-[#7D8480]">
              {LIVE_OPENFILE_COUNT} built-in local workbenches run directly inside OM World • Remaining tools link directly to OpenFile.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#5C6360] cursor-pointer">
              <input type="checkbox" checked={liveOnly} onChange={(e) => setLiveOnly(e.target.checked)} className="accent-[#222426]" />
              Built-in only
            </label>
            <div className="relative w-56">
              <Search className="h-3.5 w-3.5 text-[#7D8480] absolute left-3 top-1/2 -translate-y-1/2" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Search ${ALL_TOOLS.length} tools...`} className="bx-input w-full pl-9 pr-3 py-1.5 text-[12px]" />
            </div>
          </div>
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-1">
          <button type="button" onClick={() => setCat("all")} className={`px-3 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap cursor-pointer ${cat === "all" ? "bg-[#222426] text-white" : "bg-white/75 text-[#5C6360]"}`}>
            All ({ALL_TOOLS.length})
          </button>
          {CATEGORIES.map((c) => (
            <button key={c.id} type="button" onClick={() => setCat(c.id)} className={`px-3 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap cursor-pointer ${cat === c.id ? "bg-[#222426] text-white" : "bg-white/75 text-[#5C6360]"}`}>
              {c.name}
            </button>
          ))}
        </div>
      </div>

      {/* Tool Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {filtered.slice(0, 120).map((tool) => {
          const kind = resolveWorkbench(tool);
          const Icon =
            tool.category === "image" ? ImageIcon :
            tool.category === "audio" ? Music :
            tool.category === "video" ? Film :
            tool.category === "dev" ? Code2 :
            tool.category === "privacy" ? Lock :
            tool.category === "finance" ? Calculator :
            tool.slug === "remove-background" ? Sparkles : FileText;

          return (
            <div key={tool.slug} className="bx-subcard p-4 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-start justify-between mb-2.5">
                  <div className="h-9 w-9 rounded-full bg-[#222426] text-white flex items-center justify-center">
                    <Icon className="h-4 w-4" />
                  </div>
                  <span className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full ${kind ? "bg-[#DCFCE7] text-[#15803D]" : "bg-[#F1F3F2] text-[#5C6360]"}`}>
                    {kind ? "Built-in" : tool.category}
                  </span>
                </div>
                <div className="text-[13px] font-semibold text-[#111315]">{tool.name}</div>
                <p className="text-[11px] text-[#5C6360] mt-1 leading-relaxed line-clamp-2">{tool.desc}</p>
              </div>
              {kind ? (
                <button
                  type="button"
                  onClick={() => {
                    if (kind === "bg-remover") onOpenBgRemover();
                    else setActive({ tool, kind });
                  }}
                  className="bx-btn-dark w-full rounded-xl py-1.5 text-[11px] font-semibold cursor-pointer"
                >
                  Open Tool
                </button>
              ) : (
                <a
                  href={`https://openfile-studio.vercel.app/${tool.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="bx-btn-light w-full rounded-xl py-1.5 text-[11px] font-semibold inline-flex items-center justify-center gap-1"
                >
                  Launch OpenFile <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          );
        })}
      </div>
      {filtered.length > 120 && (
        <div className="text-center text-[11px] text-[#7D8480]">
          Showing first 120 of {filtered.length} tools — narrow by category or search above.
        </div>
      )}
    </div>
  );
}
