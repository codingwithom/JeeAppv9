import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { AlertTriangle } from "lucide-react";
import { useAppContext } from "@/context/AppContext";

export interface ThreeSceneContext {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  controls: OrbitControls;
  isDark: boolean;
  track: <T extends { dispose: () => void }>(item: T) => T;
}

interface ThreeCanvasProps {
  className?: string;
  cameraPosition?: [number, number, number];
  fov?: number;
  buildScene: (ctx: ThreeSceneContext) => (() => void) | void;
  deps?: React.DependencyList;
  onAnimate?: (dt: number, elapsed: number, ctx: ThreeSceneContext) => void;
  autoRotate?: boolean;
  canvasRefOut?: React.MutableRefObject<HTMLCanvasElement | null>;
}

/**
 * Reusable WebGL Three.js canvas with OrbitControls, ResizeObserver,
 * theme-aware background, WebGL unavailability fallback, and leak-free disposal.
 */
export function ThreeCanvas({
  className = "h-[440px] w-full",
  cameraPosition = [0, 2.2, 6],
  fov = 42,
  buildScene,
  deps = [],
  onAnimate,
  autoRotate = false,
  canvasRefOut,
}: ThreeCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const { theme } = useAppContext();
  const isDark = theme === "dark";
  const [webglError, setWebglError] = useState<string | null>(null);
  const animateRef = useRef(onAnimate);
  animateRef.current = onAnimate;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true, // enables screenshot export
        powerPreference: "high-performance",
      });
    } catch {
      setWebglError("WebGL is unavailable on this browser/device. Try enabling hardware acceleration.");
      return;
    }
    setWebglError(null);

    const width = Math.max(200, container.clientWidth || 640);
    const height = Math.max(200, container.clientHeight || 420);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(isDark ? 0x07131d : 0xf1f8fe, 1);

    container.innerHTML = "";
    container.appendChild(renderer.domElement);
    if (canvasRefOut) canvasRefOut.current = renderer.domElement;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(fov, width / height, 0.1, 200);
    camera.position.set(cameraPosition[0], cameraPosition[1], cameraPosition[2]);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.autoRotate = autoRotate;
    controls.autoRotateSpeed = 1.2;

    // Default crisp studio lighting
    scene.add(new THREE.AmbientLight(isDark ? 0xdbeafe : 0xffffff, isDark ? 0.85 : 1.05));
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.45);
    keyLight.position.set(6, 8, 7);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight(isDark ? 0x38bdf8 : 0xbae6fd, 0.65);
    fillLight.position.set(-6, -3, -5);
    scene.add(fillLight);

    const disposables: Array<{ dispose: () => void }> = [];
    const track = <T extends { dispose: () => void }>(item: T): T => {
      disposables.push(item);
      return item;
    };

    const ctx: ThreeSceneContext = { scene, camera, renderer, controls, isDark, track };
    const customCleanup = buildScene(ctx);

    let raf = 0;
    let last = performance.now();
    const start = last;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (animateRef.current) animateRef.current(dt, (now - start) / 1000, ctx);
      controls.update();
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(loop);

    const ro = new ResizeObserver(() => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w < 10 || h < 10) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      if (typeof customCleanup === "function") customCleanup();
      controls.dispose();
      // Dispose tracked + traverse remaining geometries/materials
      disposables.forEach((d) => {
        try {
          d.dispose();
        } catch {}
      });
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) {
          try {
            mesh.geometry.dispose();
          } catch {}
        }
        if (mesh.material) {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((m) => {
            try {
              m.dispose();
            } catch {}
          });
        }
      });
      renderer.dispose();
      if (canvasRefOut) canvasRefOut.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDark, ...deps]);

  if (webglError) {
    return (
      <div className={`${className} flex flex-col items-center justify-center rounded-2xl border border-amber-500/30 bg-amber-500/10 p-6 text-center gap-3`}>
        <AlertTriangle className="w-8 h-8 text-amber-500" />
        <p className="text-sm font-semibold text-foreground">{webglError}</p>
        <p className="text-xs text-muted-foreground max-w-md">
          All numerical calculations and 2D controls remain functional. Use a WebGL-capable browser to view the interactive 3D scene.
        </p>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`${className} relative rounded-2xl overflow-hidden border border-border/80 bg-muted/20 touch-none select-none`}
    />
  );
}
