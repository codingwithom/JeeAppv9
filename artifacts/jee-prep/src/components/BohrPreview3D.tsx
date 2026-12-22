import React, { useEffect, useRef } from "react";
import * as THREE from "three";

interface BohrPreview3DProps {
  /** Shell electron counts, e.g. [2, 8, 12, 2] for Ti */
  shells: number[];
  /** Visual variant: "cube" matches the inline video preview; "bohr" renders the full orbital ring model */
  mode?: "cube" | "bohr";
  /** Accent hex color matching category or trend */
  accentColor?: string;
  size?: number;
  className?: string;
  /** Optional interactive mouse drag rotation for the full detail sheet */
  interactive?: boolean;
}

/**
 * Lightweight Three.js animated preview for the Periodic Table.
 * - mode="cube": crisp rotating isometric wireframe cube (matches inline preview in reference video)
 * - mode="bohr": animated concentric Bohr shells with orbiting electrons & central nucleus
 * Always disposes geometries, materials, and WebGL renderer cleanly on unmount.
 */
export function BohrPreview3D({
  shells,
  mode = "bohr",
  accentColor = "#38bdf8",
  size = 180,
  className = "",
  interactive = false,
}: BohrPreview3DProps) {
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

    const w = container.clientWidth || size;
    const h = container.clientHeight || size;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    renderer.setClearColor(0x000000, 0);
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, w / h, 0.1, 100);
    camera.position.set(0, 0, mode === "cube" ? 4.2 : 6.2);

    scene.add(new THREE.AmbientLight(0xffffff, 1.0));
    const key = new THREE.DirectionalLight(0xffffff, 1.2);
    key.position.set(4, 5, 5);
    scene.add(key);

    const disposables: Array<{ dispose: () => void }> = [];
    const track = <T extends { dispose: () => void }>(x: T): T => {
      disposables.push(x);
      return x;
    };

    const root = new THREE.Group();
    scene.add(root);

    const color = new THREE.Color(accentColor);
    const electrons: Array<{ mesh: THREE.Mesh; r: number; angle: number; speed: number }> = [];

    if (mode === "cube") {
      // Rotating crisp isometric wireframe cube + subtle inner glowing core (matches video inline drawer)
      const boxGeo = track(new THREE.BoxGeometry(1.75, 1.75, 1.75));
      const edgesGeo = track(new THREE.EdgesGeometry(boxGeo));
      const edgesMat = track(new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 }));
      const wire = new THREE.LineSegments(edgesGeo, edgesMat);
      root.add(wire);

      const innerFaceMat = track(
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.08, side: THREE.DoubleSide })
      );
      root.add(new THREE.Mesh(boxGeo, innerFaceMat));

      // Subtle inner diagonal lattice line
      const innerGeo = track(new THREE.OctahedronGeometry(0.62));
      const innerEdge = track(new THREE.EdgesGeometry(innerGeo));
      const innerMat = track(new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45 }));
      root.add(new THREE.LineSegments(innerEdge, innerMat));
      root.rotation.set(0.52, 0.72, 0);
    } else {
      // Clean high-contrast 2.5D/3D Bohr atom matching the video's full-view shell diagram
      const nucGeo = track(new THREE.SphereGeometry(0.32, 24, 24));
      const nucMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: color, emissiveIntensity: 0.35 }));
      root.add(new THREE.Mesh(nucGeo, nucMat));

      const count = shells.length;
      const maxR = 2.25;
      const minR = 0.68;
      const eGeo = track(new THREE.SphereGeometry(0.095, 14, 14));
      const eMat = track(new THREE.MeshBasicMaterial({ color: 0xffffff }));
      const ringMat = track(new THREE.MeshBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.65 }));

      shells.forEach((nElec, idx) => {
        const r = count === 1 ? 1.35 : minR + (idx / (count - 1)) * (maxR - minR);
        const ringGeo = track(new THREE.TorusGeometry(r, 0.018, 8, 72));
        root.add(new THREE.Mesh(ringGeo, ringMat));

        for (let i = 0; i < nElec; i++) {
          const m = new THREE.Mesh(eGeo, eMat);
          const angle = (i / nElec) * Math.PI * 2;
          m.position.set(Math.cos(angle) * r, Math.sin(angle) * r, 0);
          root.add(m);
          electrons.push({
            mesh: m,
            r,
            angle,
            speed: (0.75 / (1 + idx * 0.25)) * (idx % 2 === 0 ? 1 : -1),
          });
        }
      });
    }

    // Optional lightweight drag tilt for interactive mode
    let isDragging = false;
    let prevX = 0;
    let prevY = 0;
    const onDown = (e: PointerEvent) => {
      if (!interactive) return;
      isDragging = true;
      prevX = e.clientX;
      prevY = e.clientY;
    };
    const onMove = (e: PointerEvent) => {
      if (!isDragging) return;
      root.rotation.y += (e.clientX - prevX) * 0.01;
      root.rotation.x += (e.clientY - prevY) * 0.01;
      prevX = e.clientX;
      prevY = e.clientY;
    };
    const onUp = () => {
      isDragging = false;
    };

    const dom = renderer.domElement;
    if (interactive) {
      dom.addEventListener("pointerdown", onDown);
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    }

    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      if (mode === "cube") {
        root.rotation.y += dt * 0.72;
        root.rotation.x += dt * 0.28;
      } else {
        for (const e of electrons) {
          e.angle += e.speed * dt;
          e.mesh.position.set(Math.cos(e.angle) * e.r, Math.sin(e.angle) * e.r, 0);
        }
        if (!isDragging && interactive) {
          root.rotation.y = Math.sin(now * 0.0004) * 0.22;
        }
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
      if (interactive) {
        dom.removeEventListener("pointerdown", onDown);
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
      }
      disposables.forEach((d) => {
        try {
          d.dispose();
        } catch {}
      });
      renderer?.dispose();
    };
  }, [shells, mode, accentColor, size, interactive]);

  return <div ref={containerRef} className={className} style={{ width: className ? undefined : size, height: className ? undefined : size }} />;
}
