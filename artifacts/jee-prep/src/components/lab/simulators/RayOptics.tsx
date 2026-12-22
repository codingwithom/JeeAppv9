import React, { useMemo, useRef, useState } from "react";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { useAppContext } from "@/context/AppContext";
import { computeOptics, type OpticalElementType } from "@/lib/lab/physicsEngine";
import { SimulatorWorkspace } from "../SimulatorWorkspace";
import type { SimulatorProps } from "./FunctionGrapher";

const ELEMENTS: Array<{ id: OpticalElementType; label: string }> = [
  { id: "concave_mirror", label: "Concave Mirror" },
  { id: "convex_mirror", label: "Convex Mirror" },
  { id: "convex_lens", label: "Convex Lens" },
  { id: "concave_lens", label: "Concave Lens" },
];

export default function RayOptics(props: SimulatorProps) {
  const { theme } = useAppContext();
  const isDark = theme === "dark";
  const svgRef = useRef<SVGSVGElement>(null);
  const draggingRef = useRef(false);

  const [element, setElement] = useState<OpticalElementType>("convex_lens");
  const [objectDist, setObjectDist] = useState(24);
  const [focalLength, setFocalLength] = useState(12);
  const [objectHeight, setObjectHeight] = useState(5);
  const [showRays, setShowRays] = useState(true);
  const [showLabels, setShowLabels] = useState(true);

  const res = useMemo(
    () => computeOptics({ element, objectDist, focalLength, objectHeight }),
    [element, objectDist, focalLength, objectHeight]
  );

  const W = 760;
  const H = 420;
  const cx = W / 2;
  const cy = H / 2;
  const pxPerCm = 8.5;
  const toX = (x: number) => cx + x * pxPerCm;
  const toY = (y: number) => cy - y * pxPerCm;

  const objX = toX(res.u);
  const objTopY = toY(objectHeight);
  const imgX = res.v !== null ? toX(res.v) : 0;
  const imgTopY = res.imageHeight !== null ? toY(res.imageHeight) : 0;

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingRef.current || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const svgX = ((e.clientX - rect.left) / rect.width) * W;
    const cm = (cx - svgX) / pxPerCm;
    setObjectDist(Math.max(2, Math.min(40, Math.round(cm * 2) / 2)));
  };

  const reset = () => {
    setElement("convex_lens");
    setObjectDist(24);
    setFocalLength(12);
    setObjectHeight(5);
  };

  // Principal ray computation
  const renderRays = () => {
    if (!showRays) return null;
    const lines: React.ReactNode[] = [];
    const hitY = objTopY;
    const ray1Color = "#ef4444";
    const ray2Color = "#10b981";

    if (res.isMirror) {
      const fX = toX(res.f);
      // Ray 1: Parallel to axis → hits mirror at (cx, hitY) → reflects through/from F
      lines.push(<line key="m1-in" x1={objX} y1={hitY} x2={cx} y2={hitY} stroke={ray1Color} strokeWidth={2} />);
      if (element === "concave_mirror") {
        const dx = fX - cx;
        const dy = cy - hitY;
        const ext = 25;
        lines.push(<line key="m1-out" x1={cx} y1={hitY} x2={cx + dx * ext} y2={hitY + dy * ext} stroke={ray1Color} strokeWidth={2} />);
        if (res.nature === "virtual" && res.v !== null) {
          lines.push(<line key="m1-virt" x1={cx} y1={hitY} x2={imgX} y2={imgTopY} stroke={ray1Color} strokeDasharray="5 4" strokeWidth={1.6} />);
        }
      } else {
        // Convex mirror diverges away from F on right
        const dx = cx - fX;
        const dy = hitY - cy;
        lines.push(<line key="m1-out" x1={cx} y1={hitY} x2={cx + dx * 25} y2={hitY + dy * 25} stroke={ray1Color} strokeWidth={2} />);
        lines.push(<line key="m1-virt" x1={cx} y1={hitY} x2={fX} y2={cy} stroke={ray1Color} strokeDasharray="5 4" strokeWidth={1.6} />);
      }

      // Ray 2: To pole P (cx, cy) → reflects symmetrically
      lines.push(<line key="m2-in" x1={objX} y1={hitY} x2={cx} y2={cy} stroke={ray2Color} strokeWidth={2} />);
      const r2dx = objX - cx;
      const r2dy = cy - hitY; // reflected vertical flip
      lines.push(<line key="m2-out" x1={cx} y1={cy} x2={cx + r2dx * 6} y2={cy + r2dy * 6} stroke={ray2Color} strokeWidth={2} />);
      if (res.nature === "virtual" && res.v !== null) {
        lines.push(<line key="m2-virt" x1={cx} y1={cy} x2={imgX} y2={imgTopY} stroke={ray2Color} strokeDasharray="5 4" strokeWidth={1.6} />);
      }
    } else {
      // Thin Lens
      const fRightX = toX(Math.abs(res.f));
      const fLeftX = toX(-Math.abs(res.f));
      // Ray 1: Parallel → refracts through/from F
      lines.push(<line key="l1-in" x1={objX} y1={hitY} x2={cx} y2={hitY} stroke={ray1Color} strokeWidth={2} />);
      if (element === "convex_lens") {
        const dx = fRightX - cx;
        const dy = cy - hitY;
        lines.push(<line key="l1-out" x1={cx} y1={hitY} x2={cx + dx * 20} y2={hitY + dy * 20} stroke={ray1Color} strokeWidth={2} />);
        if (res.nature === "virtual" && res.v !== null) {
          lines.push(<line key="l1-virt" x1={cx} y1={hitY} x2={imgX} y2={imgTopY} stroke={ray1Color} strokeDasharray="5 4" strokeWidth={1.6} />);
        }
      } else {
        const dx = cx - fLeftX;
        const dy = hitY - cy;
        lines.push(<line key="l1-out" x1={cx} y1={hitY} x2={cx + dx * 20} y2={hitY + dy * 20} stroke={ray1Color} strokeWidth={2} />);
        lines.push(<line key="l1-virt" x1={cx} y1={hitY} x2={fLeftX} y2={cy} stroke={ray1Color} strokeDasharray="5 4" strokeWidth={1.6} />);
      }

      // Ray 2: Straight through optical centre (cx, cy)
      const dx = cx - objX;
      const dy = cy - hitY;
      lines.push(<line key="l2-in" x1={objX} y1={hitY} x2={cx + dx * 15} y2={cy + dy * 15} stroke={ray2Color} strokeWidth={2} />);
    }

    return <g>{lines}</g>;
  };

  return (
    <SimulatorWorkspace
      {...props}
      onReset={reset}
      controlsPanel={
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-1.5">
            {ELEMENTS.map((el) => (
              <button
                key={el.id}
                onClick={() => setElement(el.id)}
                className={`py-2 px-2 rounded-xl text-xs font-bold border cursor-pointer transition-all ${
                  element === el.id ? "bg-primary text-primary-foreground border-primary" : "bg-muted/40 border-border/60"
                }`}
              >
                {el.label}
              </button>
            ))}
          </div>

          <div className="space-y-3">
            <div className="space-y-1">
              <div className="flex justify-between font-mono text-xs"><span>Object Distance |u|</span><span>{objectDist.toFixed(1)} cm</span></div>
              <Slider value={[objectDist]} min={2} max={40} step={0.5} onValueChange={([v]) => setObjectDist(v)} />
            </div>
            <div className="space-y-1">
              <div className="flex justify-between font-mono text-xs"><span>Focal Length |f|</span><span>{focalLength.toFixed(1)} cm</span></div>
              <Slider value={[focalLength]} min={4} max={24} step={0.5} onValueChange={([v]) => setFocalLength(v)} />
            </div>
            <div className="space-y-1">
              <div className="flex justify-between font-mono text-xs"><span>Object Height h₀</span><span>{objectHeight.toFixed(1)} cm</span></div>
              <Slider value={[objectHeight]} min={2} max={12} step={0.5} onValueChange={([v]) => setObjectHeight(v)} />
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-border/60">
            <div className="flex items-center justify-between"><Label className="text-xs">Principal Rays</Label><Switch checked={showRays} onCheckedChange={setShowRays} /></div>
            <div className="flex items-center justify-between"><Label className="text-xs">F / C / 2F Labels</Label><Switch checked={showLabels} onCheckedChange={setShowLabels} /></div>
          </div>

          {/* Live Cartesian Readouts */}
          <div className="p-3 lab-neu-inset space-y-1.5 font-mono text-xs">
            <div className="text-xs font-bold text-primary uppercase">Cartesian Sign Convention</div>
            <div>{res.equationUsed} · {res.magnificationFormula}</div>
            <div>u = {res.u.toFixed(2)} cm · f = {res.f.toFixed(2)} cm</div>
            <div>v = {res.atInfinity ? "∞ (infinity)" : `${res.v!.toFixed(2)} cm`}</div>
            <div>m = {res.atInfinity ? "∞" : res.m!.toFixed(2)} · hᵢ = {res.atInfinity ? "∞" : `${res.imageHeight!.toFixed(2)} cm`}</div>
            <div className="pt-1 flex flex-wrap gap-1.5">
              <span className="px-2 py-0.5 rounded bg-primary/15 text-primary font-bold capitalize">{res.nature.replace("_", " ")}</span>
              {!res.atInfinity && (
                <>
                  <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-300 font-bold capitalize">{res.orientation}</span>
                  <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 font-bold capitalize">{res.size}</span>
                </>
              )}
            </div>
            <p className="text-xs font-sans text-muted-foreground pt-1">{res.notes}</p>
          </div>
        </div>
      }
    >
      <div className="lab-neu overflow-hidden shadow-sm">
        <div className="px-4 py-2 border-b border-border/60 text-xs text-muted-foreground flex justify-between">
          <span>Drag the blue object arrow horizontally to test cases</span>
          <span className="font-mono">Light flows Left → Right</span>
        </div>
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-[410px] block touch-none select-none"
          style={{ background: isDark ? "#07131d" : "#f7fbff" }}
          onPointerMove={handlePointerMove}
          onPointerUp={() => { draggingRef.current = false; }}
          onPointerLeave={() => { draggingRef.current = false; }}
        >
          {/* Principal Optical Axis */}
          <line x1={0} y1={cy} x2={W} y2={cy} stroke={isDark ? "#64748b" : "#334155"} strokeWidth={1.5} strokeDasharray="6 3" />

          {/* Optical Element */}
          {element === "concave_mirror" && (
            <path d={`M ${cx - 18} ${cy - 135} Q ${cx + 22} ${cy} ${cx - 18} ${cy + 135}`} fill="none" stroke="#38bdf8" strokeWidth={5} />
          )}
          {element === "convex_mirror" && (
            <path d={`M ${cx + 18} ${cy - 135} Q ${cx - 22} ${cy} ${cx + 18} ${cy + 135}`} fill="none" stroke="#38bdf8" strokeWidth={5} />
          )}
          {element === "convex_lens" && (
            <path d={`M ${cx} ${cy - 135} Q ${cx + 28} ${cy} ${cx} ${cy + 135} Q ${cx - 28} ${cy} ${cx} ${cy - 135}`} fill="rgba(56,189,248,0.22)" stroke="#38bdf8" strokeWidth={2.5} />
          )}
          {element === "concave_lens" && (
            <path d={`M ${cx - 18} ${cy - 135} L ${cx + 18} ${cy - 135} Q ${cx + 2} ${cy} ${cx + 18} ${cy + 135} L ${cx - 18} ${cy + 135} Q ${cx - 2} ${cy} ${cx - 18} ${cy - 135}`} fill="rgba(56,189,248,0.22)" stroke="#38bdf8" strokeWidth={2.5} />
          )}

          {/* Focal / 2F markers */}
          {showLabels && [-2, -1, 1, 2].map((mult) => {
            const x = toX(mult * focalLength);
            if (x < 20 || x > W - 20) return null;
            return (
              <g key={mult}>
                <circle cx={x} cy={cy} r={3.5} fill="#eab308" />
                <text x={x - 6} y={cy + 16} fontSize={10} fontWeight="bold" fill={isDark ? "#fde047" : "#a16207"}>
                  {Math.abs(mult) === 2 ? (res.isMirror ? "C" : "2F") : "F"}
                </text>
              </g>
            );
          })}

          {/* Principal Rays */}
          {renderRays()}

          {/* Object Arrow (draggable) */}
          <g
            className="cursor-ew-resize"
            onPointerDown={(e) => {
              (e.target as Element).setPointerCapture?.(e.pointerId);
              draggingRef.current = true;
            }}
          >
            <line x1={objX} y1={cy} x2={objX} y2={objTopY} stroke="#0ea5e9" strokeWidth={4} />
            <polygon points={`${objX},${objTopY - 8} ${objX - 6},${objTopY + 4} ${objX + 6},${objTopY + 4}`} fill="#0ea5e9" />
            <text x={objX - 18} y={cy + 18} fontSize={11} fontWeight="bold" fill="#0ea5e9">Object</text>
          </g>

          {/* Image Arrow */}
          {!res.atInfinity && res.v !== null && res.imageHeight !== null && imgX > -60 && imgX < W + 60 && (
            <g>
              <line
                x1={imgX}
                y1={cy}
                x2={imgX}
                y2={imgTopY}
                stroke={res.nature === "real" ? "#f97316" : "#a855f7"}
                strokeWidth={3.5}
                strokeDasharray={res.nature === "virtual" ? "5 3" : undefined}
              />
              <circle cx={imgX} cy={imgTopY} r={4} fill={res.nature === "real" ? "#f97316" : "#a855f7"} />
              <text x={imgX - 16} y={res.imageHeight >= 0 ? imgTopY - 10 : imgTopY + 18} fontSize={11} fontWeight="bold" fill={res.nature === "real" ? "#f97316" : "#a855f7"}>
                Image
              </text>
            </g>
          )}
        </svg>
      </div>
    </SimulatorWorkspace>
  );
}
