import React, { useMemo, useRef, useState } from "react";
import { ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { useAppContext } from "@/context/AppContext";
import { computeConicMetrics, type ConicParams, type ConicType } from "@/lib/lab/geometryEngine";
import { SimulatorWorkspace } from "../SimulatorWorkspace";
import type { SimulatorProps } from "./FunctionGrapher";

function buildConicPath(
  m: ReturnType<typeof computeConicMetrics>,
  orientation: "horizontal" | "vertical",
  h: number,
  k: number,
  toX: (x: number) => number,
  toY: (y: number) => number
): string[] {
  const isH = orientation === "horizontal";
  if (m.type === "circle" || m.type === "ellipse") {
    const pts: string[] = [];
    for (let i = 0; i <= 140; i++) {
      const t = (i / 140) * Math.PI * 2;
      const x = h + (isH ? m.a * Math.cos(t) : m.b * Math.cos(t));
      const y = k + (isH ? m.b * Math.sin(t) : m.a * Math.sin(t));
      pts.push(`${i === 0 ? "M" : "L"}${toX(x).toFixed(1)},${toY(y).toFixed(1)}`);
    }
    return [pts.join(" ") + " Z"];
  }
  if (m.type === "parabola") {
    const pts: string[] = [];
    for (let i = -80; i <= 80; i++) {
      const t = i / 12;
      const x = isH ? h + m.a * t * t : h + 2 * m.a * t;
      const y = isH ? k + 2 * m.a * t : k + m.a * t * t;
      pts.push(`${i === -80 ? "M" : "L"}${toX(x).toFixed(1)},${toY(y).toFixed(1)}`);
    }
    return [pts.join(" ")];
  }
  // Hyperbola: 2 branches
  const b1: string[] = [];
  const b2: string[] = [];
  for (let i = -60; i <= 60; i++) {
    const t = i / 20;
    const u = m.a * Math.cosh(t);
    const v = m.b * Math.sinh(t);
    const p1x = h + (isH ? u : v);
    const p1y = k + (isH ? v : u);
    const p2x = h + (isH ? -u : v);
    const p2y = k + (isH ? v : -u);
    b1.push(`${i === -60 ? "M" : "L"}${toX(p1x).toFixed(1)},${toY(p1y).toFixed(1)}`);
    b2.push(`${i === -60 ? "M" : "L"}${toX(p2x).toFixed(1)},${toY(p2y).toFixed(1)}`);
  }
  return [b1.join(" "), b2.join(" ")];
}

export default function ConicSections(props: SimulatorProps) {
  const { theme } = useAppContext();
  const isDark = theme === "dark";
  const svgRef = useRef<SVGSVGElement>(null);

  const [params, setParams] = useState<ConicParams>({
    type: "ellipse", a: 5, b: 4, e: 0.6, h: 0, k: 0, orientation: "horizontal",
  });
  const [compare, setCompare] = useState(false);
  const [params2, setParams2] = useState<ConicParams>({
    type: "hyperbola", a: 3, b: 4, e: 1.5, h: 0, k: 0, orientation: "horizontal",
  });
  const [range, setRange] = useState(11);
  const [showDirectrix, setShowDirectrix] = useState(true);
  const [showLatus, setShowLatus] = useState(true);

  const metrics = useMemo(() => computeConicMetrics(params), [params]);
  const metrics2 = useMemo(() => computeConicMetrics(params2), [params2]);

  const W = 720;
  const H = 460;
  const scale = Math.min(W, H) / (2 * range);
  const toX = (x: number) => W / 2 + x * scale;
  const toY = (y: number) => H / 2 - y * scale;

  const paths1 = buildConicPath(metrics, params.orientation, params.h, params.k, toX, toY);
  const paths2 = compare ? buildConicPath(metrics2, params2.orientation, params2.h, params2.k, toX, toY) : [];

  const selectType = (type: ConicType) => {
    setParams((p) => ({
      ...p,
      type,
      e: type === "circle" ? 0 : type === "ellipse" ? 0.6 : type === "parabola" ? 1 : 1.5,
      a: type === "parabola" ? 2 : type === "hyperbola" ? 3 : 5,
    }));
  };

  const reset = () => {
    setParams({ type: "ellipse", a: 5, b: 4, e: 0.6, h: 0, k: 0, orientation: "horizontal" });
    setCompare(false);
    setRange(11);
  };

  const renderControlSet = (p: ConicParams, setP: React.Dispatch<React.SetStateAction<ConicParams>>, label: string) => (
    <div className="space-y-3">
      <div className="font-bold text-foreground">{label}</div>
      <div className="grid grid-cols-2 gap-1.5">
        {(["circle", "ellipse", "parabola", "hyperbola"] as ConicType[]).map((t) => (
          <button
            key={t}
            onClick={() =>
              setP((cur) => ({
                ...cur,
                type: t,
                e: t === "circle" ? 0 : t === "ellipse" ? 0.6 : t === "parabola" ? 1 : 1.5,
                a: t === "parabola" ? 2 : cur.a,
              }))
            }
            className={`px-2 py-1.5 rounded-lg text-xs font-bold capitalize border cursor-pointer transition-all ${
              p.type === t ? "bg-primary text-primary-foreground border-primary" : "bg-muted/40 text-foreground border-border/60"
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="space-y-1">
        <div className="flex justify-between text-xs font-mono">
          <span>{p.type === "circle" ? "Radius r" : p.type === "parabola" ? "Focal param a" : "Semi-major a"}</span>
          <span>{p.a.toFixed(1)}</span>
        </div>
        <Slider value={[p.a]} min={0.5} max={8} step={0.1} onValueChange={([v]) => setP((c) => ({ ...c, a: v }))} />
      </div>

      {(p.type === "ellipse" || p.type === "hyperbola") && (
        <div className="space-y-1">
          <div className="flex justify-between text-xs font-mono">
            <span>Eccentricity e</span>
            <span>{p.e.toFixed(2)}</span>
          </div>
          <Slider
            value={[p.e]}
            min={p.type === "ellipse" ? 0.05 : 1.05}
            max={p.type === "ellipse" ? 0.96 : 2.8}
            step={0.01}
            onValueChange={([v]) => setP((c) => ({ ...c, e: v }))}
          />
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <div className="flex justify-between text-xs font-mono"><span>h</span><span>{p.h.toFixed(1)}</span></div>
          <Slider value={[p.h]} min={-5} max={5} step={0.5} onValueChange={([v]) => setP((c) => ({ ...c, h: v }))} />
        </div>
        <div className="space-y-1">
          <div className="flex justify-between text-xs font-mono"><span>k</span><span>{p.k.toFixed(1)}</span></div>
          <Slider value={[p.k]} min={-5} max={5} step={0.5} onValueChange={([v]) => setP((c) => ({ ...c, k: v }))} />
        </div>
      </div>

      {p.type !== "circle" && (
        <div className="flex gap-1.5">
          {(["horizontal", "vertical"] as const).map((o) => (
            <button
              key={o}
              onClick={() => setP((c) => ({ ...c, orientation: o }))}
              className={`flex-1 py-1 rounded-lg text-xs font-bold capitalize border cursor-pointer ${
                p.orientation === o ? "border-primary bg-primary/10 text-primary" : "border-border/60 text-muted-foreground"
              }`}
            >
              {o}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <SimulatorWorkspace
      {...props}
      onReset={reset}
      controlsPanel={
        <div className="space-y-4 text-xs">
          {/* Quick Eccentricity Morph Slider */}
          <div className="p-2.5 rounded-xl bg-primary/5 border border-primary/20 space-y-1">
            <div className="font-bold text-primary">Quick Conic Morph</div>
            <div className="grid grid-cols-4 gap-1">
              {(["circle", "ellipse", "parabola", "hyperbola"] as ConicType[]).map((t) => (
                <button
                  key={t}
                  onClick={() => selectType(t)}
                  className={`py-1 rounded text-xs font-bold capitalize cursor-pointer ${
                    params.type === t ? "bg-primary text-primary-foreground" : "bg-card text-foreground"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          {renderControlSet(params, setParams, "Primary Conic (Blue)")}

          <div className="pt-3 border-t border-border/60 space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-xs">Show Directrices</Label>
              <Switch checked={showDirectrix} onCheckedChange={setShowDirectrix} />
            </div>
            <div className="flex items-center justify-between">
              <Label className="text-xs">Show Latus Rectum</Label>
              <Switch checked={showLatus} onCheckedChange={setShowLatus} />
            </div>
            <div className="flex items-center justify-between">
              <Label className="text-xs text-orange-500 font-semibold">Compare 2nd Conic</Label>
              <Switch checked={compare} onCheckedChange={setCompare} />
            </div>
          </div>

          {compare && (
            <div className="pt-3 border-t border-border/60">
              {renderControlSet(params2, setParams2, "Comparison Conic (Orange)")}
            </div>
          )}

          {/* Live Readout */}
          <div className="p-3 lab-neu-inset space-y-1.5 font-mono text-xs">
            <div className="text-xs font-bold text-muted-foreground uppercase">Equation &amp; Properties</div>
            <div className="text-sm font-bold text-foreground break-words">{metrics.equation}</div>
            <div>e = {metrics.e.toFixed(3)} · a = {metrics.a.toFixed(2)} · b = {metrics.b.toFixed(2)}</div>
            <div>Latus Rectum = {metrics.latusRectum.toFixed(2)}</div>
            <div>Focus: {metrics.foci.map((f) => `(${f.x.toFixed(2)}, ${f.y.toFixed(2)})`).join(", ")}</div>
            {metrics.directrices.length > 0 && (
              <div>Directrix: {metrics.directrices.map((d) => `${d.axis} = ${d.value.toFixed(2)}`).join(", ")}</div>
            )}
            {metrics.constraintNote && (
              <div className="text-xs text-primary pt-1">{metrics.constraintNote}</div>
            )}
          </div>
        </div>
      }
    >
      <div className="relative lab-neu overflow-hidden shadow-sm">
        <div className="absolute top-3 right-3 z-10 flex gap-1.5">
          <Button variant="secondary" size="sm" className="h-7 w-7 p-0" onClick={() => setRange((r) => Math.max(4, r - 2))}>
            <ZoomIn className="w-3.5 h-3.5" />
          </Button>
          <Button variant="secondary" size="sm" className="h-7 w-7 p-0" onClick={() => setRange((r) => Math.min(25, r + 2))}>
            <ZoomOut className="w-3.5 h-3.5" />
          </Button>
        </div>

        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-[460px] block"
          style={{ background: isDark ? "#07131d" : "#f7fbff" }}
        >
          {/* Grid lines */}
          {Array.from({ length: Math.ceil(range * 2) + 1 }, (_, i) => i - Math.ceil(range)).map((g) => (
            <g key={g}>
              <line x1={toX(g)} y1={0} x2={toX(g)} y2={H} stroke={isDark ? "rgba(148,163,184,0.12)" : "rgba(14,116,144,0.12)"} strokeWidth={g === 0 ? 1.8 : 1} />
              <line x1={0} y1={toY(g)} x2={W} y2={toY(g)} stroke={isDark ? "rgba(148,163,184,0.12)" : "rgba(14,116,144,0.12)"} strokeWidth={g === 0 ? 1.8 : 1} />
            </g>
          ))}
          <line x1={0} y1={toY(0)} x2={W} y2={toY(0)} stroke={isDark ? "#94a3b8" : "#334155"} strokeWidth={1.5} />
          <line x1={toX(0)} y1={0} x2={toX(0)} y2={H} stroke={isDark ? "#94a3b8" : "#334155"} strokeWidth={1.5} />

          {/* Directrices */}
          {showDirectrix &&
            metrics.directrices.map((d, i) =>
              d.axis === "x" ? (
                <line key={i} x1={toX(d.value)} y1={0} x2={toX(d.value)} y2={H} stroke="#10b981" strokeDasharray="6 4" strokeWidth={1.5} />
              ) : (
                <line key={i} x1={0} y1={toY(d.value)} x2={W} y2={toY(d.value)} stroke="#10b981" strokeDasharray="6 4" strokeWidth={1.5} />
              )
            )}

          {/* Primary Conic */}
          {paths1.map((d, i) => (
            <path key={i} d={d} fill="none" stroke="#0ea5e9" strokeWidth={2.8} />
          ))}

          {/* Comparison Conic */}
          {paths2.map((d, i) => (
            <path key={`c2-${i}`} d={d} fill="none" stroke="#f97316" strokeWidth={2.2} strokeDasharray="6 3" />
          ))}

          {/* Latus Rectum through first focus */}
          {showLatus && metrics.foci[0] && params.type !== "circle" && (() => {
            const f = metrics.foci[0];
            const half = metrics.latusRectum / 2;
            return params.orientation === "horizontal" ? (
              <line x1={toX(f.x)} y1={toY(f.y - half)} x2={toX(f.x)} y2={toY(f.y + half)} stroke="#a855f7" strokeWidth={2} />
            ) : (
              <line x1={toX(f.x - half)} y1={toY(f.y)} x2={toX(f.x + half)} y2={toY(f.y)} stroke="#a855f7" strokeWidth={2} />
            );
          })()}

          {/* Center / Vertex */}
          <circle cx={toX(params.h)} cy={toY(params.k)} r={4.5} fill="#eab308" />
          <text x={toX(params.h) + 7} y={toY(params.k) - 7} fontSize={11} fontWeight="bold" fill={isDark ? "#fde047" : "#a16207"}>
            {params.type === "parabola" ? "V" : "C"}({params.h},{params.k})
          </text>

          {/* Foci */}
          {metrics.foci.map((f, i) => (
            <g key={`f-${i}`}>
              <circle cx={toX(f.x)} cy={toY(f.y)} r={5} fill="#ef4444" stroke="#fff" strokeWidth={1.2} />
              <text x={toX(f.x) + 7} y={toY(f.y) + 14} fontSize={11} fontWeight="bold" fill="#ef4444">
                F{metrics.foci.length > 1 ? i + 1 : ""}
              </text>
            </g>
          ))}

          {/* Vertices */}
          {metrics.vertices.slice(0, 2).map((v, i) => (
            <circle key={`v-${i}`} cx={toX(v.x)} cy={toY(v.y)} r={3.5} fill="#0ea5e9" />
          ))}
        </svg>

        <div className="px-4 py-2 border-t border-border/60 flex flex-wrap gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-red-500" /> Focus (F)</span>
          <span className="flex items-center gap-1.5"><span className="w-4 h-0.5 border-t-2 border-dashed border-emerald-500" /> Directrix</span>
          <span className="flex items-center gap-1.5"><span className="w-4 h-0.5 bg-purple-500" /> Latus Rectum</span>
          <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-yellow-400" /> Centre / Vertex</span>
        </div>
      </div>
    </SimulatorWorkspace>
  );
}
