import React, { useEffect, useMemo, useRef, useState } from "react";
import { Play, Pause, RotateCcw, StepForward } from "lucide-react";
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, ReferenceLine } from "recharts";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { useAppContext } from "@/context/AppContext";
import {
  computeProjectileMetrics,
  generateProjectileSeries,
  sampleProjectileAt,
  type ProjectileParams,
} from "@/lib/lab/physicsEngine";
import { SimulatorWorkspace } from "../SimulatorWorkspace";
import type { SimulatorProps } from "./FunctionGrapher";

type GraphAxisKey = "x" | "y" | "vx" | "vy" | "ax" | "ay";
const AXIS_LABELS: Record<GraphAxisKey, string> = {
  x: "x(t) Position (m)",
  y: "y(t) Height (m)",
  vx: "vₓ(t) Vel. (m/s)",
  vy: "vᵧ(t) Vel. (m/s)",
  ax: "aₓ(t) Acc. (m/s²)",
  ay: "aᵧ(t) Acc. (m/s²)",
};

export default function ProjectileMotion(props: SimulatorProps) {
  const { theme } = useAppContext();
  const isDark = theme === "dark";
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [p1, setP1] = useState<ProjectileParams>({ u: 25, angleDeg: 45, g: 9.8, h0: 0 });
  const [p2, setP2] = useState<ProjectileParams>({ u: 25, angleDeg: 60, g: 9.8, h0: 0 });
  const [compare, setCompare] = useState(false);
  const [showTrajectory, setShowTrajectory] = useState(true);
  const [showVectors, setShowVectors] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [playing, setPlaying] = useState(true);
  const [t, setT] = useState(0);
  const [graphKeys, setGraphKeys] = useState<[GraphAxisKey, GraphAxisKey, GraphAxisKey]>(["y", "vy", "ay"]);

  const m1 = useMemo(() => computeProjectileMetrics(p1), [p1]);
  const m2 = useMemo(() => computeProjectileMetrics(p2), [p2]);
  const maxT = compare ? Math.max(m1.timeOfFlight, m2.timeOfFlight) : m1.timeOfFlight;

  const series = useMemo(() => generateProjectileSeries(p1, 50), [p1]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000) * speed;
      last = now;
      setT((prev) => {
        const next = prev + dt;
        return next > maxT ? 0 : next;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, maxT]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(300, Math.round(rect.width));
    const h = Math.max(240, Math.round(rect.height));
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    ctx.fillStyle = isDark ? "#07131d" : "#f0f9ff";
    ctx.fillRect(0, 0, w, h);

    const maxR = Math.max(10, compare ? Math.max(m1.range, m2.range) : m1.range) * 1.12;
    const maxH = Math.max(10, compare ? Math.max(m1.maxHeight, m2.maxHeight) : m1.maxHeight) * 1.2;
    const padL = 44;
    const padB = 34;
    const padT = 22;
    const padR = 24;
    const scale = Math.min((w - padL - padR) / maxR, (h - padT - padB) / maxH);
    const toX = (x: number) => padL + x * scale;
    const toY = (y: number) => h - padB - y * scale;

    // Ground
    ctx.fillStyle = isDark ? "#132a1d" : "#bbf7d0";
    ctx.fillRect(0, toY(0), w, h - toY(0));
    ctx.strokeStyle = "#10b981";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, toY(0));
    ctx.lineTo(w, toY(0));
    ctx.stroke();

    // Launch platform if h0 > 0
    if (p1.h0 > 0.1) {
      ctx.fillStyle = isDark ? "#334155" : "#94a3b8";
      ctx.fillRect(padL - 18, toY(p1.h0), 22, toY(0) - toY(p1.h0));
    }

    // Distance ticks
    ctx.fillStyle = isDark ? "#94a3b8" : "#334155";
    ctx.font = "10px monospace";
    const stepX = maxR > 120 ? 30 : maxR > 60 ? 15 : 10;
    for (let x = 0; x <= maxR; x += stepX) {
      ctx.fillText(`${x}m`, toX(x) - 6, h - 10);
    }

    const drawTrajectory = (params: ProjectileParams, metrics: typeof m1, color: string, curT: number) => {
      if (showTrajectory) {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.globalAlpha = 0.45;
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        for (let i = 0; i <= 80; i++) {
          const s = sampleProjectileAt(params, (metrics.timeOfFlight * i) / 80);
          if (i === 0) ctx.moveTo(toX(s.x), toY(s.y));
          else ctx.lineTo(toX(s.x), toY(s.y));
        }
        ctx.stroke();
        ctx.restore();
      }

      // Trail dots
      const clamped = Math.min(curT, metrics.timeOfFlight);
      for (let dt = 0; dt <= clamped; dt += Math.max(0.15, metrics.timeOfFlight / 18)) {
        const s = sampleProjectileAt(params, dt);
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.55;
        ctx.beginPath();
        ctx.arc(toX(s.x), toY(s.y), 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      const s = sampleProjectileAt(params, clamped);
      const px = toX(s.x);
      const py = toY(s.y);

      if (showVectors) {
        const vScale = 2.0;
        const arrow = (x1: number, y1: number, x2: number, y2: number, col: string, label: string) => {
          ctx.strokeStyle = col;
          ctx.fillStyle = col;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
          ctx.font = "bold 10px monospace";
          ctx.fillText(label, x2 + 4, y2 - 4);
        };
        arrow(px, py, px + s.vx * vScale, py, "#0ea5e9", `vx=${s.vx.toFixed(1)}`);
        arrow(px, py, px, py - s.vy * vScale, "#a855f7", `vy=${s.vy.toFixed(1)}`);
        arrow(px, py, px + s.vx * vScale, py - s.vy * vScale, "#10b981", "v");
        arrow(px, py, px, py + params.g * 3.2, "#ef4444", "g");
      }

      // Ball
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(px, py, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2;
      ctx.stroke();
    };

    if (compare) drawTrajectory(p2, m2, "#f97316", t);
    drawTrajectory(p1, m1, "#0ea5e9", t);
  }, [p1, p2, m1, m2, compare, t, showTrajectory, showVectors, isDark]);

  const curSample = sampleProjectileAt(p1, Math.min(t, m1.timeOfFlight));

  const reset = () => {
    setP1({ u: 25, angleDeg: 45, g: 9.8, h0: 0 });
    setP2({ u: 25, angleDeg: 60, g: 9.8, h0: 0 });
    setCompare(false);
    setT(0);
    setPlaying(true);
  };

  return (
    <SimulatorWorkspace
      {...props}
      onReset={reset}
      controlsPanel={
        <div className="space-y-4 text-xs">
          <div className="flex gap-1.5">
            <Button size="sm" className="flex-1 rounded-xl gap-1 h-8 text-xs" onClick={() => setPlaying((v) => !v)}>
              {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {playing ? "Pause" : "Play"}
            </Button>
            <Button size="sm" variant="outline" className="rounded-xl h-8 px-2.5" onClick={() => { setPlaying(false); setT((x) => Math.min(maxT, x + 0.1)); }} title="Single step +0.1s">
              <StepForward className="w-3.5 h-3.5" />
            </Button>
            <Button size="sm" variant="outline" className="rounded-xl h-8 px-2.5" onClick={() => setT(0)} title="Restart">
              <RotateCcw className="w-3.5 h-3.5" />
            </Button>
          </div>

          <div className="space-y-3">
            <div className="font-bold text-sky-500">Projectile 1 (Blue)</div>
            <div className="space-y-1">
              <div className="flex justify-between font-mono text-xs"><span>Initial Speed u</span><span>{p1.u} m/s</span></div>
              <Slider value={[p1.u]} min={5} max={60} step={1} onValueChange={([v]) => setP1((c) => ({ ...c, u: v }))} />
            </div>
            <div className="space-y-1">
              <div className="flex justify-between font-mono text-xs"><span>Launch Angle θ</span><span>{p1.angleDeg}°</span></div>
              <Slider value={[p1.angleDeg]} min={0} max={89} step={1} onValueChange={([v]) => setP1((c) => ({ ...c, angleDeg: v }))} />
            </div>
            <div className="space-y-1">
              <div className="flex justify-between font-mono text-xs"><span>Gravity g</span><span>{p1.g.toFixed(1)} m/s²</span></div>
              <Slider value={[p1.g]} min={1.6} max={25} step={0.2} onValueChange={([v]) => setP1((c) => ({ ...c, g: v }))} />
            </div>
            <div className="space-y-1">
              <div className="flex justify-between font-mono text-xs"><span>Initial Height h₀</span><span>{p1.h0} m</span></div>
              <Slider value={[p1.h0]} min={0} max={40} step={1} onValueChange={([v]) => setP1((c) => ({ ...c, h0: v }))} />
            </div>
            <div className="space-y-1">
              <div className="flex justify-between font-mono text-xs"><span>Playback Speed</span><span>{speed.toFixed(1)}×</span></div>
              <Slider value={[speed]} min={0.2} max={2.5} step={0.1} onValueChange={([v]) => setSpeed(v)} />
            </div>
          </div>

          <div className="space-y-2 pt-3 border-t border-border/60">
            <div className="flex items-center justify-between"><Label className="text-xs">Show Trajectory</Label><Switch checked={showTrajectory} onCheckedChange={setShowTrajectory} /></div>
            <div className="flex items-center justify-between"><Label className="text-xs">Show Vectors</Label><Switch checked={showVectors} onCheckedChange={setShowVectors} /></div>
            <div className="flex items-center justify-between"><Label className="text-xs text-orange-500 font-semibold">Compare Projectile 2</Label><Switch checked={compare} onCheckedChange={setCompare} /></div>
          </div>

          {compare && (
            <div className="space-y-2 p-2.5 rounded-xl border border-orange-500/30 bg-orange-500/5">
              <div className="font-bold text-orange-500">Projectile 2 (Orange)</div>
              <div className="space-y-1">
                <div className="flex justify-between font-mono text-xs"><span>Speed u₂</span><span>{p2.u} m/s</span></div>
                <Slider value={[p2.u]} min={5} max={60} step={1} onValueChange={([v]) => setP2((c) => ({ ...c, u: v }))} />
              </div>
              <div className="space-y-1">
                <div className="flex justify-between font-mono text-xs"><span>Angle θ₂</span><span>{p2.angleDeg}°</span></div>
                <Slider value={[p2.angleDeg]} min={0} max={89} step={1} onValueChange={([v]) => setP2((c) => ({ ...c, angleDeg: v }))} />
              </div>
              <div className="font-mono text-xs text-orange-600 dark:text-orange-300">
                R₂ = {m2.range.toFixed(2)} m · H₂ = {m2.maxHeight.toFixed(2)} m · T₂ = {m2.timeOfFlight.toFixed(2)} s
              </div>
            </div>
          )}

          {/* Live Telemetry */}
          <div className="p-3 lab-neu-inset grid grid-cols-2 gap-2 font-mono text-xs">
            <div><span className="text-muted-foreground block text-xs">Time of Flight</span><strong>{m1.timeOfFlight.toFixed(2)} s</strong></div>
            <div><span className="text-muted-foreground block text-xs">Max Height</span><strong>{m1.maxHeight.toFixed(2)} m</strong></div>
            <div><span className="text-muted-foreground block text-xs">Range R</span><strong>{m1.range.toFixed(2)} m</strong></div>
            <div><span className="text-muted-foreground block text-xs">Impact Speed</span><strong>{m1.impactSpeed.toFixed(2)} m/s</strong></div>
            <div><span className="text-muted-foreground block text-xs">Current t</span><strong>{curSample.t.toFixed(2)} s</strong></div>
            <div><span className="text-muted-foreground block text-xs">Current (x,y)</span><strong>({curSample.x.toFixed(1)}, {curSample.y.toFixed(1)})</strong></div>
          </div>
        </div>
      }
      bottomExtra={
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {graphKeys.map((gk, idx) => (
            <div key={idx} className="p-3 lab-neu space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-foreground">Graph {idx + 1}</span>
                <select
                  value={gk}
                  onChange={(e) => {
                    const next = [...graphKeys] as [GraphAxisKey, GraphAxisKey, GraphAxisKey];
                    next[idx] = e.target.value as GraphAxisKey;
                    setGraphKeys(next);
                  }}
                  className="text-xs rounded-lg border border-border bg-background px-2 py-1 text-foreground"
                >
                  {(Object.keys(AXIS_LABELS) as GraphAxisKey[]).map((k) => (
                    <option key={k} value={k}>{AXIS_LABELS[k]}</option>
                  ))}
                </select>
              </div>
              <div className="h-36">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={series.map((s) => ({ t: Number(s.t.toFixed(2)), val: Number(s[gk].toFixed(2)) }))}>
                    <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                    <XAxis dataKey="t" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} width={36} />
                    <Tooltip contentStyle={{ fontSize: 11 }} />
                    <ReferenceLine x={Number(curSample.t.toFixed(2))} stroke="#f59e0b" strokeDasharray="3 3" />
                    <Line type="monotone" dataKey="val" stroke={idx === 0 ? "#0ea5e9" : idx === 1 ? "#a855f7" : "#ef4444"} dot={false} strokeWidth={2} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          ))}
        </div>
      }
    >
      <div className="lab-neu overflow-hidden shadow-sm">
        <canvas ref={canvasRef} className="w-full h-[380px] block" />
      </div>
    </SimulatorWorkspace>
  );
}
