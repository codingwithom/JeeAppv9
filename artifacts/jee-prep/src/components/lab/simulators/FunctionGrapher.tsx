import React, { useEffect, useMemo, useRef, useState } from "react";
import { Plus, Trash2, ZoomIn, ZoomOut, Move, Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { useAppContext } from "@/context/AppContext";
import {
  compileExpression,
  differentiateAst,
  evaluateAst,
  formatAst,
  numericalDerivative,
  numericalSecondDerivative,
  simpsonIntegral,
  tryAntiderivative,
  findRoots,
  findCriticalPoints,
  findInflectionPoints,
  findIntersections,
  analyzeIntervals,
} from "@/lib/lab/mathEngine";
import { SimulatorWorkspace } from "../SimulatorWorkspace";
import type { SimulatorMeta } from "../simulatorRegistry";

interface FuncEntry {
  id: string;
  expr: string;
  color: string;
  visible: boolean;
}

const DEFAULT_FUNCS: FuncEntry[] = [
  { id: "f1", expr: "x^3 - 3x", color: "#0ea5e9", visible: true },
  { id: "f2", expr: "sin(x)", color: "#f97316", visible: true },
];

const PALETTE = ["#0ea5e9", "#f97316", "#10b981", "#a855f7", "#ef4444", "#eab308"];
const PRESETS = ["x^3 - 3x", "sin(x)/x", "x^2", "e^x", "ln(x)", "tan(x)", "cos(2x)*e^(-0.2*x)"];

export interface SimulatorProps {
  meta: SimulatorMeta;
  isFavourite: boolean;
  onToggleFavourite: () => void;
  onBack: () => void;
  completedChallenges: string[];
  onCompleteChallenge: (id: string) => void;
}

export default function FunctionGrapher(props: SimulatorProps) {
  const { theme } = useAppContext();
  const isDark = theme === "dark";
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [funcs, setFuncs] = useState<FuncEntry[]>(DEFAULT_FUNCS);
  const [activeId, setActiveId] = useState("f1");
  const [xMin, setXMin] = useState(-6);
  const [xMax, setXMax] = useState(6);
  const [yMin, setYMin] = useState(-5);
  const [yMax, setYMax] = useState(5);

  const [showGrid, setShowGrid] = useState(true);
  const [showDerivative, setShowDerivative] = useState(true);
  const [showSecondDeriv, setShowSecondDeriv] = useState(false);
  const [showTangent, setShowTangent] = useState(true);
  const [tangentX, setTangentX] = useState(0.5);
  const [showIntegral, setShowIntegral] = useState(false);
  const [intA, setIntA] = useState(-1);
  const [intB, setIntB] = useState(2);

  const dragRef = useRef<{ x: number; y: number; xMin: number; xMax: number; yMin: number; yMax: number } | null>(null);

  const compiled = useMemo(() => {
    return funcs.map((f) => {
      const c = compileExpression(f.expr);
      const dAst = c.ok && c.ast ? differentiateAst(c.ast) : null;
      const d2Ast = dAst ? differentiateAst(dAst) : null;
      const fn = c.fn;
      const dfn = dAst ? (x: number) => evaluateAst(dAst, x) : fn ? (x: number) => numericalDerivative(fn, x) : undefined;
      const d2fn = d2Ast ? (x: number) => evaluateAst(d2Ast, x) : fn ? (x: number) => numericalSecondDerivative(fn, x) : undefined;
      return {
        ...f,
        ok: c.ok,
        error: c.error,
        fn,
        dfn,
        d2fn,
        dLabel: dAst ? formatAst(dAst) : "Numerical central diff",
        d2Label: d2Ast ? formatAst(d2Ast) : "Numerical 2nd diff",
        isSymbolic: Boolean(dAst),
        antiderivative: tryAntiderivative(f.expr),
      };
    });
  }, [funcs]);

  const active = compiled.find((c) => c.id === activeId) ?? compiled[0];

  const analysis = useMemo(() => {
    if (!active?.ok || !active.fn || !active.dfn || !active.d2fn) return null;
    const roots = findRoots(active.fn, xMin, xMax);
    const crits = findCriticalPoints(active.fn, active.dfn, xMin, xMax);
    const inflections = findInflectionPoints(active.fn, active.d2fn, xMin, xMax);
    const intervals = analyzeIntervals(active.dfn, xMin, xMax);
    const yIntercept = active.fn(0);
    const integral = showIntegral ? simpsonIntegral(active.fn, intA, intB) : null;
    const others = compiled.filter((c) => c.id !== active.id && c.visible && c.ok && c.fn);
    const intersections = others.flatMap((o) =>
      findIntersections(active.fn!, o.fn!, xMin, xMax).map((pt) => ({ ...pt, withExpr: o.expr }))
    );
    return { roots, crits, inflections, intervals, yIntercept, integral, intersections };
  }, [active, compiled, xMin, xMax, showIntegral, intA, intB]);

  // Draw Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(300, Math.round(rect.width));
    const h = Math.max(260, Math.round(rect.height));
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    ctx.fillStyle = isDark ? "#07131d" : "#f7fbff";
    ctx.fillRect(0, 0, w, h);

    const toPxX = (x: number) => ((x - xMin) / (xMax - xMin)) * w;
    const toPxY = (y: number) => ((yMax - y) / (yMax - yMin)) * h;

    // Grid
    const spanX = xMax - xMin;
    const step = spanX > 25 ? 5 : spanX > 12 ? 2 : spanX > 4 ? 1 : 0.5;
    if (showGrid) {
      ctx.strokeStyle = isDark ? "rgba(148,163,184,0.14)" : "rgba(14,116,144,0.12)";
      ctx.lineWidth = 1;
      for (let x = Math.ceil(xMin / step) * step; x <= xMax; x += step) {
        const px = toPxX(x);
        ctx.beginPath();
        ctx.moveTo(px, 0);
        ctx.lineTo(px, h);
        ctx.stroke();
      }
      for (let y = Math.ceil(yMin / step) * step; y <= yMax; y += step) {
        const py = toPxY(y);
        ctx.beginPath();
        ctx.moveTo(0, py);
        ctx.lineTo(w, py);
        ctx.stroke();
      }
    }

    // Axes
    ctx.strokeStyle = isDark ? "rgba(226,232,240,0.45)" : "rgba(15,23,42,0.5)";
    ctx.lineWidth = 1.5;
    if (yMin <= 0 && yMax >= 0) {
      const py = toPxY(0);
      ctx.beginPath();
      ctx.moveTo(0, py);
      ctx.lineTo(w, py);
      ctx.stroke();
    }
    if (xMin <= 0 && xMax >= 0) {
      const px = toPxX(0);
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, h);
      ctx.stroke();
    }

    // Tick labels
    ctx.fillStyle = isDark ? "rgba(148,163,184,0.8)" : "rgba(30,41,59,0.7)";
    ctx.font = "10px monospace";
    const axisY = Math.min(h - 14, Math.max(12, toPxY(0) + 12));
    for (let x = Math.ceil(xMin / step) * step; x <= xMax; x += step) {
      if (Math.abs(x) < 1e-6) continue;
      ctx.fillText(Number(x.toFixed(1)).toString(), toPxX(x) + 2, axisY);
    }
    const axisX = Math.min(w - 28, Math.max(4, toPxX(0) + 4));
    for (let y = Math.ceil(yMin / step) * step; y <= yMax; y += step) {
      if (Math.abs(y) < 1e-6) continue;
      ctx.fillText(Number(y.toFixed(1)).toString(), axisX, toPxY(y) - 2);
    }

    // Integral Shading for active function
    if (showIntegral && active?.ok && active.fn) {
      const lo = Math.min(intA, intB);
      const hi = Math.max(intA, intB);
      const samples = 180;
      ctx.fillStyle = "rgba(14,165,233,0.22)";
      ctx.beginPath();
      ctx.moveTo(toPxX(lo), toPxY(0));
      for (let i = 0; i <= samples; i++) {
        const x = lo + ((hi - lo) * i) / samples;
        const y = active.fn(x);
        if (Number.isFinite(y)) {
          ctx.lineTo(toPxX(x), toPxY(Math.max(yMin - 2, Math.min(yMax + 2, y))));
        }
      }
      ctx.lineTo(toPxX(hi), toPxY(0));
      ctx.closePath();
      ctx.fill();
    }

    const plotCurve = (fn: (x: number) => number, color: string, width: number, dashed = false) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      if (dashed) ctx.setLineDash([6, 4]);
      ctx.beginPath();
      let penDown = false;
      let prevY = 0;
      const steps = Math.max(400, w);
      for (let i = 0; i <= steps; i++) {
        const x = xMin + ((xMax - xMin) * i) / steps;
        const y = fn(x);
        if (!Number.isFinite(y) || Math.abs(y) > 1e5) {
          penDown = false;
          continue;
        }
        const py = toPxY(y);
        if (!penDown || Math.abs(y - prevY) > (yMax - yMin) * 1.5) {
          ctx.moveTo(toPxX(x), py);
          penDown = true;
        } else {
          ctx.lineTo(toPxX(x), py);
        }
        prevY = y;
      }
      ctx.stroke();
      ctx.restore();
    };

    // Plot user functions
    for (const c of compiled) {
      if (c.visible && c.ok && c.fn) {
        plotCurve(c.fn, c.color, c.id === active?.id ? 2.6 : 1.9);
      }
    }

    // Active derivatives
    if (active?.ok && active.dfn && showDerivative) {
      plotCurve(active.dfn, "#a855f7", 1.7, true);
    }
    if (active?.ok && active.d2fn && showSecondDeriv) {
      plotCurve(active.d2fn, "#10b981", 1.4, true);
    }

    // Tangent line
    if (showTangent && active?.ok && active.fn && active.dfn) {
      const y0 = active.fn(tangentX);
      const slope = active.dfn(tangentX);
      if (Number.isFinite(y0) && Number.isFinite(slope)) {
        plotCurve((x) => y0 + slope * (x - tangentX), "#f59e0b", 1.8);
        ctx.fillStyle = "#f59e0b";
        ctx.beginPath();
        ctx.arc(toPxX(tangentX), toPxY(y0), 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    // Highlight roots, extrema, intersections
    if (analysis) {
      const drawDot = (x: number, y: number, color: string, label?: string) => {
        const px = toPxX(x);
        const py = toPxY(y);
        if (px < -10 || px > w + 10 || py < -10 || py > h + 10) return;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(px, py, 4, 0, Math.PI * 2);
        ctx.fill();
        if (label) {
          ctx.fillStyle = isDark ? "#e2e8f0" : "#0f172a";
          ctx.font = "bold 10px monospace";
          ctx.fillText(label, px + 6, py - 6);
        }
      };
      analysis.roots.forEach((r) => drawDot(r, 0, "#ef4444"));
      analysis.crits.forEach((cp) =>
        drawDot(cp.x, cp.y, cp.kind === "local_max" ? "#10b981" : "#3b82f6", cp.kind === "local_max" ? "max" : cp.kind === "local_min" ? "min" : "")
      );
      analysis.intersections.forEach((pt) => drawDot(pt.x, pt.y, "#f43f5e", "∩"));
    }
  }, [compiled, active, analysis, xMin, xMax, yMin, yMax, showGrid, showDerivative, showSecondDeriv, showTangent, tangentX, showIntegral, intA, intB, isDark]);

  const handleReset = () => {
    setFuncs(DEFAULT_FUNCS);
    setActiveId("f1");
    setXMin(-6); setXMax(6); setYMin(-5); setYMax(5);
    setTangentX(0.5); setIntA(-1); setIntB(2);
    setShowDerivative(true); setShowSecondDeriv(false); setShowIntegral(false);
  };

  const handleZoom = (factor: number) => {
    const cx = (xMin + xMax) / 2;
    const cy = (yMin + yMax) / 2;
    const hx = ((xMax - xMin) / 2) * factor;
    const hy = ((yMax - yMin) / 2) * factor;
    setXMin(cx - hx); setXMax(cx + hx);
    setYMin(cy - hy); setYMax(cy + hy);
  };

  const handleExport = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = "function-graph.png";
    a.click();
  };

  const slopeNow = active?.ok && active.dfn ? active.dfn(tangentX) : NaN;
  const valNow = active?.ok && active.fn ? active.fn(tangentX) : NaN;

  return (
    <SimulatorWorkspace
      {...props}
      onReset={handleReset}
      onExport={handleExport}
      controlsPanel={
        <div className="space-y-4 text-xs">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-foreground">Functions</span>
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs rounded-lg gap-1"
                onClick={() => {
                  const id = `f${Date.now()}`;
                  const color = PALETTE[funcs.length % PALETTE.length];
                  setFuncs([...funcs, { id, expr: "cos(x)", color, visible: true }]);
                  setActiveId(id);
                }}
              >
                <Plus className="w-3 h-3" /> Add
              </Button>
            </div>

            <div className="space-y-2">
              {compiled.map((f) => (
                <div
                  key={f.id}
                  onClick={() => setActiveId(f.id)}
                  className={`p-2 rounded-xl border transition-all space-y-1 cursor-pointer ${
                    active?.id === f.id ? "border-primary bg-primary/5" : "border-border/70 bg-muted/20"
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: f.color }} />
                    <Input
                      value={f.expr}
                      onChange={(e) => setFuncs((prev) => prev.map((x) => (x.id === f.id ? { ...x, expr: e.target.value } : x)))}
                      className="h-7 font-mono text-xs bg-background"
                      placeholder="e.g. sin(x)/x"
                    />
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setFuncs((prev) => prev.map((x) => (x.id === f.id ? { ...x, visible: !x.visible } : x)));
                      }}
                      className="p-1 text-muted-foreground hover:text-foreground"
                      title="Toggle visibility"
                    >
                      {f.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    </button>
                    {funcs.length > 1 && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setFuncs((prev) => prev.filter((x) => x.id !== f.id));
                        }}
                        className="p-1 text-muted-foreground hover:text-red-500"
                        title="Remove"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  {!f.ok && <p className="text-xs text-red-500">{f.error}</p>}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-1 pt-1">
              {PRESETS.map((p) => (
                <button
                  key={p}
                  onClick={() => setFuncs((prev) => prev.map((x) => (x.id === active?.id ? { ...x, expr: p } : x)))}
                  className="px-2 py-0.5 rounded-md bg-muted hover:bg-primary/15 text-xs font-mono text-foreground cursor-pointer"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          {/* Calculus Toggles */}
          <div className="space-y-2.5 pt-3 border-t border-border/60">
            <span className="font-bold text-foreground block">Calculus Overlays (Active f)</span>
            <div className="flex items-center justify-between">
              <Label className="text-xs">Show Grid</Label>
              <Switch checked={showGrid} onCheckedChange={setShowGrid} />
            </div>
            <div className="flex items-center justify-between">
              <Label className="text-xs text-purple-500 font-semibold">Show f&apos;(x) (Derivative)</Label>
              <Switch checked={showDerivative} onCheckedChange={setShowDerivative} />
            </div>
            <div className="flex items-center justify-between">
              <Label className="text-xs text-emerald-500 font-semibold">Show f&apos;&apos;(x) (2nd Deriv.)</Label>
              <Switch checked={showSecondDeriv} onCheckedChange={setShowSecondDeriv} />
            </div>
            <div className="flex items-center justify-between">
              <Label className="text-xs text-amber-500 font-semibold">Tangent Line at x₀</Label>
              <Switch checked={showTangent} onCheckedChange={setShowTangent} />
            </div>
            {showTangent && (
              <div className="space-y-1">
                <div className="flex justify-between font-mono text-xs">
                  <span>x₀ = {tangentX.toFixed(2)}</span>
                  <span>f(x₀) = {Number.isFinite(valNow) ? valNow.toFixed(3) : "undef"}</span>
                </div>
                <Slider value={[tangentX]} min={xMin} max={xMax} step={0.05} onValueChange={([v]) => setTangentX(v)} />
                <div className="text-xs font-mono text-amber-600 dark:text-amber-400">
                  Slope f&apos;(x₀) = {Number.isFinite(slopeNow) ? slopeNow.toFixed(4) : "undef"}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              <Label className="text-xs text-sky-500 font-semibold">Definite Integral ∫[a,b]</Label>
              <Switch checked={showIntegral} onCheckedChange={setShowIntegral} />
            </div>
            {showIntegral && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-xs text-muted-foreground">Lower (a)</Label>
                  <Input type="number" step="0.5" value={intA} onChange={(e) => setIntA(Number(e.target.value))} className="h-8 text-xs font-mono" />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">Upper (b)</Label>
                  <Input type="number" step="0.5" value={intB} onChange={(e) => setIntB(Number(e.target.value))} className="h-8 text-xs font-mono" />
                </div>
              </div>
            )}
          </div>

          {/* Live Symbolic & Integral Readouts */}
          {active?.ok && (
            <div className="space-y-2 pt-3 border-t border-border/60 font-mono text-xs">
              <div className="p-2 rounded-lg bg-purple-500/10 border border-purple-500/20">
                <div className="text-xs font-bold text-purple-600 dark:text-purple-300">
                  f&apos;(x) {active.isSymbolic ? "(Symbolic)" : "(Numerical fallback)"}
                </div>
                <div className="break-all text-foreground">{active.dLabel}</div>
              </div>
              <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
                <div className="text-xs font-bold text-emerald-600 dark:text-emerald-300">f&apos;&apos;(x)</div>
                <div className="break-all text-foreground">{active.d2Label}</div>
              </div>
              {showIntegral && analysis?.integral && (
                <div className="p-2 rounded-lg bg-sky-500/10 border border-sky-500/20 space-y-0.5">
                  <div className="text-xs font-bold text-sky-600 dark:text-sky-300">
                    ∫({intA}→{intB}) f(x) dx (Simpson numerical)
                  </div>
                  <div className="text-sm font-black text-foreground">
                    {analysis.integral.valid ? analysis.integral.value.toFixed(5) : "Undefined"}
                  </div>
                  {active.antiderivative && (
                    <div className="text-xs text-muted-foreground">F(x) = {active.antiderivative}</div>
                  )}
                  {analysis.integral.warning && (
                    <div className="text-xs text-amber-500">{analysis.integral.warning}</div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      }
      bottomExtra={
        analysis && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="p-3 rounded-xl border border-border/80 bg-card space-y-1">
              <div className="font-bold text-foreground">Roots &amp; Intercepts</div>
              <div className="font-mono text-xs text-muted-foreground">
                y-int: {Number.isFinite(analysis.yIntercept) ? `(0, ${analysis.yIntercept.toFixed(2)})` : "undef"}
              </div>
              <div className="font-mono text-xs text-red-500">
                Roots: {analysis.roots.length ? analysis.roots.map((r) => r.toFixed(2)).join(", ") : "None in view"}
              </div>
              {analysis.intersections.length > 0 && (
                <div className="font-mono text-xs text-rose-500">
                  ∩: {analysis.intersections.map((p) => `(${p.x.toFixed(2)}, ${p.y.toFixed(2)})`).join(", ")}
                </div>
              )}
            </div>

            <div className="p-3 rounded-xl border border-border/80 bg-card space-y-1">
              <div className="font-bold text-foreground">Extrema &amp; Inflections</div>
              <div className="font-mono text-xs text-muted-foreground space-y-0.5">
                {analysis.crits.length === 0 ? (
                  <div>No critical points in view</div>
                ) : (
                  analysis.crits.slice(0, 4).map((c, i) => (
                    <div key={i}>
                      {c.kind === "local_max" ? "Local Max" : c.kind === "local_min" ? "Local Min" : "Saddle"}: ({c.x.toFixed(2)}, {c.y.toFixed(2)})
                    </div>
                  ))
                )}
                <div>
                  Inflection: {analysis.inflections.length ? analysis.inflections.slice(0, 3).map((p) => `(${p.x.toFixed(2)}, ${p.y.toFixed(2)})`).join(", ") : "None"}
                </div>
              </div>
            </div>

            <div className="p-3 rounded-xl border border-border/80 bg-card space-y-1">
              <div className="font-bold text-foreground">Monotonicity Intervals</div>
              <div className="font-mono text-xs text-emerald-600 dark:text-emerald-400">
                ↑ {analysis.intervals.increasing.length ? analysis.intervals.increasing.map(([a, b]) => `[${a.toFixed(1)}, ${b.toFixed(1)}]`).join(" ") : "—"}
              </div>
              <div className="font-mono text-xs text-amber-600 dark:text-amber-400">
                ↓ {analysis.intervals.decreasing.length ? analysis.intervals.decreasing.map(([a, b]) => `[${a.toFixed(1)}, ${b.toFixed(1)}]`).join(" ") : "—"}
              </div>
            </div>
          </div>
        )
      }
    >
      <div className="relative rounded-2xl border border-border/80 overflow-hidden bg-card shadow-sm">
        <div className="absolute top-3 right-3 z-10 flex items-center gap-1.5">
          <Button variant="secondary" size="sm" className="h-7 w-7 p-0 rounded-lg" onClick={() => handleZoom(0.75)} title="Zoom in">
            <ZoomIn className="w-3.5 h-3.5" />
          </Button>
          <Button variant="secondary" size="sm" className="h-7 w-7 p-0 rounded-lg" onClick={() => handleZoom(1.33)} title="Zoom out">
            <ZoomOut className="w-3.5 h-3.5" />
          </Button>
          <Button
            variant="secondary"
            size="sm"
            className="h-7 px-2 text-xs rounded-lg"
            onClick={() => { setXMin(-6); setXMax(6); setYMin(-5); setYMax(5); }}
          >
            Reset View
          </Button>
        </div>
        <div className="absolute top-3 left-3 z-10 flex items-center gap-1.5 px-2 py-1 rounded-lg bg-card/80 backdrop-blur border border-border/60 text-xs text-muted-foreground">
          <Move className="w-3 h-3" /> Drag to pan · x∈[{xMin.toFixed(1)}, {xMax.toFixed(1)}]
        </div>
        <canvas
          ref={canvasRef}
          className="w-full h-[460px] cursor-grab active:cursor-grabbing block touch-none"
          onPointerDown={(e) => {
            (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId);
            dragRef.current = { x: e.clientX, y: e.clientY, xMin, xMax, yMin, yMax };
          }}
          onPointerMove={(e) => {
            const d = dragRef.current;
            if (!d || !canvasRef.current) return;
            const rect = canvasRef.current.getBoundingClientRect();
            const dx = ((e.clientX - d.x) / rect.width) * (d.xMax - d.xMin);
            const dy = ((e.clientY - d.y) / rect.height) * (d.yMax - d.yMin);
            setXMin(d.xMin - dx); setXMax(d.xMax - dx);
            setYMin(d.yMin + dy); setYMax(d.yMax + dy);
          }}
          onPointerUp={() => { dragRef.current = null; }}
        />
      </div>
    </SimulatorWorkspace>
  );
}
