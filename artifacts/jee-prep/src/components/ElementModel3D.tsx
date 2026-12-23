import React, { useEffect, useRef } from "react";
import * as THREE from "three";
import type { LatticeKind, VseprProfile } from "@/data/elementStructures";

export type ElementModelMode = "orbital3d" | "crystal" | "vsepr";

interface ElementModel3DProps {
  mode: ElementModelMode;
  shells: number[];
  latticeKind: LatticeKind;
  vsepr: VseprProfile;
  accentColor?: string;
  isDark?: boolean;
  className?: string;
}

function addBond(
  group: THREE.Group,
  a: THREE.Vector3,
  b: THREE.Vector3,
  radius: number,
  mat: THREE.Material,
  track: <T extends { dispose: () => void }>(x: T) => T
) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  if (len < 0.001) return;
  const geo = track(new THREE.CylinderGeometry(radius, radius, len, 12));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  group.add(mesh);
}

function addUnitCellEdges(
  group: THREE.Group,
  corners: THREE.Vector3[],
  edges: Array<[number, number]>,
  color: number,
  opacity: number,
  track: <T extends { dispose: () => void }>(x: T) => T
) {
  const positions: number[] = [];
  for (const [i, j] of edges) {
    positions.push(corners[i].x, corners[i].y, corners[i].z);
    positions.push(corners[j].x, corners[j].y, corners[j].z);
  }
  const geo = track(new THREE.BufferGeometry());
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  const mat = track(new THREE.LineBasicMaterial({ color, transparent: true, opacity }));
  group.add(new THREE.LineSegments(geo, mat));
}

function makeBoxLattice(
  sx: number,
  sy: number,
  sz: number,
  skewX = 0,
  skewZ = 0
): { corners: THREE.Vector3[]; edges: Array<[number, number]> } {
  const hx = sx / 2;
  const hy = sy / 2;
  const hz = sz / 2;
  const corners = [
    new THREE.Vector3(-hx, -hy, -hz),
    new THREE.Vector3(hx, -hy, -hz),
    new THREE.Vector3(hx, hy, -hz),
    new THREE.Vector3(-hx, hy, -hz),
    new THREE.Vector3(-hx + skewX, -hy, hz + skewZ),
    new THREE.Vector3(hx + skewX, -hy, hz + skewZ),
    new THREE.Vector3(hx + skewX, hy, hz + skewZ),
    new THREE.Vector3(-hx + skewX, hy, hz + skewZ),
  ];
  const edges: Array<[number, number]> = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  return { corners, edges };
}

export function ElementModel3D({
  mode,
  shells,
  latticeKind,
  vsepr,
  accentColor = "#3b82f6",
  isDark = true,
  className = "w-full h-full",
}: ElementModel3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    } catch {
      return;
    }

    const w = container.clientWidth || 320;
    const h = container.clientHeight || 224;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    renderer.setClearColor(0x000000, 0);
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, w / h, 0.1, 100);
    const defaultZ = mode === "orbital3d" ? 6.2 : 5.4;
    camera.position.set(0, 0, defaultZ);

    scene.add(new THREE.AmbientLight(0xffffff, isDark ? 0.9 : 1.15));
    const key = new THREE.DirectionalLight(0xffffff, isDark ? 1.35 : 1.05);
    key.position.set(5, 6, 7);
    scene.add(key);
    const rim = new THREE.DirectionalLight(accentColor, isDark ? 0.85 : 0.45);
    rim.position.set(-5, -3, -4);
    scene.add(rim);

    const disposables: Array<{ dispose: () => void }> = [];
    const track = <T extends { dispose: () => void }>(x: T): T => {
      disposables.push(x);
      return x;
    };

    const root = new THREE.Group();
    scene.add(root);

    const color = new THREE.Color(accentColor);
    const edgeColor = isDark ? 0xcbd5e1 : 0x475569;
    const electrons: Array<{ mesh: THREE.Mesh; r: number; angle: number; speed: number }> = [];

    if (mode === "orbital3d") {
      // Interactive multi-plane 3D quantum-style orbital shells
      const nucGeo = track(new THREE.SphereGeometry(0.36, 28, 28));
      const nucMat = track(
        new THREE.MeshStandardMaterial({
          color: isDark ? 0xffffff : color,
          emissive: color,
          emissiveIntensity: isDark ? 0.65 : 0.3,
          roughness: 0.22,
        })
      );
      root.add(new THREE.Mesh(nucGeo, nucMat));

      const haloGeo = track(new THREE.SphereGeometry(0.54, 20, 20));
      const haloMat = track(
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: isDark ? 0.22 : 0.14, depthWrite: false })
      );
      root.add(new THREE.Mesh(haloGeo, haloMat));

      const count = shells.length;
      const maxR = 2.2;
      const minR = 0.82;
      const eGeo = track(new THREE.SphereGeometry(0.095, 16, 16));
      const eMat = track(
        new THREE.MeshStandardMaterial({
          color: isDark ? 0xffffff : color.clone().multiplyScalar(0.78),
          emissive: isDark ? color : color.clone().multiplyScalar(0.4),
          emissiveIntensity: isDark ? 0.8 : 0.25,
        })
      );
      const ringMat = track(
        new THREE.MeshBasicMaterial({ color: isDark ? 0xcbd5e1 : color.getHex(), transparent: true, opacity: 0.38 })
      );

      shells.forEach((nElec, idx) => {
        const r = count === 1 ? 1.45 : minR + (idx / (count - 1)) * (maxR - minR);
        const orbitGroup = new THREE.Group();
        orbitGroup.rotation.x = 0.55 + ((idx * 0.68) % Math.PI);
        orbitGroup.rotation.y = (idx * 0.95) % Math.PI;
        orbitGroup.rotation.z = (idx * 0.4) % Math.PI;

        orbitGroup.add(new THREE.Mesh(track(new THREE.TorusGeometry(r, 0.017, 10, 84)), ringMat));
        const maxVis = Math.min(nElec, 32);
        for (let i = 0; i < maxVis; i++) {
          const m = new THREE.Mesh(eGeo, eMat);
          const angle = (i / maxVis) * Math.PI * 2;
          m.position.set(Math.cos(angle) * r, Math.sin(angle) * r, 0);
          orbitGroup.add(m);
          electrons.push({
            mesh: m,
            r,
            angle,
            speed: (0.85 / (1 + idx * 0.22)) * (idx % 2 === 0 ? 1 : -1),
          });
        }
        root.add(orbitGroup);
      });
    } else if (mode === "crystal") {
      // Actual Element-Specific 3D Unit Cell Crystal Lattice!
      const atomGeo = track(new THREE.SphereGeometry(0.22, 24, 24));
      const smallAtomGeo = track(new THREE.SphereGeometry(0.18, 22, 22));
      const mainMat = track(
        new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: isDark ? 0.28 : 0.1,
          roughness: 0.25,
          metalness: 0.35,
        })
      );
      const secondaryMat = track(
        new THREE.MeshStandardMaterial({
          color: isDark ? 0xfbbf24 : 0xd97706,
          emissive: 0xf59e0b,
          emissiveIntensity: isDark ? 0.35 : 0.12,
          roughness: 0.28,
          metalness: 0.3,
        })
      );
      const bondMat = track(
        new THREE.MeshStandardMaterial({ color: edgeColor, transparent: true, opacity: 0.55, roughness: 0.4 })
      );

      const addAtom = (p: THREE.Vector3, mat = mainMat, geo = atomGeo) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.copy(p);
        root.add(m);
      };

      if (latticeKind === "hcp" || latticeKind === "hexagonal") {
        const r = 1.18;
        const hHalf = latticeKind === "hcp" ? 0.95 : 0.85;
        const topRing: THREE.Vector3[] = [];
        const botRing: THREE.Vector3[] = [];
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const t = new THREE.Vector3(Math.cos(a) * r, hHalf, Math.sin(a) * r);
          const b = new THREE.Vector3(Math.cos(a) * r, -hHalf, Math.sin(a) * r);
          topRing.push(t);
          botRing.push(b);
          addAtom(t);
          addAtom(b);
        }
        addAtom(new THREE.Vector3(0, hHalf, 0), secondaryMat, smallAtomGeo);
        addAtom(new THREE.Vector3(0, -hHalf, 0), secondaryMat, smallAtomGeo);

        const hexCorners = [...topRing, ...botRing];
        const hexEdges: Array<[number, number]> = [];
        for (let i = 0; i < 6; i++) {
          hexEdges.push([i, (i + 1) % 6]);
          hexEdges.push([i + 6, ((i + 1) % 6) + 6]);
          hexEdges.push([i, i + 6]);
        }
        addUnitCellEdges(root, hexCorners, hexEdges, edgeColor, 0.58, track);

        if (latticeKind === "hcp") {
          // 3 interior B-layer atoms
          for (let i = 0; i < 3; i++) {
            const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
            const p = new THREE.Vector3(Math.cos(a) * (r * 0.56), 0, Math.sin(a) * (r * 0.56));
            addAtom(p, secondaryMat, atomGeo);
            addBond(root, p, new THREE.Vector3(0, hHalf, 0), 0.025, bondMat, track);
            addBond(root, p, new THREE.Vector3(0, -hHalf, 0), 0.025, bondMat, track);
          }
        }
      } else {
        let sx = 1.9, sy = 1.9, sz = 1.9, skewX = 0, skewZ = 0;
        if (latticeKind === "orthorhombic") { sx = 2.25; sy = 1.45; sz = 1.75; }
        else if (latticeKind === "tetragonal") { sx = 1.65; sy = 2.35; sz = 1.65; }
        else if (latticeKind === "rhombohedral") { sx = 1.8; sy = 1.8; sz = 1.8; skewX = 0.45; skewZ = -0.15; }
        else if (latticeKind === "monoclinic") { sx = 2.05; sy = 1.65; sz = 1.7; skewX = 0.52; }

        const { corners, edges } = makeBoxLattice(sx, sy, sz, skewX, skewZ);
        addUnitCellEdges(root, corners, edges, edgeColor, 0.62, track);
        corners.forEach((c) => addAtom(c));

        const center = new THREE.Vector3(skewX / 2, 0, skewZ / 2);

        if (latticeKind === "bcc" || latticeKind === "tetragonal") {
          addAtom(center, secondaryMat, atomGeo);
          corners.forEach((c) => addBond(root, center, c, 0.026, bondMat, track));
        } else if (latticeKind === "fcc" || latticeKind === "diamond") {
          const faces = [
            corners[0].clone().add(corners[2]).multiplyScalar(0.5),
            corners[4].clone().add(corners[6]).multiplyScalar(0.5),
            corners[0].clone().add(corners[5]).multiplyScalar(0.5),
            corners[2].clone().add(corners[7]).multiplyScalar(0.5),
            corners[0].clone().add(corners[7]).multiplyScalar(0.5),
            corners[1].clone().add(corners[6]).multiplyScalar(0.5),
          ];
          faces.forEach((f) => addAtom(f, secondaryMat, smallAtomGeo));

          if (latticeKind === "diamond") {
            // 4 tetrahedral interior atoms bonded to corner/face neighbors
            const tetOffsets = [
              new THREE.Vector3(-0.45, -0.45, -0.45),
              new THREE.Vector3(0.45, 0.45, -0.45),
              new THREE.Vector3(0.45, -0.45, 0.45),
              new THREE.Vector3(-0.45, 0.45, 0.45),
            ];
            tetOffsets.forEach((t) => {
              addAtom(t, secondaryMat, smallAtomGeo);
              corners.forEach((c) => {
                if (c.distanceTo(t) < 1.05) addBond(root, t, c, 0.032, bondMat, track);
              });
              faces.forEach((f) => {
                if (f.distanceTo(t) < 1.05) addBond(root, t, f, 0.032, bondMat, track);
              });
            });
          }
        } else if (latticeKind === "orthorhombic" || latticeKind === "monoclinic") {
          // Base-centered atoms for visual clarity
          const topF = corners[2].clone().add(corners[7]).multiplyScalar(0.5);
          const botF = corners[0].clone().add(corners[5]).multiplyScalar(0.5);
          addAtom(topF, secondaryMat, smallAtomGeo);
          addAtom(botF, secondaryMat, smallAtomGeo);
        }
      }

      root.rotation.set(0.42, 0.65, 0);
    } else {
      // VBT / VSEPR Bonding Geometry Model
      const centerGeo = track(new THREE.SphereGeometry(0.42, 28, 28));
      const centerMat = track(
        new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: isDark ? 0.35 : 0.12,
          roughness: 0.25,
          metalness: 0.2,
        })
      );
      root.add(new THREE.Mesh(centerGeo, centerMat));

      const ligGeo = track(new THREE.SphereGeometry(0.24, 22, 22));
      const ligMat = track(
        new THREE.MeshStandardMaterial({
          color: isDark ? 0xe2e8f0 : 0x334155,
          roughness: 0.3,
          metalness: 0.18,
        })
      );
      const bondMat = track(
        new THREE.MeshStandardMaterial({ color: isDark ? 0x94a3b8 : 0x64748b, roughness: 0.35 })
      );
      const lpMat = track(
        new THREE.MeshStandardMaterial({
          color: 0xf59e0b,
          emissive: 0xf59e0b,
          emissiveIntensity: 0.4,
          transparent: true,
          opacity: 0.48,
        })
      );

      const d = 1.68;
      let bondVecs: THREE.Vector3[] = [];
      let lpVecs: THREE.Vector3[] = [];

      switch (vsepr.shapeKind) {
        case "linear":
          bondVecs =
            vsepr.bp === 1
              ? [new THREE.Vector3(d, 0, 0)]
              : [new THREE.Vector3(-d, 0, 0), new THREE.Vector3(d, 0, 0)];
          break;
        case "trigonal-planar":
          bondVecs = [0, 1, 2].map((i) => {
            const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
            return new THREE.Vector3(Math.cos(a) * d, Math.sin(a) * d, 0);
          });
          break;
        case "tetrahedral":
          bondVecs = [
            new THREE.Vector3(1, 1, 1),
            new THREE.Vector3(-1, -1, 1),
            new THREE.Vector3(-1, 1, -1),
            new THREE.Vector3(1, -1, -1),
          ].map((v) => v.normalize().multiplyScalar(d));
          break;
        case "trigonal-pyramidal":
          bondVecs = [
            new THREE.Vector3(0.95, -0.45, 0.55),
            new THREE.Vector3(-0.95, -0.45, 0.55),
            new THREE.Vector3(0, -0.45, -1.08),
          ].map((v) => v.normalize().multiplyScalar(d));
          lpVecs = [new THREE.Vector3(0, 1.15, 0)];
          break;
        case "bent":
          bondVecs = [
            new THREE.Vector3(-0.8, -0.6, 0),
            new THREE.Vector3(0.8, -0.6, 0),
          ].map((v) => v.normalize().multiplyScalar(d));
          lpVecs = [new THREE.Vector3(0, 0.85, 0.65), new THREE.Vector3(0, 0.85, -0.65)];
          break;
        case "tbp":
          bondVecs = [
            new THREE.Vector3(0, d, 0),
            new THREE.Vector3(0, -d, 0),
            new THREE.Vector3(d, 0, 0),
            new THREE.Vector3(-d * 0.5, 0, d * 0.866),
            new THREE.Vector3(-d * 0.5, 0, -d * 0.866),
          ];
          break;
        case "t-shape":
          bondVecs = [
            new THREE.Vector3(0, d, 0),
            new THREE.Vector3(0, -d, 0),
            new THREE.Vector3(d, 0, 0),
          ];
          lpVecs = [new THREE.Vector3(-0.6, 0, 0.9), new THREE.Vector3(-0.6, 0, -0.9)];
          break;
        case "octahedral":
          bondVecs = [
            new THREE.Vector3(d, 0, 0),
            new THREE.Vector3(-d, 0, 0),
            new THREE.Vector3(0, d, 0),
            new THREE.Vector3(0, -d, 0),
            new THREE.Vector3(0, 0, d),
            new THREE.Vector3(0, 0, -d),
          ];
          break;
        case "square-planar":
          bondVecs = [
            new THREE.Vector3(d, 0, 0),
            new THREE.Vector3(-d, 0, 0),
            new THREE.Vector3(0, 0, d),
            new THREE.Vector3(0, 0, -d),
          ];
          lpVecs = [new THREE.Vector3(0, 1.15, 0), new THREE.Vector3(0, -1.15, 0)];
          break;
        case "monatomic":
          root.add(
            new THREE.Mesh(
              track(new THREE.SphereGeometry(1.15, 28, 28)),
              track(new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.16, wireframe: true }))
            )
          );
          break;
      }

      bondVecs.forEach((p) => {
        addBond(root, new THREE.Vector3(0, 0, 0), p, 0.055, bondMat, track);
        const lig = new THREE.Mesh(ligGeo, ligMat);
        lig.position.copy(p);
        root.add(lig);
      });

      // Lone-pair lobes (teardrop-like elongated ellipsoids)
      const lpGeo = track(new THREE.SphereGeometry(0.28, 18, 18));
      lpGeo.scale(0.85, 1.45, 0.85);
      lpVecs.forEach((p) => {
        const lobe = new THREE.Mesh(lpGeo, lpMat);
        lobe.position.copy(p);
        lobe.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p.clone().normalize());
        root.add(lobe);
      });

      root.rotation.set(0.32, 0.55, 0);
    }

    // Pointer drag + wheel zoom
    let isDragging = false;
    let prevX = 0;
    let prevY = 0;
    let targetZoom = defaultZ;

    const onDown = (e: PointerEvent) => {
      isDragging = true;
      prevX = e.clientX;
      prevY = e.clientY;
      (e.target as HTMLElement)?.setPointerCapture?.(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (!isDragging) return;
      root.rotation.y += (e.clientX - prevX) * 0.012;
      root.rotation.x += (e.clientY - prevY) * 0.012;
      prevX = e.clientX;
      prevY = e.clientY;
    };
    const onUp = () => {
      isDragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      targetZoom = Math.max(3.2, Math.min(9.5, targetZoom + e.deltaY * 0.004));
    };

    const dom = renderer.domElement;
    dom.style.touchAction = "none";
    dom.style.cursor = "grab";
    dom.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    dom.addEventListener("wheel", onWheel, { passive: false });

    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      camera.position.z += (targetZoom - camera.position.z) * 0.12;

      if (mode === "orbital3d") {
        for (const e of electrons) {
          e.angle += e.speed * dt;
          e.mesh.position.set(Math.cos(e.angle) * e.r, Math.sin(e.angle) * e.r, 0);
        }
      }
      if (!isDragging) {
        root.rotation.y += dt * (mode === "orbital3d" ? 0.25 : 0.32);
      }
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
  }, [mode, shells, latticeKind, vsepr, accentColor, isDark]);

  return <div ref={containerRef} className={className} />;
}
