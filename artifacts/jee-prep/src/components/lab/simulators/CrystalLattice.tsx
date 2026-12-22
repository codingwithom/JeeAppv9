import React, { useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { computeCrystalMetrics, type CrystalType } from "@/lib/lab/chemistryEngine";
import { getCrystalCoords } from "@/data/lab/crystalData";
import { ThreeCanvas } from "../ThreeCanvas";
import { SimulatorWorkspace } from "../SimulatorWorkspace";
import type { SimulatorProps } from "./FunctionGrapher";

export default function CrystalLattice(props: SimulatorProps) {
  const [type, setType] = useState<CrystalType>("FCC");
  const [atomRadiusPm, setAtomRadiusPm] = useState(145);
  const [visualRadius, setVisualRadius] = useState(0.22);
  const [explode, setExplode] = useState(0);
  const [sliceY, setSliceY] = useState(1.0);
  const [opacity, setOpacity] = useState(0.95);
  const [showOcta, setShowOcta] = useState(false);
  const [showTetra, setShowTetra] = useState(false);
  const [autoRotate, setAutoRotate] = useState(true);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const metrics = useMemo(() => computeCrystalMetrics(type), [type]);
  const coords = useMemo(() => getCrystalCoords(type), [type]);
  const computedEdge = metrics.edgeFromRadius(atomRadiusPm);

  const reset = () => {
    setType("FCC");
    setExplode(0);
    setSliceY(1);
    setVisualRadius(0.22);
    setOpacity(0.95);
    setShowOcta(false);
    setShowTetra(false);
  };

  return (
    <SimulatorWorkspace
      {...props}
      onReset={reset}
      onExport={() => {
        if (!canvasRef.current) return;
        const a = document.createElement("a");
        a.href = canvasRef.current.toDataURL("image/png");
        a.download = `crystal-${type.toLowerCase()}.png`;
        a.click();
      }}
      controlsPanel={
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-1.5">
            {(["SC", "BCC", "FCC", "HCP"] as CrystalType[]).map((t) => (
              <button
                key={t}
                onClick={() => setType(t)}
                className={`py-2 rounded-xl font-bold border cursor-pointer ${
                  type === t ? "bg-primary text-primary-foreground border-primary" : "bg-muted/40 border-border/60"
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="space-y-2.5">
            <div className="space-y-1">
              <div className="flex justify-between font-mono text-xs"><span>Atom Display Radius</span><span>{visualRadius.toFixed(2)}</span></div>
              <Slider value={[visualRadius]} min={0.08} max={0.36} step={0.02} onValueChange={([v]) => setVisualRadius(v)} />
            </div>
            <div className="space-y-1">
              <div className="flex justify-between font-mono text-xs"><span>Explode Unit Cell</span><span>{Math.round(explode * 100)}%</span></div>
              <Slider value={[explode]} min={0} max={1} step={0.05} onValueChange={([v]) => setExplode(v)} />
            </div>
            <div className="space-y-1">
              <div className="flex justify-between font-mono text-xs"><span>Slice Plane (y ≤)</span><span>{sliceY.toFixed(2)}</span></div>
              <Slider value={[sliceY]} min={-0.6} max={1.0} step={0.05} onValueChange={([v]) => setSliceY(v)} />
            </div>
            <div className="space-y-1">
              <div className="flex justify-between font-mono text-xs"><span>Atom Opacity</span><span>{Math.round(opacity * 100)}%</span></div>
              <Slider value={[opacity]} min={0.25} max={1} step={0.05} onValueChange={([v]) => setOpacity(v)} />
            </div>
            <div className="space-y-1">
              <div className="flex justify-between font-mono text-xs"><span>Real Atomic Radius r</span><span>{atomRadiusPm} pm</span></div>
              <Slider value={[atomRadiusPm]} min={60} max={260} step={5} onValueChange={([v]) => setAtomRadiusPm(v)} />
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-border/60">
            <div className="flex items-center justify-between"><Label className="text-xs">Auto-Rotate Scene</Label><Switch checked={autoRotate} onCheckedChange={setAutoRotate} /></div>
            <div className="flex items-center justify-between"><Label className="text-xs text-emerald-500 font-semibold">Octahedral Voids ({metrics.octahedralVoids})</Label><Switch checked={showOcta} onCheckedChange={setShowOcta} /></div>
            <div className="flex items-center justify-between"><Label className="text-xs text-rose-500 font-semibold">Tetrahedral Voids ({metrics.tetrahedralVoids})</Label><Switch checked={showTetra} onCheckedChange={setShowTetra} /></div>
          </div>

          <div className="p-3 lab-neu-inset font-mono text-xs space-y-1">
            <div className="font-sans font-bold text-primary">{metrics.name}</div>
            <div>Atoms/unit cell (Z): <strong>{metrics.atomsPerUnitCell}</strong></div>
            <div>Coordination Number: <strong>{metrics.coordinationNumber}</strong></div>
            <div>Packing Efficiency: <strong>{metrics.packingEfficiencyPct.toFixed(2)}%</strong></div>
            <div>Empty Void Space: <strong>{metrics.voidFractionPct.toFixed(2)}%</strong></div>
            <div>Relation: <strong>{metrics.radiusEdgeFormula}</strong></div>
            <div>For r={atomRadiusPm} pm ⇒ a = <strong>{computedEdge.toFixed(1)} pm</strong></div>
            <div className="font-sans text-xs text-muted-foreground pt-1">Examples: {metrics.examples}</div>
          </div>
        </div>
      }
    >
      <div className="space-y-2">
        <ThreeCanvas
          canvasRefOut={canvasRef}
          cameraPosition={[2.1, 1.8, 2.5]}
          className="h-[460px] w-full"
          autoRotate={autoRotate}
          deps={[type, visualRadius, explode, sliceY, opacity, showOcta, showTetra]}
          buildScene={({ scene, isDark }) => {
            const scale = 1 + explode * 0.85;
            // Edges
            const lineMat = new THREE.LineBasicMaterial({ color: isDark ? 0x64748b : 0x334155 });
            coords.edges.forEach(([a, b]) => {
              const g = new THREE.BufferGeometry().setFromPoints([
                new THREE.Vector3(a[0], a[1], a[2]),
                new THREE.Vector3(b[0], b[1], b[2]),
              ]);
              scene.add(new THREE.Line(g, lineMat));
            });

            // Atoms
            const roleColors = {
              corner: 0x0ea5e9,
              body: 0xf97316,
              face: 0x10b981,
              "hcp-layer": 0xa855f7,
            };
            coords.atoms.forEach((a) => {
              if (a.pos[1] > sliceY) return;
              const m = new THREE.Mesh(
                new THREE.SphereGeometry(visualRadius, 24, 24),
                new THREE.MeshStandardMaterial({
                  color: roleColors[a.role],
                  transparent: opacity < 1,
                  opacity,
                  roughness: 0.25,
                  metalness: 0.2,
                })
              );
              m.position.set(a.pos[0] * scale, a.pos[1] * scale, a.pos[2] * scale);
              scene.add(m);
            });

            // Octahedral voids
            if (showOcta) {
              const octMat = new THREE.MeshStandardMaterial({ color: 0x10b981, transparent: true, opacity: 0.8 });
              coords.octahedralVoids.forEach((v) => {
                if (v[1] > sliceY) return;
                const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.11), octMat);
                m.position.set(v[0] * scale, v[1] * scale, v[2] * scale);
                scene.add(m);
              });
            }
            // Tetrahedral voids
            if (showTetra) {
              const tetMat = new THREE.MeshStandardMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.85 });
              coords.tetrahedralVoids.forEach((v) => {
                if (v[1] > sliceY) return;
                const m = new THREE.Mesh(new THREE.TetrahedronGeometry(0.1), tetMat);
                m.position.set(v[0] * scale, v[1] * scale, v[2] * scale);
                scene.add(m);
              });
            }
          }}
        />
        <div className="flex flex-wrap gap-3 text-xs text-muted-foreground px-2">
          <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-sky-500" /> Corner</span>
          <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-orange-500" /> Body Centre</span>
          <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Face Centre / Octa. Void</span>
          <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-rose-500" /> Tetra. Void</span>
        </div>
      </div>
    </SimulatorWorkspace>
  );
}
