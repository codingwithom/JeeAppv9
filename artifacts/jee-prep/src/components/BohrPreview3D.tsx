import React, { useEffect, useRef } from "react";
import * as THREE from "three";

interface BohrPreview3DProps {
  /** Shell electron counts, e.g. [2, 8, 12, 2] for Ti */
  shells: number[];
  /** Visual variant: "orbital3d" (multi-plane 3D atom), "bohr" (concentric shells), or "cube" */
  mode?: "cube" | "bohr" | "orbital3d";
  /** Accent hex color matching category or trend */
  accentColor?: string;
  size?: number;
  className?: string;
  /** Optional interactive drag-to-rotate + scroll zoom */
  interactive?: boolean;
  /** Theme polarity for high-contrast rendering in both light and dark modes */
  isDark?: boolean;
}

/**
 * Interactive Three.js 3D Atomic Model for the Periodic Table.
 * - mode="orbital3d": tilted multi-plane 3D electron shells orbiting a glowing nucleus
 * - mode="bohr": concentric planar Bohr K,L,M,N shell model (tiltable)
 * - mode="cube": crisp rotating isometric wireframe cube
 * Supports pointer/touch drag rotation & zoom in interactive mode.
 */
export function BohrPreview3D({
  shells,
  mode = "orbital3d",
  accentColor = "#3b82f6",
  size = 200,
  className = "",
  interactive = false,
  isDark = true,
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
    const defaultZ = mode === "cube" ? 4.2 : 6.2;
    camera.position.set(0, 0, defaultZ);

    scene.add(new THREE.AmbientLight(0xffffff, isDark ? 0.9 : 1.15));
    const key = new THREE.DirectionalLight(0xffffff, isDark ? 1.35 : 1.0);
    key.position.set(4, 5, 6);
    scene.add(key);
    const rim = new THREE.DirectionalLight(accentColor, isDark ? 0.9 : 0.45);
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
    const electrons: Array<{
      mesh: THREE.Mesh;
      r: number;
      angle: number;
      speed: number;
    }> = [];

    if (mode === "cube") {
      const wireColor = isDark ? 0xffffff : color.getHex();
      const boxGeo = track(new THREE.BoxGeometry(1.75, 1.75, 1.75));
      const edgesGeo = track(new THREE.EdgesGeometry(boxGeo));
      const edgesMat = track(
        new THREE.LineBasicMaterial({ color: wireColor, transparent: true, opacity: isDark ? 0.9 : 0.75 })
      );
      root.add(new THREE.LineSegments(edgesGeo, edgesMat));

      const innerFaceMat = track(
        new THREE.MeshBasicMaterial({
          color: wireColor,
          transparent: true,
          opacity: isDark ? 0.08 : 0.06,
          side: THREE.DoubleSide,
        })
      );
      root.add(new THREE.Mesh(boxGeo, innerFaceMat));

      const innerGeo = track(new THREE.OctahedronGeometry(0.62));
      const innerEdge = track(new THREE.EdgesGeometry(innerGeo));
      const innerMat = track(
        new THREE.LineBasicMaterial({ color: wireColor, transparent: true, opacity: 0.45 })
      );
      root.add(new THREE.LineSegments(innerEdge, innerMat));
      root.rotation.set(0.52, 0.72, 0);
    } else {
      // Glowing nucleus core
      const nucGeo = track(new THREE.SphereGeometry(0.36, 28, 28));
      const nucMat = track(
        new THREE.MeshStandardMaterial({
          color: isDark ? 0xffffff : color,
          emissive: color,
          emissiveIntensity: isDark ? 0.65 : 0.3,
          roughness: 0.25,
          metalness: 0.15,
        })
      );
      root.add(new THREE.Mesh(nucGeo, nucMat));

      // Subtle translucent halo around nucleus
      const haloGeo = track(new THREE.SphereGeometry(0.52, 20, 20));
      const haloMat = track(
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: isDark ? 0.22 : 0.14,
          depthWrite: false,
        })
      );
      root.add(new THREE.Mesh(haloGeo, haloMat));

      const count = shells.length;
      const maxR = 2.25;
      const minR = 0.82;
      const eGeo = track(new THREE.SphereGeometry(0.095, 16, 16));
      const eMat = track(
        new THREE.MeshStandardMaterial({
          color: isDark ? 0xffffff : color.clone().multiplyScalar(0.75),
          emissive: isDark ? color : color.clone().multiplyScalar(0.45),
          emissiveIntensity: isDark ? 0.85 : 0.25,
          roughness: 0.2,
        })
      );
      const ringColor = isDark ? 0xcbd5e1 : color.getHex();
      const ringMat = track(
        new THREE.MeshBasicMaterial({
          color: ringColor,
          transparent: true,
          opacity: isDark ? 0.42 : 0.38,
        })
      );

      shells.forEach((nElec, idx) => {
        const r = count === 1 ? 1.45 : minR + (idx / (count - 1)) * (maxR - minR);
        const orbitGroup = new THREE.Group();

        if (mode === "orbital3d") {
          // Give each shell a distinct 3D tilt plane for authentic spatial atom look
          orbitGroup.rotation.x = 0.55 + (idx * 0.68) % Math.PI;
          orbitGroup.rotation.y = (idx * 0.95) % Math.PI;
          orbitGroup.rotation.z = (idx * 0.4) % Math.PI;
        }

        const ringGeo = track(new THREE.TorusGeometry(r, 0.017, 10, 84));
        orbitGroup.add(new THREE.Mesh(ringGeo, ringMat));

        const maxVisible = Math.min(nElec, 32);
        for (let i = 0; i < maxVisible; i++) {
          const m = new THREE.Mesh(eGeo, eMat);
          const angle = (i / maxVisible) * Math.PI * 2;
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
    }

    // Pointer/Touch drag rotation + wheel zoom
    let isDragging = false;
    let prevX = 0;
    let prevY = 0;
    let targetZoom = defaultZ;

    const onDown = (e: PointerEvent) => {
      if (!interactive) return;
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
      if (!interactive) return;
      e.preventDefault();
      targetZoom = Math.max(3.6, Math.min(9.5, targetZoom + e.deltaY * 0.004));
    };

    const dom = renderer.domElement;
    dom.style.touchAction = interactive ? "none" : "auto";
    dom.style.cursor = interactive ? "grab" : "default";

    if (interactive) {
      dom.addEventListener("pointerdown", onDown);
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      dom.addEventListener("wheel", onWheel, { passive: false });
    }

    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      camera.position.z += (targetZoom - camera.position.z) * 0.12;

      if (mode === "cube") {
        root.rotation.y += dt * 0.72;
        root.rotation.x += dt * 0.28;
      } else {
        for (const e of electrons) {
          e.angle += e.speed * dt;
          e.mesh.position.set(Math.cos(e.angle) * e.r, Math.sin(e.angle) * e.r, 0);
        }
        if (!isDragging) {
          if (mode === "orbital3d") {
            root.rotation.y += dt * 0.26;
          } else if (interactive) {
            root.rotation.y = Math.sin(now * 0.00045) * 0.22;
          }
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
        dom.removeEventListener("wheel", onWheel);
      }
      disposables.forEach((d) => {
        try {
          d.dispose();
        } catch {}
      });
      renderer?.dispose();
    };
  }, [shells, mode, accentColor, size, interactive, isDark]);

  return (
    <div
      ref={containerRef}
      className={className}
      style={{ width: className ? undefined : size, height: className ? undefined : size }}
    />
  );
}
