import React, { useEffect, useMemo, useRef, useState } from "react";
import { Play, Pause } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { useAppContext } from "@/context/AppContext";
import { computeOrganPipe, waveDisplacement, type WaveParams } from "@/lib/lab/physicsEngine";
import { SimulatorWorkspace } from "../SimulatorWorkspace";
import type { SimulatorProps } from "./FunctionGrapher";

export default function WaveShm(props: SimulatorProps) {
  const { theme } = useAppContext();
  const isDark = theme === "dark";
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [tab, setTab] = useState<"superposition" | "organ-pipe">("superposition");
  const [w1, setW1] = useState<WaveParams>({ amplitude: 2, frequency: 1.0, wavelength: 4, phaseDeg: 0, direction: 1 });
  const [w2, setW2] = useState<WaveParams>({ amplitude: 2, frequency: 1.0, wavelength: 4, phaseDeg: 0, direction: 1 });
  const [showW1, setShowW1] = useState(true);
  const [showW2, setShowW2] = useState(true);
  const [playing, setPlaying] = useState(true);
  const [t, setT] = useState(0);

  // Organ pipe state
  const [pipeType, setPipeType] = useState<"open" | "closed">("open");
  const [pipeLength, setPipeLength] = useState(1.0);
  const [soundSpeed, setSoundSpeed] = useState(340);
  const [modeIndex, setModeIndex] = useState(1);

  const pipeMetrics = useMemo(
    () => computeOrganPipe(pipeType, pipeLength, soundSpeed, modeIndex),
    [pipeType, pipeLength, soundSpeed, modeIndex]
  );

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      setT((p) => p + dt);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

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

    const midY = h / 2;

    if (tab === "superposition") {
      // Equilibrium line
      ctx.strokeStyle = isDark ? "rgba(148,163,184,0.28)" : "rgba(30,41,59,0.22)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, midY);
      ctx.lineTo(w, midY);
      ctx.stroke();

      const scaleY = 26;
      const xRange = 12;

      const draw = (fn: (x: number) => number, color: string, lw: number, dashed = false) => {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = lw;
        if (dashed) ctx.setLineDash([5, 4]);
        ctx.beginPath();
        for (let i = 0; i <= 260; i++) {
          const x = (i / 260) * xRange;
          const px = (i / 260) * w;
          const py = midY - fn(x) * scaleY;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.restore();
      };

      if (showW1) draw((x) => waveDisplacement(w1, x, t), "#0ea5e9", 1.7, true);
      if (showW2) draw((x) => waveDisplacement(w2, x, t), "#f97316", 1.7, true);
      draw((x) => waveDisplacement(w1, x, t) + waveDisplacement(w2, x, t), "#10b981", 3);

      // Oscillating particle dot at x = 6
      const partX = xRange / 2;
      const partY = waveDisplacement(w1, partX, t) + waveDisplacement(w2, partX, t);
      ctx.fillStyle = "#eab308";
      ctx.beginPath();
      ctx.arc(w / 2, midY - partY * scaleY, 6, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Organ Pipe Visualization
      const padX = 64;
      const pipeW = w - padX * 2;
      const pipeH = 120;
      const topY = midY - pipeH / 2;

      ctx.fillStyle = isDark ? "rgba(56,189,248,0.08)" : "rgba(14,165,233,0.1)";
      ctx.fillRect(padX, topY, pipeW, pipeH);

      // Walls
      ctx.strokeStyle = isDark ? "#cbd5e1" : "#0f172a";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(padX, topY); ctx.lineTo(padX + pipeW, topY);
      ctx.moveTo(padX, topY + pipeH); ctx.lineTo(padX + pipeW, topY + pipeH);
      if (pipeType === "closed") {
        ctx.moveTo(padX, topY); ctx.lineTo(padX, topY + pipeH);
      }
      ctx.stroke();

      // Standing wave envelope + live oscillation
      const k = (2 * Math.PI) / pipeMetrics.wavelength;
      const osc = Math.cos(t * 2 * Math.PI * 0.9);
      const drawStanding = (factor: number, color: string, lw: number) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = lw;
        ctx.beginPath();
        for (let i = 0; i <= 180; i++) {
          const xNorm = (i / 180) * pipeMetrics.length;
          const spatial = pipeType === "open" ? Math.cos(k * xNorm) : Math.sin(k * xNorm);
          const px = padX + (i / 180) * pipeW;
          const py = midY - spatial * factor * (pipeH * 0.42);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      };
      drawStanding(1, "rgba(14,165,233,0.35)", 1.5);
      drawStanding(-1, "rgba(14,165,233,0.35)", 1.5);
      drawStanding(osc, "#10b981", 3);

      // Nodes & Antinodes markers
      pipeMetrics.nodes.forEach((nx) => {
        const px = padX + (nx / pipeMetrics.length) * pipeW;
        ctx.fillStyle = "#ef4444";
        ctx.beginPath();
        ctx.arc(px, midY, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = "bold 11px monospace";
        ctx.fillText("N", px - 4, topY - 10);
      });
      pipeMetrics.antinodes.forEach((ax) => {
        const px = padX + (ax / pipeMetrics.length) * pipeW;
        ctx.fillStyle = "#0ea5e9";
        ctx.beginPath();
        ctx.arc(px, midY, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = "bold 11px monospace";
        ctx.fillText("A", px - 4, topY + pipeH + 18);
      });
    }
  }, [tab, w1, w2, showW1, showW2, t, pipeType, pipeMetrics, isDark]);

  const applyDemo = (demo: string) => {
    setTab("superposition");
    if (demo === "constructive") {
      setW1({ amplitude: 2, frequency: 1, wavelength: 4, phaseDeg: 0, direction: 1 });
      setW2({ amplitude: 2, frequency: 1, wavelength: 4, phaseDeg: 0, direction: 1 });
    } else if (demo === "destructive") {
      setW1({ amplitude: 2, frequency: 1, wavelength: 4, phaseDeg: 0, direction: 1 });
      setW2({ amplitude: 2, frequency: 1, wavelength: 4, phaseDeg: 180, direction: 1 });
    } else if (demo === "beats") {
      setW1({ amplitude: 1.8, frequency: 1.0, wavelength: 3.6, phaseDeg: 0, direction: 1 });
      setW2({ amplitude: 1.8, frequency: 1.25, wavelength: 2.9, phaseDeg: 0, direction: 1 });
    } else if (demo === "standing") {
      setW1({ amplitude: 2, frequency: 1, wavelength: 4, phaseDeg: 0, direction: 1 });
      setW2({ amplitude: 2, frequency: 1, wavelength: 4, phaseDeg: 0, direction: -1 });
    }
  };

  const reset = () => {
    setTab("superposition");
    applyDemo("constructive");
    setPipeType("open");
    setPipeLength(1);
    setSoundSpeed(340);
    setModeIndex(1);
  };

  return (
    <SimulatorWorkspace
      {...props}
      onReset={reset}
      controlsPanel={
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-1.5">
            <button onClick={() => setTab("superposition")} className={`py-2 rounded-xl font-bold border cursor-pointer ${tab === "superposition" ? "bg-primary text-primary-foreground border-primary" : "bg-muted/40 border-border/60"}`}>Wave Superposition</button>
            <button onClick={() => setTab("organ-pipe")} className={`py-2 rounded-xl font-bold border cursor-pointer ${tab === "organ-pipe" ? "bg-primary text-primary-foreground border-primary" : "bg-muted/40 border-border/60"}`}>Organ Pipe</button>
          </div>

          <Button size="sm" variant="outline" className="w-full rounded-xl gap-1.5 h-8" onClick={() => setPlaying((v) => !v)}>
            {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {playing ? "Pause Animation" : "Resume Animation"}
          </Button>

          {tab === "superposition" ? (
            <>
              <div className="grid grid-cols-2 gap-1.5">
                {["constructive", "destructive", "beats", "standing"].map((d) => (
                  <button key={d} onClick={() => applyDemo(d)} className="py-1.5 rounded-lg bg-muted hover:bg-primary/15 text-xs font-bold capitalize cursor-pointer">
                    {d}
                  </button>
                ))}
              </div>

              <div className="space-y-2 p-2.5 rounded-xl border border-sky-500/30 bg-sky-500/5">
                <div className="flex items-center justify-between"><span className="font-bold text-sky-500">Wave 1</span><Switch checked={showW1} onCheckedChange={setShowW1} /></div>
                <div className="flex justify-between font-mono text-xs"><span>Amplitude A₁</span><span>{w1.amplitude.toFixed(1)}</span></div>
                <Slider value={[w1.amplitude]} min={0} max={3} step={0.1} onValueChange={([v]) => setW1((c) => ({ ...c, amplitude: v }))} />
                <div className="flex justify-between font-mono text-xs"><span>Frequency f₁</span><span>{w1.frequency.toFixed(2)} Hz</span></div>
                <Slider value={[w1.frequency]} min={0.2} max={3} step={0.05} onValueChange={([v]) => setW1((c) => ({ ...c, frequency: v }))} />
                <div className="flex justify-between font-mono text-xs"><span>Wavelength λ₁</span><span>{w1.wavelength.toFixed(1)} m</span></div>
                <Slider value={[w1.wavelength]} min={1} max={10} step={0.2} onValueChange={([v]) => setW1((c) => ({ ...c, wavelength: v }))} />
                <div className="flex justify-between font-mono text-xs"><span>Phase φ₁</span><span>{w1.phaseDeg}°</span></div>
                <Slider value={[w1.phaseDeg]} min={0} max={360} step={15} onValueChange={([v]) => setW1((c) => ({ ...c, phaseDeg: v }))} />
              </div>

              <div className="space-y-2 p-2.5 rounded-xl border border-orange-500/30 bg-orange-500/5">
                <div className="flex items-center justify-between"><span className="font-bold text-orange-500">Wave 2</span><Switch checked={showW2} onCheckedChange={setShowW2} /></div>
                <div className="flex justify-between font-mono text-xs"><span>Amplitude A₂</span><span>{w2.amplitude.toFixed(1)}</span></div>
                <Slider value={[w2.amplitude]} min={0} max={3} step={0.1} onValueChange={([v]) => setW2((c) => ({ ...c, amplitude: v }))} />
                <div className="flex justify-between font-mono text-xs"><span>Frequency f₂</span><span>{w2.frequency.toFixed(2)} Hz</span></div>
                <Slider value={[w2.frequency]} min={0.2} max={3} step={0.05} onValueChange={([v]) => setW2((c) => ({ ...c, frequency: v }))} />
                <div className="flex justify-between font-mono text-xs"><span>Phase φ₂</span><span>{w2.phaseDeg}°</span></div>
                <Slider value={[w2.phaseDeg]} min={0} max={360} step={15} onValueChange={([v]) => setW2((c) => ({ ...c, phaseDeg: v }))} />
                <div className="flex items-center justify-between pt-1">
                  <Label className="text-xs">Opposite direction (Standing Wave)</Label>
                  <Switch checked={w2.direction === -1} onCheckedChange={(c) => setW2((prev) => ({ ...prev, direction: c ? -1 : 1 }))} />
                </div>
              </div>

              <div className="p-2.5 lab-neu-inset font-mono text-xs space-y-0.5">
                <div>v₁ = {(w1.frequency * w1.wavelength).toFixed(2)} m/s · v₂ = {(w2.frequency * w2.wavelength).toFixed(2)} m/s</div>
                <div>f_beat = |f₁ − f₂| = <strong>{Math.abs(w1.frequency - w2.frequency).toFixed(2)} Hz</strong></div>
                <div>Δφ = {Math.abs(w1.phaseDeg - w2.phaseDeg)}°</div>
              </div>
            </>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-1.5">
                <button onClick={() => setPipeType("open")} className={`py-1.5 rounded-lg font-bold border cursor-pointer ${pipeType === "open" ? "bg-primary text-primary-foreground border-primary" : "border-border/60"}`}>Open Pipe</button>
                <button onClick={() => setPipeType("closed")} className={`py-1.5 rounded-lg font-bold border cursor-pointer ${pipeType === "closed" ? "bg-primary text-primary-foreground border-primary" : "border-border/60"}`}>Closed Pipe</button>
              </div>
              <div className="space-y-1">
                <div className="flex justify-between font-mono text-xs"><span>Mode (Overtone + 1)</span><span>Mode {modeIndex} (n={pipeMetrics.harmonic})</span></div>
                <Slider value={[modeIndex]} min={1} max={5} step={1} onValueChange={([v]) => setModeIndex(v)} />
              </div>
              <div className="space-y-1">
                <div className="flex justify-between font-mono text-xs"><span>Pipe Length L</span><span>{pipeLength.toFixed(2)} m</span></div>
                <Slider value={[pipeLength]} min={0.4} max={2.5} step={0.1} onValueChange={([v]) => setPipeLength(v)} />
              </div>
              <div className="space-y-1">
                <div className="flex justify-between font-mono text-xs"><span>Sound Speed v</span><span>{soundSpeed} m/s</span></div>
                <Slider value={[soundSpeed]} min={300} max={360} step={2} onValueChange={([v]) => setSoundSpeed(v)} />
              </div>
              <div className="p-3 lab-neu-inset font-mono text-xs space-y-1">
                <div className="font-bold text-primary">{pipeMetrics.formula}</div>
                <div>Fundamental f₁ = {pipeMetrics.fundamentalHz.toFixed(1)} Hz</div>
                <div>Wavelength λ = {pipeMetrics.wavelength.toFixed(2)} m</div>
                <div>Nodes: {pipeMetrics.nodes.length} · Antinodes: {pipeMetrics.antinodes.length}</div>
              </div>
            </div>
          )}
        </div>
      }
    >
      <div className="lab-neu overflow-hidden shadow-sm">
        <canvas ref={canvasRef} className="w-full h-[380px] block" />
        <div className="px-4 py-2 border-t border-border/60 flex flex-wrap gap-4 text-xs text-muted-foreground">
          {tab === "superposition" ? (
            <>
              <span className="flex items-center gap-1.5"><span className="w-4 h-0.5 border-t-2 border-dashed border-sky-500" /> Wave 1</span>
              <span className="flex items-center gap-1.5"><span className="w-4 h-0.5 border-t-2 border-dashed border-orange-500" /> Wave 2</span>
              <span className="flex items-center gap-1.5"><span className="w-4 h-0.5 bg-emerald-500" /> Resultant (y₁+y₂)</span>
            </>
          ) : (
            <>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-red-500" /> Node (N)</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-sky-500" /> Antinode (A)</span>
            </>
          )}
        </div>
      </div>
    </SimulatorWorkspace>
  );
}
