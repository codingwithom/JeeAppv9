import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { SimulatorWorkspace } from "../SimulatorWorkspace";
import type { SimulatorProps } from "./FunctionGrapher";
import { useAppContext } from "@/context/AppContext";

type BondPresetId = "ss-sigma" | "sp-sigma" | "pp-sigma" | "pp-pi" | "double-bond" | "triple-bond";

interface BondPreset {
  id: BondPresetId;
  label: string;
  formula: string;
  bondDesc: string;
  hybridization: string;
  bondOrder: number;
  sigmaCount: number;
  piCount: number;
  rotation: string;
  overlapType: string;
  nodalPlane: string;
  strengthRank: string;
  notes: string[];
}

const PRESETS: BondPreset[] = [
  {
    id: "ss-sigma",
    label: "s–s σ",
    formula: "H₂",
    bondDesc: "1 Sigma (σ) — Head-on",
    hybridization: "1s – 1s",
    bondOrder: 1,
    sigmaCount: 1,
    piCount: 0,
    rotation: "Free rotation",
    overlapType: "Axial (head-on) symmetric",
    nodalPlane: "0 nodal planes along axis",
    strengthRank: "Strong (cylindrically symmetric)",
    notes: [
      "Electron density is concentrated directly between both nuclei along the internuclear axis.",
      "Can rotate freely around the bond axis without breaking the overlap.",
    ],
  },
  {
    id: "sp-sigma",
    label: "s–p σ",
    formula: "HF / HCl",
    bondDesc: "1 Sigma (σ) — Head-on",
    hybridization: "1s – npₓ",
    bondOrder: 1,
    sigmaCount: 1,
    piCount: 0,
    rotation: "Free rotation",
    overlapType: "Axial (s + positive p lobe)",
    nodalPlane: "0 nodal planes along axis",
    strengthRank: "Stronger than s–s (directional p lobe)",
    notes: [
      "Only the same-sign (+) lobe of the p orbital overlaps constructively with the s orbital.",
      "Directional character of p orbital increases overlap compared to s–s.",
    ],
  },
  {
    id: "pp-sigma",
    label: "p–p σ",
    formula: "F₂ / Cl₂",
    bondDesc: "1 Sigma (σ) — Head-on",
    hybridization: "npₓ – npₓ",
    bondOrder: 1,
    sigmaCount: 1,
    piCount: 0,
    rotation: "Free rotation",
    overlapType: "Co-axial head-on overlap",
    nodalPlane: "0 along internuclear axis",
    strengthRank: "Strongest pure p overlap (σ > π)",
    notes: [
      "At equal principal quantum number n: p–p (σ) > s–p (σ) > s–s (σ) > p–p (π).",
      "In F₂, small size causes lone-pair repulsion which anomalously weakens the F–F bond.",
    ],
  },
  {
    id: "pp-pi",
    label: "p–p π",
    formula: "Sideways π",
    bondDesc: "1 Pi (π) — Lateral",
    hybridization: "pᵧ – pᵧ",
    bondOrder: 1,
    sigmaCount: 0,
    piCount: 1,
    rotation: "Restricted",
    overlapType: "Sideways (lateral) above & below axis",
    nodalPlane: "1 nodal plane containing internuclear axis",
    strengthRank: "Weaker than σ (smaller overlap extent)",
    notes: [
      "Overlap occurs perpendicular to the internuclear axis (both +/+ above and −/− below).",
      "A π bond never forms independently without a σ bond already holding nuclei together.",
    ],
  },
  {
    id: "double-bond",
    label: "1σ + 1π",
    formula: "C=C (Ethene)",
    bondDesc: "Double Bond (1σ + 1π)",
    hybridization: "sp² – sp²",
    bondOrder: 2,
    sigmaCount: 1,
    piCount: 1,
    rotation: "Restricted (cis/trans possible)",
    overlapType: "1 axial σ + 1 lateral pᵧ–pᵧ π",
    nodalPlane: "1 molecular nodal plane",
    strengthRank: "Stronger & shorter than C–C (~134 pm)",
    notes: [
      "σ bond forms the planar sp² skeleton (120°); unhybridized pᵧ orbitals overlap laterally for π.",
      "Restricted rotation about C=C enables geometrical (cis–trans) isomerism.",
    ],
  },
  {
    id: "triple-bond",
    label: "1σ + 2π",
    formula: "C≡C (Ethyne)",
    bondDesc: "Triple Bond (1σ + 2π)",
    hybridization: "sp – sp",
    bondOrder: 3,
    sigmaCount: 1,
    piCount: 2,
    rotation: "Locked linear",
    overlapType: "1 axial σ + 2 orthogonal π (pᵧ & p_z)",
    nodalPlane: "2 orthogonal nodal planes",
    strengthRank: "Strongest & shortest C–C (~120 pm)",
    notes: [
      "Two perpendicular unhybridized p orbitals (pᵧ, p_z) form two orthogonal π clouds around the σ axis.",
      "50% s-character makes sp carbon more electronegative (terminal alkyne H is weakly acidic).",
    ],
  },
];

export default function OrbitalBondingLab(props: SimulatorProps) {
  const { theme } = useAppContext();
  const isDark = theme === "dark";

  const [presetId, setPresetId] = useState<BondPresetId>("double-bond");
  const [separation, setSeparation] = useState(2.35); // internuclear distance control
  const [showAxis, setShowAxis] = useState(true);
  const [showNodalPlane, setShowNodalPlane] = useState(true);

  const preset = PRESETS.find((p) => p.id === presetId) ?? PRESETS[0];
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    } catch {
      return;
    }

    const w = container.clientWidth || 640;
    const h = container.clientHeight || 400;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    renderer.setClearColor(0x000000, 0);
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 100);
    camera.position.set(0, 0.6, 7.6);

    scene.add(new THREE.AmbientLight(0xffffff, isDark ? 0.9 : 1.15));
    const key = new THREE.DirectionalLight(0xffffff, 1.3);
    key.position.set(5, 6, 8);
    scene.add(key);

    const disposables: Array<{ dispose: () => void }> = [];
    const track = <T extends { dispose: () => void }>(x: T): T => {
      disposables.push(x);
      return x;
    };

    const root = new THREE.Group();
    scene.add(root);

    const posMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x3b82f6,
        emissive: 0x2563eb,
        emissiveIntensity: 0.25,
        transparent: true,
        opacity: 0.72,
        roughness: 0.28,
      })
    );
    const negMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xf43f5e,
        emissive: 0xe11d48,
        emissiveIntensity: 0.2,
        transparent: true,
        opacity: 0.68,
        roughness: 0.28,
      })
    );
    const piCloudPosMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xa855f7,
        emissive: 0x9333ea,
        emissiveIntensity: 0.3,
        transparent: true,
        opacity: 0.56,
        roughness: 0.3,
      })
    );
    const piCloudNegMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xd97706,
        emissiveIntensity: 0.25,
        transparent: true,
        opacity: 0.52,
        roughness: 0.3,
      })
    );
    const nucMat = track(
      new THREE.MeshStandardMaterial({ color: isDark ? 0xf8fafc : 0x0f172a, roughness: 0.2, metalness: 0.3 })
    );

    const half = separation / 2;
    const leftNuc = new THREE.Mesh(track(new THREE.SphereGeometry(0.18, 24, 24)), nucMat);
    leftNuc.position.set(-half, 0, 0);
    const rightNuc = new THREE.Mesh(track(new THREE.SphereGeometry(0.18, 24, 24)), nucMat);
    rightNuc.position.set(half, 0, 0);
    root.add(leftNuc, rightNuc);

    // Helper: create a teardrop p-orbital lobe extending from nucleus along dir
    const addLobe = (origin: THREE.Vector3, dir: THREE.Vector3, mat: THREE.Material, len = 1.45, rad = 0.58) => {
      const geo = track(new THREE.SphereGeometry(1, 22, 18));
      geo.scale(rad, len * 0.5, rad);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(origin).add(dir.clone().normalize().multiplyScalar(len * 0.52));
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
      root.add(mesh);
    };

    // Internuclear axis line
    if (showAxis) {
      const axisGeo = track(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(-3.6, 0, 0),
          new THREE.Vector3(3.6, 0, 0),
        ])
      );
      const axisMat = track(
        new THREE.LineBasicMaterial({ color: isDark ? 0x94a3b8 : 0x475569, transparent: true, opacity: 0.65 })
      );
      root.add(new THREE.Line(axisGeo, axisMat));
    }

    // Nodal plane for π bonds
    if (showNodalPlane && (presetId === "pp-pi" || presetId === "double-bond" || presetId === "triple-bond")) {
      const planeGeo = track(new THREE.PlaneGeometry(5.6, 2.8));
      const planeMat = track(
        new THREE.MeshBasicMaterial({
          color: isDark ? 0x38bdf8 : 0x0284c7,
          transparent: true,
          opacity: 0.12,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      const plane = new THREE.Mesh(planeGeo, planeMat);
      plane.rotation.x = Math.PI / 2;
      root.add(plane);
    }

    // Helper: add lateral π bond bridge (banana-shaped upper/lower cloud)
    const addPiCloud = (axis: "y" | "z", matA: THREE.Material, matB: THREE.Material) => {
      const offset = 0.85;
      const lobeLen = Math.max(0.85, separation * 0.95);
      const makeCloud = (sign: number, mat: THREE.Material) => {
        const g = track(new THREE.SphereGeometry(1, 24, 18));
        g.scale(lobeLen * 0.62, 0.42, 0.42);
        const m = new THREE.Mesh(g, mat);
        if (axis === "y") m.position.set(0, sign * offset, 0);
        else m.position.set(0, 0, sign * offset);
        root.add(m);

        // Parent p lobes on both nuclei
        const dir = axis === "y" ? new THREE.Vector3(0, sign, 0) : new THREE.Vector3(0, 0, sign);
        addLobe(leftNuc.position, dir, mat, 1.32, 0.42);
        addLobe(rightNuc.position, dir, mat, 1.32, 0.42);
      };
      makeCloud(1, matA);
      makeCloud(-1, matB);
    };

    // Build preset orbitals
    if (presetId === "ss-sigma") {
      const sGeo = track(new THREE.SphereGeometry(1.18, 30, 26));
      const sL = new THREE.Mesh(sGeo, posMat);
      sL.position.copy(leftNuc.position);
      const sR = new THREE.Mesh(sGeo, posMat);
      sR.position.copy(rightNuc.position);
      root.add(sL, sR);
    } else if (presetId === "sp-sigma") {
      const sGeo = track(new THREE.SphereGeometry(1.08, 28, 24));
      const sL = new THREE.Mesh(sGeo, posMat);
      sL.position.copy(leftNuc.position);
      root.add(sL);
      addLobe(rightNuc.position, new THREE.Vector3(-1, 0, 0), posMat, 1.65, 0.62);
      addLobe(rightNuc.position, new THREE.Vector3(1, 0, 0), negMat, 1.45, 0.56);
    } else if (presetId === "pp-sigma") {
      addLobe(leftNuc.position, new THREE.Vector3(1, 0, 0), posMat, 1.65, 0.62);
      addLobe(leftNuc.position, new THREE.Vector3(-1, 0, 0), negMat, 1.35, 0.54);
      addLobe(rightNuc.position, new THREE.Vector3(-1, 0, 0), posMat, 1.65, 0.62);
      addLobe(rightNuc.position, new THREE.Vector3(1, 0, 0), negMat, 1.35, 0.54);
    } else if (presetId === "pp-pi") {
      addPiCloud("y", posMat, negMat);
    } else if (presetId === "double-bond") {
      // σ head-on overlap along x
      addLobe(leftNuc.position, new THREE.Vector3(1, 0, 0), posMat, 1.45, 0.5);
      addLobe(rightNuc.position, new THREE.Vector3(-1, 0, 0), posMat, 1.45, 0.5);
      // 1 lateral π cloud along y
      addPiCloud("y", piCloudPosMat, piCloudNegMat);
    } else if (presetId === "triple-bond") {
      // σ head-on overlap along x
      addLobe(leftNuc.position, new THREE.Vector3(1, 0, 0), posMat, 1.45, 0.45);
      addLobe(rightNuc.position, new THREE.Vector3(-1, 0, 0), posMat, 1.45, 0.45);
      // 2 orthogonal π clouds (y and z)
      addPiCloud("y", piCloudPosMat, piCloudNegMat);
      addPiCloud("z", posMat, negMat);
    }

    root.rotation.set(0.28, 0.45, 0);

    // Drag to rotate + wheel zoom
    let dragging = false;
    let px = 0;
    let py = 0;
    let zoom = 7.6;
    const onDown = (e: PointerEvent) => {
      dragging = true;
      px = e.clientX;
      py = e.clientY;
      (e.target as HTMLElement)?.setPointerCapture?.(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      root.rotation.y += (e.clientX - px) * 0.011;
      root.rotation.x += (e.clientY - py) * 0.011;
      px = e.clientX;
      py = e.clientY;
    };
    const onUp = () => {
      dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoom = Math.max(4.5, Math.min(11.5, zoom + e.deltaY * 0.005));
    };

    const dom = renderer.domElement;
    dom.style.touchAction = "none";
    dom.style.cursor = "grab";
    dom.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    dom.addEventListener("wheel", onWheel, { passive: false });

    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      camera.position.z += (zoom - camera.position.z) * 0.12;
      if (!dragging) root.rotation.y += 0.004;
      renderer!.render(scene, camera);
    };
    raf = requestAnimationFrame(tick);

    const ro = new ResizeObserver(() => {
      if (!renderer || !container) return;
      const nw = container.clientWidth;
      const nh = container.clientHeight;
      if (nw < 10 || nh < 10) return;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    });
    ro.observe(container);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      dom.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      dom.removeEventListener("wheel", onWheel);
      disposables.forEach((d) => {
        try {
          d.dispose();
        } catch {}
      });
      renderer?.dispose();
    };
  }, [presetId, separation, showAxis, showNodalPlane, isDark]);

  const handleReset = () => {
    setPresetId("double-bond");
    setSeparation(2.35);
    setShowAxis(true);
    setShowNodalPlane(true);
  };

  return (
    <SimulatorWorkspace {...props} onReset={handleReset} fullWidthCanvas>
      <div
        className={`rounded-3xl border p-4 sm:p-6 space-y-5 ${
          isDark ? "bg-[#0d1017] border-white/10 text-slate-100" : "bg-white border-slate-200/80 text-slate-900"
        }`}
      >
        {/* Preset Tabs */}
        <div className="flex flex-wrap items-center gap-2">
          {PRESETS.map((p) => {
            const active = p.id === presetId;
            return (
              <button
                key={p.id}
                onClick={() => setPresetId(p.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer flex items-center gap-2 ${
                  active
                    ? isDark
                      ? "bg-white text-slate-950 border-white shadow-sm"
                      : "bg-slate-900 text-white border-slate-900 shadow-sm"
                    : isDark
                    ? "bg-white/5 border-white/10 text-slate-300 hover:bg-white/10"
                    : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                }`}
              >
                <span>{p.label}</span>
                <span className={`text-[10px] font-mono ${active ? "opacity-75" : "opacity-55"}`}>{p.formula}</span>
              </button>
            );
          })}
        </div>

        {/* Main 3D Canvas + Controls */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div className="lg:col-span-8 flex flex-col gap-3">
            <div
              className={`relative h-[360px] sm:h-[400px] rounded-2xl border overflow-hidden ${
                isDark ? "bg-[#080b12] border-white/10" : "bg-slate-50/90 border-slate-200/80"
              }`}
            >
              <div ref={mountRef} className="w-full h-full" />
              <div className="absolute top-3 left-3 flex flex-wrap gap-1.5 pointer-events-none">
                <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-500/15 text-blue-600 dark:text-blue-300 border border-blue-500/25">
                  + Phase (Blue)
                </span>
                <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-500/15 text-rose-600 dark:text-rose-300 border border-rose-500/25">
                  − Phase (Red)
                </span>
                {preset.piCount > 0 && (
                  <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-purple-500/15 text-purple-600 dark:text-purple-300 border border-purple-500/25">
                    π Cloud (Purple / Amber)
                  </span>
                )}
              </div>
              <div className={`absolute bottom-2.5 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full text-[10px] font-medium pointer-events-none ${isDark ? "bg-black/55 text-slate-300" : "bg-white/90 text-slate-600 border border-slate-200"}`}>
                Drag to rotate 3D orbitals · Scroll to zoom
              </div>
            </div>

            {/* Interactive Controls */}
            <div className={`rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-4 ${isDark ? "bg-white/5 border-white/10" : "bg-slate-50 border-slate-200/80"}`}>
              <div className="flex-1 min-w-[200px] space-y-1.5">
                <div className="flex justify-between text-xs font-semibold">
                  <span>Internuclear Distance (Overlap Extent)</span>
                  <span className="font-mono">{separation.toFixed(2)} Å (scaled)</span>
                </div>
                <input
                  type="range"
                  min={1.4}
                  max={3.5}
                  step={0.05}
                  value={separation}
                  onChange={(e) => setSeparation(parseFloat(e.target.value))}
                  className="w-full accent-blue-600 cursor-pointer"
                />
              </div>

              <div className="flex items-center gap-2 text-xs font-semibold">
                <label className="inline-flex items-center gap-1.5 cursor-pointer px-2.5 py-1.5 rounded-lg border border-border/60 bg-background/60">
                  <input type="checkbox" checked={showAxis} onChange={(e) => setShowAxis(e.target.checked)} />
                  Bond Axis
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer px-2.5 py-1.5 rounded-lg border border-border/60 bg-background/60">
                  <input type="checkbox" checked={showNodalPlane} onChange={(e) => setShowNodalPlane(e.target.checked)} />
                  Nodal Plane
                </label>
              </div>
            </div>
          </div>

          {/* Right JEE Main & Advanced Bonding Info Panel */}
          <div className="lg:col-span-4 space-y-4">
            <div className={`rounded-2xl border p-4 sm:p-5 space-y-3 ${isDark ? "bg-[#141822] border-white/10" : "bg-slate-50/80 border-slate-200/80"}`}>
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-primary">{preset.formula}</div>
                <h3 className="text-lg font-extrabold tracking-tight">{preset.bondDesc}</h3>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className={`rounded-xl p-2.5 border ${isDark ? "bg-white/5 border-white/10" : "bg-white border-slate-200/70"}`}>
                  <div className="text-[10px] text-muted-foreground uppercase font-bold">Bond Order</div>
                  <div className="text-lg font-extrabold">{preset.bondOrder}</div>
                </div>
                <div className={`rounded-xl p-2.5 border ${isDark ? "bg-white/5 border-white/10" : "bg-white border-slate-200/70"}`}>
                  <div className="text-[10px] text-muted-foreground uppercase font-bold">σ Bonds</div>
                  <div className="text-lg font-extrabold text-blue-600 dark:text-blue-400">{preset.sigmaCount}</div>
                </div>
                <div className={`rounded-xl p-2.5 border ${isDark ? "bg-white/5 border-white/10" : "bg-white border-slate-200/70"}`}>
                  <div className="text-[10px] text-muted-foreground uppercase font-bold">π Bonds</div>
                  <div className="text-lg font-extrabold text-purple-600 dark:text-purple-400">{preset.piCount}</div>
                </div>
              </div>

              <div className="space-y-2 text-xs pt-1">
                <div className="flex justify-between gap-2 border-b pb-1.5 border-border/50">
                  <span className="text-muted-foreground">Hybridization</span>
                  <span className="font-mono font-bold">{preset.hybridization}</span>
                </div>
                <div className="flex justify-between gap-2 border-b pb-1.5 border-border/50">
                  <span className="text-muted-foreground">Rotation</span>
                  <span className="font-semibold text-right">{preset.rotation}</span>
                </div>
                <div className="flex justify-between gap-2 border-b pb-1.5 border-border/50">
                  <span className="text-muted-foreground">Overlap</span>
                  <span className="font-semibold text-right">{preset.overlapType}</span>
                </div>
                <div className="flex justify-between gap-2 border-b pb-1.5 border-border/50">
                  <span className="text-muted-foreground">Nodal Plane</span>
                  <span className="font-semibold text-right">{preset.nodalPlane}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Strength</span>
                  <span className="font-semibold text-right">{preset.strengthRank}</span>
                </div>
              </div>
            </div>

            <div className={`rounded-2xl border p-4 space-y-2 ${isDark ? "bg-[#141822] border-white/10" : "bg-slate-50/80 border-slate-200/80"}`}>
              <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Class 11–12 · JEE Key Points
              </div>
              <ul className="space-y-1.5 text-xs leading-relaxed list-disc list-inside text-foreground/85">
                {preset.notes.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </SimulatorWorkspace>
  );
}
