import React, { useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  analyzeLineLine,
  analyzePlanePlane,
  analyzeLinePlane,
  parseSymmetricLine,
  parsePlaneString,
  fmtNum,
  fmtVec,
  type Line3D,
  type Plane3D,
} from "@/lib/lab/geometryEngine";
import { ThreeCanvas } from "../ThreeCanvas";
import { SimulatorWorkspace } from "../SimulatorWorkspace";
import type { SimulatorProps } from "./FunctionGrapher";

type GeomMode = "line-line" | "plane-plane" | "line-plane";

function addLineMesh(
  scene: THREE.Scene,
  line: Line3D,
  color: number,
  length = 12,
  showDirArrow = true
) {
  const dir = new THREE.Vector3(line.dir.x, line.dir.y, line.dir.z);
  if (dir.lengthSq() < 1e-9) return;
  dir.normalize();
  const p = new THREE.Vector3(line.point.x, line.point.y, line.point.z);
  const start = p.clone().addScaledVector(dir, -length / 2);
  const end = p.clone().addScaledVector(dir, length / 2);
  const geo = new THREE.BufferGeometry().setFromPoints([start, end]);
  const mat = new THREE.LineBasicMaterial({ color });
  scene.add(new THREE.Line(geo, mat));

  const ptMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 16, 16),
    new THREE.MeshStandardMaterial({ color })
  );
  ptMesh.position.copy(p);
  scene.add(ptMesh);

  if (showDirArrow) {
    scene.add(new THREE.ArrowHelper(dir, p, 1.8, color, 0.35, 0.2));
  }
}

function addPlaneMesh(scene: THREE.Scene, plane: Plane3D, color: number, showNormal = true) {
  const n = new THREE.Vector3(plane.a, plane.b, plane.c);
  if (n.lengthSq() < 1e-9) return;
  const nLen = n.length();
  const nUnit = n.clone().divideScalar(nLen);
  const center = nUnit.clone().multiplyScalar(-plane.d / nLen);

  const geo = new THREE.PlaneGeometry(8, 8);
  const mat = new THREE.MeshStandardMaterial({
    color,
    transparent: true,
    opacity: 0.35,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(center);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), nUnit);
  scene.add(mesh);

  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(geo),
    new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.75 })
  );
  edges.position.copy(mesh.position);
  edges.quaternion.copy(mesh.quaternion);
  scene.add(edges);

  if (showNormal) {
    scene.add(new THREE.ArrowHelper(nUnit, center, 2.0, color, 0.35, 0.2));
  }
}

export default function CoordinateGeometry3D(props: SimulatorProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [mode, setMode] = useState<GeomMode>("line-line");
  const [line1Str, setLine1Str] = useState("x/1 = y/0.001 = z/0.001");
  const [line2Str, setLine2Str] = useState("x/0.001 = y/1 = (z-3)/0.001");
  const [plane1Str, setPlane1Str] = useState("2x - y + 2z - 3 = 0");
  const [plane2Str, setPlane2Str] = useState("4x - 2y + 4z + 6 = 0");

  // Direct numeric overrides for convenience (clean exact skew example)
  const [usePresetMode, setUsePresetMode] = useState(true);
  const [l1, setL1] = useState<Line3D>({ point: { x: 0, y: 0, z: 0 }, dir: { x: 1, y: 0, z: 0 } });
  const [l2, setL2] = useState<Line3D>({ point: { x: 0, y: 0, z: 4 }, dir: { x: 0, y: 1, z: 0 } });
  const [showGrid, setShowGrid] = useState(true);
  const [showVectors, setShowVectors] = useState(true);
  const [color1, setColor1] = useState("#0ea5e9");
  const [color2, setColor2] = useState("#f97316");

  const parsedL1 = useMemo(() => (usePresetMode ? { ok: true as const, line: l1 } : parseSymmetricLine(line1Str)), [usePresetMode, l1, line1Str]);
  const parsedL2 = useMemo(() => (usePresetMode ? { ok: true as const, line: l2 } : parseSymmetricLine(line2Str)), [usePresetMode, l2, line2Str]);
  const parsedP1 = useMemo(() => parsePlaneString(plane1Str), [plane1Str]);
  const parsedP2 = useMemo(() => parsePlaneString(plane2Str), [plane2Str]);

  const analysis = useMemo(() => {
    if (mode === "line-line") {
      if (!parsedL1.ok) return { error: `L₁: ${parsedL1.error}` };
      if (!parsedL2.ok) return { error: `L₂: ${parsedL2.error}` };
      return { kind: "line-line" as const, data: analyzeLineLine(parsedL1.line, parsedL2.line) };
    }
    if (mode === "plane-plane") {
      if (!parsedP1.ok) return { error: `P₁: ${parsedP1.error}` };
      if (!parsedP2.ok) return { error: `P₂: ${parsedP2.error}` };
      return { kind: "plane-plane" as const, data: analyzePlanePlane(parsedP1.plane, parsedP2.plane) };
    }
    if (!parsedL1.ok) return { error: `Line: ${parsedL1.error}` };
    if (!parsedP1.ok) return { error: `Plane: ${parsedP1.error}` };
    return { kind: "line-plane" as const, data: analyzeLinePlane(parsedL1.line, parsedP1.plane) };
  }, [mode, parsedL1, parsedL2, parsedP1, parsedP2]);

  const reset = () => {
    setMode("line-line");
    setUsePresetMode(true);
    setL1({ point: { x: 0, y: 0, z: 0 }, dir: { x: 1, y: 0, z: 0 } });
    setL2({ point: { x: 0, y: 0, z: 4 }, dir: { x: 0, y: 1, z: 0 } });
    setPlane1Str("2x - y + 2z - 3 = 0");
    setPlane2Str("4x - 2y + 4z + 6 = 0");
  };

  const handleExport = () => {
    if (!canvasRef.current) return;
    const a = document.createElement("a");
    a.href = canvasRef.current.toDataURL("image/png");
    a.download = "3d-coordinate-geometry.png";
    a.click();
  };

  return (
    <SimulatorWorkspace
      {...props}
      onReset={reset}
      onExport={handleExport}
      controlsPanel={
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                { id: "line-line", label: "Line–Line" },
                { id: "plane-plane", label: "Plane–Plane" },
                { id: "line-plane", label: "Line–Plane" },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                onClick={() => setMode(m.id)}
                className={`py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                  mode === m.id ? "bg-primary text-primary-foreground border-primary" : "bg-muted/40 border-border/60"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {(mode === "line-line" || mode === "line-plane") && (
            <div className="space-y-2 p-2.5 rounded-xl border border-border/60 bg-muted/20">
              <div className="flex items-center justify-between">
                <span className="font-bold" style={{ color: color1 }}>Line 1</span>
                <div className="flex items-center gap-2">
                  <input type="color" value={color1} onChange={(e) => setColor1(e.target.value)} className="w-5 h-5 rounded cursor-pointer" />
                  <button
                    onClick={() => setUsePresetMode((v) => !v)}
                    className="text-xs underline text-primary cursor-pointer"
                  >
                    {usePresetMode ? "Use Eq. Text" : "Use Vectors"}
                  </button>
                </div>
              </div>
              {usePresetMode ? (
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Point p₁ (x, y, z)</Label>
                  <div className="grid grid-cols-3 gap-1">
                    {(["x", "y", "z"] as const).map((axis) => (
                      <Input key={axis} type="number" step="0.5" value={l1.point[axis]} onChange={(e) => setL1((c) => ({ ...c, point: { ...c.point, [axis]: Number(e.target.value) } }))} className="h-8 text-xs font-mono" />
                    ))}
                  </div>
                  <Label className="text-xs text-muted-foreground">Direction d₁ (a, b, c)</Label>
                  <div className="grid grid-cols-3 gap-1">
                    {(["x", "y", "z"] as const).map((axis) => (
                      <Input key={axis} type="number" step="0.5" value={l1.dir[axis]} onChange={(e) => setL1((c) => ({ ...c, dir: { ...c.dir, [axis]: Number(e.target.value) } }))} className="h-8 text-xs font-mono" />
                    ))}
                  </div>
                </div>
              ) : (
                <Input value={line1Str} onChange={(e) => setLine1Str(e.target.value)} className="h-8 text-xs font-mono" placeholder="(x-1)/2 = (y+3)/-1 = z/4" />
              )}
            </div>
          )}

          {mode === "line-line" && (
            <div className="space-y-2 p-2.5 rounded-xl border border-border/60 bg-muted/20">
              <div className="flex items-center justify-between">
                <span className="font-bold" style={{ color: color2 }}>Line 2</span>
                <input type="color" value={color2} onChange={(e) => setColor2(e.target.value)} className="w-5 h-5 rounded cursor-pointer" />
              </div>
              {usePresetMode ? (
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Point p₂ (x, y, z)</Label>
                  <div className="grid grid-cols-3 gap-1">
                    {(["x", "y", "z"] as const).map((axis) => (
                      <Input key={axis} type="number" step="0.5" value={l2.point[axis]} onChange={(e) => setL2((c) => ({ ...c, point: { ...c.point, [axis]: Number(e.target.value) } }))} className="h-8 text-xs font-mono" />
                    ))}
                  </div>
                  <Label className="text-xs text-muted-foreground">Direction d₂ (a, b, c)</Label>
                  <div className="grid grid-cols-3 gap-1">
                    {(["x", "y", "z"] as const).map((axis) => (
                      <Input key={axis} type="number" step="0.5" value={l2.dir[axis]} onChange={(e) => setL2((c) => ({ ...c, dir: { ...c.dir, [axis]: Number(e.target.value) } }))} className="h-8 text-xs font-mono" />
                    ))}
                  </div>
                </div>
              ) : (
                <Input value={line2Str} onChange={(e) => setLine2Str(e.target.value)} className="h-8 text-xs font-mono" placeholder="(x)/1 = (y)/2 = (z-3)/-1" />
              )}
            </div>
          )}

          {(mode === "plane-plane" || mode === "line-plane") && (
            <div className="space-y-1.5 p-2.5 rounded-xl border border-border/60 bg-muted/20">
              <div className="flex items-center justify-between">
                <Label className="font-bold" style={{ color: color1 }}>Plane 1</Label>
                <input type="color" value={color1} onChange={(e) => setColor1(e.target.value)} className="w-5 h-5 rounded cursor-pointer" />
              </div>
              <Input value={plane1Str} onChange={(e) => setPlane1Str(e.target.value)} className="h-8 text-xs font-mono" placeholder="2x - y + 2z - 3 = 0" />
            </div>
          )}

          {mode === "plane-plane" && (
            <div className="space-y-1.5 p-2.5 rounded-xl border border-border/60 bg-muted/20">
              <div className="flex items-center justify-between">
                <Label className="font-bold" style={{ color: color2 }}>Plane 2</Label>
                <input type="color" value={color2} onChange={(e) => setColor2(e.target.value)} className="w-5 h-5 rounded cursor-pointer" />
              </div>
              <Input value={plane2Str} onChange={(e) => setPlane2Str(e.target.value)} className="h-8 text-xs font-mono" placeholder="4x - 2y + 4z + 6 = 0" />
            </div>
          )}

          <div className="flex items-center justify-between">
            <Label className="text-xs">Show Coordinate Grid</Label>
            <Switch checked={showGrid} onCheckedChange={setShowGrid} />
          </div>
          <div className="flex items-center justify-between">
            <Label className="text-xs">Show Direction / Normal Vectors</Label>
            <Switch checked={showVectors} onCheckedChange={setShowVectors} />
          </div>

          {/* Step-by-step live derivation */}
          <div className="p-3 lab-neu-inset space-y-2 font-mono text-xs">
            {"error" in analysis && analysis.error ? (
              <p className="text-red-500">{analysis.error}</p>
            ) : analysis.data && !analysis.data.valid ? (
              <p className="text-red-500">{analysis.data.error}</p>
            ) : analysis.kind === "line-line" && analysis.data.valid ? (
              <>
                <div className="text-xs font-bold text-primary capitalize">
                  Relation: {analysis.data.relation} {analysis.data.isPerpendicular ? "· Perpendicular" : ""}
                </div>
                <div>Angle θ = {fmtNum(analysis.data.angleDeg)}°</div>
                <div>Shortest Distance = {fmtNum(analysis.data.shortestDistance)}</div>
                {analysis.data.intersection && <div>Intersection: {fmtVec(analysis.data.intersection)}</div>}
                <div className="pt-1 border-t border-border/50 space-y-1 text-xs text-muted-foreground">
                  {analysis.data.steps.map((s, i) => <div key={i}>{s}</div>)}
                </div>
              </>
            ) : analysis.kind === "plane-plane" && analysis.data.valid ? (
              <>
                <div className="text-xs font-bold text-primary capitalize">
                  Relation: {analysis.data.relation} {analysis.data.isPerpendicular ? "· Perpendicular" : ""}
                </div>
                <div>Angle θ = {fmtNum(analysis.data.angleDeg)}°</div>
                <div>Distance = {fmtNum(analysis.data.distance)}</div>
                <div className="pt-1 border-t border-border/50 space-y-1 text-xs text-muted-foreground">
                  {analysis.data.steps.map((s, i) => <div key={i}>{s}</div>)}
                </div>
              </>
            ) : analysis.kind === "line-plane" && analysis.data.valid ? (
              <>
                <div className="text-xs font-bold text-primary capitalize">
                  Relation: {analysis.data.relation.replace(/_/g, " ")} {analysis.data.isPerpendicular ? "· Perpendicular" : ""}
                </div>
                <div>Angle θ = {fmtNum(analysis.data.angleDeg)}°</div>
                {analysis.data.intersection && <div>Intersection: {fmtVec(analysis.data.intersection)}</div>}
                {analysis.data.distance > 0 && <div>Distance = {fmtNum(analysis.data.distance)}</div>}
                <div className="pt-1 border-t border-border/50 space-y-1 text-xs text-muted-foreground">
                  {analysis.data.steps.map((s, i) => <div key={i}>{s}</div>)}
                </div>
              </>
            ) : null}
          </div>
        </div>
      }
    >
      <ThreeCanvas
        canvasRefOut={canvasRef}
        cameraPosition={[7, 6, 9]}
        className="h-[460px] w-full"
        deps={[mode, parsedL1, parsedL2, parsedP1, parsedP2, showGrid, showVectors, color1, color2]}
        buildScene={({ scene, isDark }) => {
          if (showGrid) {
            const grid = new THREE.GridHelper(12, 12, isDark ? 0x334155 : 0x94a3b8, isDark ? 0x1e293b : 0xcbd5e1);
            scene.add(grid);
          }
          scene.add(new THREE.AxesHelper(5.5));

          const c1 = parseInt(color1.replace("#", ""), 16);
          const c2 = parseInt(color2.replace("#", ""), 16);

          if (mode === "line-line" && parsedL1.ok && parsedL2.ok) {
            addLineMesh(scene, parsedL1.line, c1, 12, showVectors);
            addLineMesh(scene, parsedL2.line, c2, 12, showVectors);
            const res = analyzeLineLine(parsedL1.line, parsedL2.line);
            if (res.valid && res.closestPoints) {
              const [q1, q2] = res.closestPoints;
              const v1 = new THREE.Vector3(q1.x, q1.y, q1.z);
              const v2 = new THREE.Vector3(q2.x, q2.y, q2.z);
              scene.add(
                new THREE.Line(
                  new THREE.BufferGeometry().setFromPoints([v1, v2]),
                  new THREE.LineBasicMaterial({ color: 0xef4444 })
                )
              );
              [v1, v2].forEach((v) => {
                const m = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 16), new THREE.MeshStandardMaterial({ color: 0xef4444 }));
                m.position.copy(v);
                scene.add(m);
              });
            }
            if (res.valid && res.intersection) {
              const m = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 16), new THREE.MeshStandardMaterial({ color: 0x10b981 }));
              m.position.set(res.intersection.x, res.intersection.y, res.intersection.z);
              scene.add(m);
            }
          } else if (mode === "plane-plane" && parsedP1.ok && parsedP2.ok) {
            addPlaneMesh(scene, parsedP1.plane, c1, showVectors);
            addPlaneMesh(scene, parsedP2.plane, c2, showVectors);
            const res = analyzePlanePlane(parsedP1.plane, parsedP2.plane);
            if (res.valid && res.intersectionLine) {
              addLineMesh(scene, res.intersectionLine, 0x10b981, 12, false);
            }
          } else if (mode === "line-plane" && parsedL1.ok && parsedP1.ok) {
            addLineMesh(scene, parsedL1.line, c2, 12, showVectors);
            addPlaneMesh(scene, parsedP1.plane, c1, showVectors);
            const res = analyzeLinePlane(parsedL1.line, parsedP1.plane);
            if (res.valid && res.intersection) {
              const m = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 16), new THREE.MeshStandardMaterial({ color: 0xef4444 }));
              m.position.set(res.intersection.x, res.intersection.y, res.intersection.z);
              scene.add(m);
            }
          }
        }}
      />
    </SimulatorWorkspace>
  );
}
