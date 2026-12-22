import React, { useState } from "react";
import * as THREE from "three";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { MOLECULE_PRESETS, VSEPR_GEOMETRIES } from "@/data/lab/moleculesData";
import { computeVseprKey } from "@/lib/lab/chemistryEngine";
import { ThreeCanvas } from "../ThreeCanvas";
import { SimulatorWorkspace } from "../SimulatorWorkspace";
import type { SimulatorProps } from "./FunctionGrapher";

function buildMoleculeScene(
  scene: THREE.Scene,
  bondPairs: number,
  lonePairs: number,
  centralColor: string,
  outerColor: string,
  showLonePairs: boolean,
  showDipole: boolean,
  dipoleVec: [number, number, number] | null
) {
  const key = computeVseprKey(bondPairs, lonePairs);
  const spec = VSEPR_GEOMETRIES[key];
  if (!spec) return;

  const cHex = parseInt(centralColor.replace("#", ""), 16);
  const oHex = parseInt(outerColor.replace("#", ""), 16);

  scene.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(0.55, 28, 28),
      new THREE.MeshStandardMaterial({ color: cHex, roughness: 0.25, metalness: 0.15 })
    )
  );

  const bondMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.35 });
  const outerMat = new THREE.MeshStandardMaterial({ color: oHex, roughness: 0.28, metalness: 0.1 });

  spec.bondDirs.forEach((d) => {
    const dir = new THREE.Vector3(d[0], d[1], d[2]).normalize();
    const pos = dir.clone().multiplyScalar(1.9);

    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.9, 16), bondMat);
    cyl.position.copy(dir.clone().multiplyScalar(0.95));
    cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    scene.add(cyl);

    const atom = new THREE.Mesh(new THREE.SphereGeometry(0.36, 24, 24), outerMat);
    atom.position.copy(pos);
    scene.add(atom);
  });

  if (showLonePairs) {
    const lpMat = new THREE.MeshStandardMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity: 0.48,
      roughness: 0.2,
    });
    spec.loneDirs.forEach((d) => {
      const dir = new THREE.Vector3(d[0], d[1], d[2]).normalize();
      const lobe = new THREE.Mesh(new THREE.SphereGeometry(0.45, 20, 16), lpMat);
      lobe.scale.set(0.75, 1.25, 0.75);
      lobe.position.copy(dir.clone().multiplyScalar(1.15));
      lobe.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      scene.add(lobe);
    });
  }

  if (showDipole && dipoleVec) {
    const dv = new THREE.Vector3(dipoleVec[0], dipoleVec[1], dipoleVec[2]).normalize();
    scene.add(new THREE.ArrowHelper(dv, new THREE.Vector3(0, -0.3, 0), 2.8, 0xef4444, 0.45, 0.28));
  }
}

export default function VseprExplorer(props: SimulatorProps) {
  const [bp, setBp] = useState(2);
  const [lp, setLp] = useState(2);
  const [presetName, setPresetName] = useState("H₂O");
  const [centralColor, setCentralColor] = useState("#ef4444");
  const [outerColor, setOuterColor] = useState("#e2e8f0");
  const [showLonePairs, setShowLonePairs] = useState(true);
  const [showDipole, setShowDipole] = useState(true);
  const [compare, setCompare] = useState(false);
  const [comparePreset, setComparePreset] = useState("CH₄");

  const activePreset = MOLECULE_PRESETS.find((m) => m.formula === presetName);
  const compPreset = MOLECULE_PRESETS.find((m) => m.formula === comparePreset) ?? MOLECULE_PRESETS[2];
  const spec = VSEPR_GEOMETRIES[computeVseprKey(bp, lp)];

  const pickPreset = (formula: string) => {
    const p = MOLECULE_PRESETS.find((m) => m.formula === formula);
    if (!p) return;
    setPresetName(p.formula);
    setBp(p.bondPairs);
    setLp(p.lonePairs);
    setCentralColor(p.centralColor);
    setOuterColor(p.outerColor);
  };

  const reset = () => {
    pickPreset("H₂O");
    setShowLonePairs(true);
    setShowDipole(true);
    setCompare(false);
  };

  return (
    <SimulatorWorkspace
      {...props}
      onReset={reset}
      controlsPanel={
        <div className="space-y-4 text-xs">
          <div className="space-y-1.5">
            <div className="font-bold text-foreground">Common JEE Molecule Presets</div>
            <div className="grid grid-cols-3 gap-1.5">
              {MOLECULE_PRESETS.map((m) => (
                <button
                  key={m.formula}
                  onClick={() => pickPreset(m.formula)}
                  className={`py-1.5 rounded-lg font-bold border cursor-pointer text-xs ${
                    presetName === m.formula ? "bg-primary text-primary-foreground border-primary" : "bg-muted/40 border-border/60"
                  }`}
                >
                  {m.formula}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5 pt-2 border-t border-border/60">
            <div className="font-bold text-foreground">Custom Steric Builder</div>
            <div className="space-y-1">
              <div className="flex justify-between font-mono text-xs"><span>Bond Pairs (BP)</span><span>{bp}</span></div>
              <Slider value={[bp]} min={2} max={6} step={1} onValueChange={([v]) => { setBp(v); setPresetName("Custom"); }} />
            </div>
            <div className="space-y-1">
              <div className="flex justify-between font-mono text-xs"><span>Lone Pairs (LP)</span><span>{lp}</span></div>
              <Slider value={[lp]} min={0} max={3} step={1} onValueChange={([v]) => { setLp(v); setPresetName("Custom"); }} />
            </div>
            <div className="flex items-center gap-4 pt-1">
              <label className="flex items-center gap-1.5 text-xs">
                <input type="color" value={centralColor} onChange={(e) => setCentralColor(e.target.value)} className="w-5 h-5 rounded cursor-pointer" />
                Central
              </label>
              <label className="flex items-center gap-1.5 text-xs">
                <input type="color" value={outerColor} onChange={(e) => setOuterColor(e.target.value)} className="w-5 h-5 rounded cursor-pointer" />
                Outer
              </label>
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-border/60">
            <div className="flex items-center justify-between"><Label className="text-xs">Show Lone Pairs (Purple)</Label><Switch checked={showLonePairs} onCheckedChange={setShowLonePairs} /></div>
            <div className="flex items-center justify-between"><Label className="text-xs">Show Dipole Arrow (Red)</Label><Switch checked={showDipole} onCheckedChange={setShowDipole} /></div>
            <div className="flex items-center justify-between"><Label className="text-xs text-primary font-semibold">Compare 2nd Geometry</Label><Switch checked={compare} onCheckedChange={setCompare} /></div>
            {compare && (
              <select value={comparePreset} onChange={(e) => setComparePreset(e.target.value)} className="w-full h-8 rounded-lg border border-border bg-background px-2 text-xs">
                {MOLECULE_PRESETS.map((m) => (
                  <option key={m.formula} value={m.formula}>{m.formula} ({m.name})</option>
                ))}
              </select>
            )}
          </div>

          <div className="p-3 lab-neu-inset space-y-1.5 text-xs">
            {spec ? (
              <>
                <div className="font-bold text-primary">SN = {spec.electronDomains} · {spec.hybridization}</div>
                <div>Electron Geometry: <strong>{spec.domainGeometry}</strong></div>
                <div>Molecular Shape: <strong>{spec.molecularGeometry}</strong></div>
                <div>Bond Angle: <strong>{activePreset ? activePreset.actualAngle : spec.idealAngle}</strong></div>
                <p className="text-xs text-muted-foreground pt-1">{spec.explanation}</p>
                {activePreset && (
                  <p className="text-xs font-semibold text-foreground pt-1 border-t border-border/40">
                    Dipole: {activePreset.dipoleNote}
                  </p>
                )}
              </>
            ) : (
              <p className="text-amber-500">Steric number BP + LP = {bp + lp} is outside standard VSEPR range (2–6). Adjust sliders.</p>
            )}
          </div>
        </div>
      }
    >
      <div className={`grid gap-3 ${compare ? "grid-cols-1 md:grid-cols-2" : "grid-cols-1"}`}>
        <div className="space-y-1">
          <div className="text-xs font-bold text-muted-foreground px-1">
            {presetName} — {spec ? spec.molecularGeometry : "Unsupported SN"}
          </div>
          <ThreeCanvas
            cameraPosition={[3.6, 2.6, 4.8]}
            className="h-[440px] w-full"
            deps={[bp, lp, centralColor, outerColor, showLonePairs, showDipole, activePreset?.formula]}
            buildScene={({ scene }) => {
              buildMoleculeScene(
                scene, bp, lp, centralColor, outerColor, showLonePairs, showDipole,
                activePreset ? activePreset.dipoleVector : lp > 0 ? [0, 1, 0] : null
              );
            }}
          />
        </div>
        {compare && (
          <div className="space-y-1">
            <div className="text-xs font-bold text-muted-foreground px-1">
              {compPreset.formula} — {VSEPR_GEOMETRIES[computeVseprKey(compPreset.bondPairs, compPreset.lonePairs)]?.molecularGeometry}
            </div>
            <ThreeCanvas
              cameraPosition={[3.6, 2.6, 4.8]}
              className="h-[440px] w-full"
              deps={[comparePreset, showLonePairs, showDipole]}
              buildScene={({ scene }) => {
                buildMoleculeScene(
                  scene, compPreset.bondPairs, compPreset.lonePairs,
                  compPreset.centralColor, compPreset.outerColor, showLonePairs, showDipole, compPreset.dipoleVector
                );
              }}
            />
          </div>
        )}
      </div>
    </SimulatorWorkspace>
  );
}
