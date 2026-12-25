import { useEffect, useRef } from "react";
import * as THREE from "three";

export type SceneIntensity = "full" | "low" | "off";

interface FrostBackground3DProps {
  intensity: SceneIntensity;
}

const ORB_PALETTE = [0xbae6fd, 0xddd6fe, 0xfed7aa, 0xa7f3d0, 0xfbcfe8, 0xc7d2fe];
const RING_PALETTE = [0xffffff, 0xe0e7ff, 0xf1f5f9, 0xfce7f3];

interface OrbState {
  mesh: THREE.Mesh;
  basePos: THREE.Vector3;
  offset: THREE.Vector3;
  speed: number;
  phase: number;
  amp: number;
  radius: number;
}

interface RingState {
  mesh: THREE.Mesh;
  basePos: THREE.Vector3;
  baseRot: THREE.Euler;
  rotSpeed: THREE.Vector3;
  phase: number;
  impulse: number;
}

function hasWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext("webgl2") || canvas.getContext("webgl"))
    );
  } catch {
    return false;
  }
}

export default function FrostBackground3D({ intensity }: FrostBackground3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || intensity === "off") return;

    // 2D Canvas soft-orb fallback when WebGL is unavailable
    if (!hasWebGL()) {
      const canvas = document.createElement("canvas");
      canvas.style.width = "100%";
      canvas.style.height = "100%";
      canvas.style.display = "block";
      container.innerHTML = "";
      container.appendChild(canvas);
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const resize = () => {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = window.innerWidth * dpr;
        canvas.height = window.innerHeight * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      };
      resize();
      window.addEventListener("resize", resize);

      const orbs = [
        { x: 0.18, y: 0.22, r: 190, c: "rgba(186,230,253,0.55)", s: 0.6 },
        { x: 0.82, y: 0.24, r: 220, c: "rgba(221,214,254,0.5)", s: 0.45 },
        { x: 0.72, y: 0.78, r: 240, c: "rgba(251,207,232,0.48)", s: 0.5 },
        { x: 0.25, y: 0.76, r: 180, c: "rgba(167,243,208,0.45)", s: 0.55 },
        { x: 0.52, y: 0.45, r: 160, c: "rgba(254,215,170,0.42)", s: 0.4 },
      ];
      let mouse = { x: 0.5, y: 0.5 };
      const onMove = (e: MouseEvent) => {
        mouse = { x: e.clientX / window.innerWidth, y: e.clientY / window.innerHeight };
      };
      window.addEventListener("mousemove", onMove, { passive: true });

      let raf = 0;
      const start = performance.now();
      const loop = (now: number) => {
        const t = (now - start) * 0.001 * (intensity === "low" ? 0.45 : 1);
        ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
        orbs.forEach((o, i) => {
          const px = o.x * window.innerWidth + Math.sin(t * o.s + i) * 28 + (mouse.x - 0.5) * -28;
          const py = o.y * window.innerHeight + Math.cos(t * o.s + i * 1.3) * 24 + (mouse.y - 0.5) * -24;
          const g = ctx.createRadialGradient(px, py, 0, px, py, o.r);
          g.addColorStop(0, o.c);
          g.addColorStop(1, "rgba(255,255,255,0)");
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(px, py, o.r, 0, Math.PI * 2);
          ctx.fill();
        });
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);

      return () => {
        cancelAnimationFrame(raf);
        window.removeEventListener("resize", resize);
        window.removeEventListener("mousemove", onMove);
        container.innerHTML = "";
      };
    }

    // Three.js WebGL Scene ("Frost Orbs + Rings")
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: intensity === "full",
        powerPreference: "high-performance",
      });
    } catch {
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, intensity === "low" ? 1.25 : 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      46,
      window.innerWidth / window.innerHeight,
      0.1,
      100
    );
    camera.position.set(0, 0, 14);

    // Lighting setup
    scene.add(new THREE.AmbientLight(0xffffff, 0.9));
    scene.add(new THREE.HemisphereLight(0xf0f9ff, 0xe2e8f0, 0.85));

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.15);
    keyLight.position.set(8, 10, 12);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xe0e7ff, 0.65);
    rimLight.position.set(-10, -6, 6);
    scene.add(rimLight);

    // Cursor-tracking PointLight
    const cursorLight = new THREE.PointLight(0xffffff, 22, 26, 1.6);
    cursorLight.position.set(0, 0, 8);
    scene.add(cursorLight);

    // Translucent pastel orbs
    const orbConfigs = [
      { pos: [-5.6, 2.7, -2.5], r: 1.55, color: ORB_PALETTE[0], amp: 0.55 },
      { pos: [5.4, 2.3, -1.8], r: 1.85, color: ORB_PALETTE[1], amp: 0.65 },
      { pos: [-4.4, -2.9, -1.4], r: 1.25, color: ORB_PALETTE[3], amp: 0.45 },
      { pos: [4.8, -2.6, -2.8], r: 1.65, color: ORB_PALETTE[4], amp: 0.6 },
      { pos: [0.3, 3.6, -4.2], r: 1.35, color: ORB_PALETTE[2], amp: 0.5 },
      { pos: [-0.8, -1.6, -3.5], r: 1.15, color: ORB_PALETTE[5], amp: 0.45 },
    ];
    const activeOrbConfigs = intensity === "low" ? orbConfigs.slice(0, 4) : orbConfigs;
    const sphereGeo = new THREE.SphereGeometry(1, intensity === "low" ? 24 : 40, intensity === "low" ? 24 : 40);
    const disposables: Array<{ dispose: () => void }> = [sphereGeo];

    const orbs: OrbState[] = activeOrbConfigs.map((cfg, idx) => {
      const mat = new THREE.MeshPhysicalMaterial({
        color: cfg.color,
        transmission: intensity === "full" ? 0.55 : 0.25,
        transparent: true,
        opacity: intensity === "full" ? 0.88 : 0.72,
        roughness: 0.15,
        metalness: 0.05,
        clearcoat: 1.0,
        clearcoatRoughness: 0.08,
        ior: 1.35,
        thickness: 1.2,
      });
      disposables.push(mat);
      const mesh = new THREE.Mesh(sphereGeo, mat);
      mesh.scale.setScalar(cfg.r);
      const basePos = new THREE.Vector3(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
      mesh.position.copy(basePos);
      scene.add(mesh);
      return {
        mesh,
        basePos,
        offset: new THREE.Vector3(),
        speed: 0.42 + idx * 0.08,
        phase: idx * 1.15,
        amp: cfg.amp,
        radius: cfg.r,
      };
    });

    // Gliding ceramic & frosted-glass torus rings
    const ringConfigs = [
      { pos: [-3.2, 0.8, -3.0], r: 2.35, tube: 0.14, color: RING_PALETTE[0], rot: [0.65, 0.4, 0.2] },
      { pos: [3.4, -0.4, -2.4], r: 2.8, tube: 0.11, color: RING_PALETTE[1], rot: [-0.5, 0.8, -0.3] },
      { pos: [0.2, 0.4, -5.2], r: 3.6, tube: 0.16, color: RING_PALETTE[2], rot: [0.3, -0.6, 0.5] },
      { pos: [-1.4, -2.7, -3.6], r: 1.55, tube: 0.09, color: RING_PALETTE[3], rot: [1.1, 0.25, 0.1] },
    ];
    const activeRingConfigs = intensity === "low" ? ringConfigs.slice(0, 2) : ringConfigs;

    const rings: RingState[] = activeRingConfigs.map((cfg, idx) => {
      const geo = new THREE.TorusGeometry(cfg.r, cfg.tube, intensity === "low" ? 14 : 24, intensity === "low" ? 48 : 84);
      const mat = new THREE.MeshPhysicalMaterial({
        color: cfg.color,
        roughness: 0.24,
        metalness: 0.06,
        clearcoat: 0.85,
        clearcoatRoughness: 0.18,
        transparent: true,
        opacity: 0.84,
      });
      disposables.push(geo, mat);
      const mesh = new THREE.Mesh(geo, mat);
      const basePos = new THREE.Vector3(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
      const baseRot = new THREE.Euler(cfg.rot[0], cfg.rot[1], cfg.rot[2]);
      mesh.position.copy(basePos);
      mesh.rotation.copy(baseRot);
      scene.add(mesh);
      return {
        mesh,
        basePos,
        baseRot,
        rotSpeed: new THREE.Vector3(
          0.11 + idx * 0.03,
          0.15 - idx * 0.02,
          0.06 + (idx % 2) * 0.04
        ),
        phase: idx * 1.4,
        impulse: 0,
      };
    });

    // Pointer tracking
    const targetMouse = new THREE.Vector2(0, 0);
    const smoothMouse = new THREE.Vector2(0, 0);
    const mouseWorld = new THREE.Vector3(0, 0, 0);

    const updatePointer = (clientX: number, clientY: number) => {
      targetMouse.x = (clientX / window.innerWidth) * 2 - 1;
      targetMouse.y = -(clientY / window.innerHeight) * 2 + 1;
    };

    const onMouseMove = (e: MouseEvent) => updatePointer(e.clientX, e.clientY);
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches[0]) updatePointer(e.touches[0].clientX, e.touches[0].clientY);
    };
    const onClick = () => {
      rings.forEach((r, i) => {
        r.impulse = Math.min(r.impulse + 0.045 + i * 0.008, 0.14);
      });
    };
    const onResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    };

    window.addEventListener("mousemove", onMouseMove, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("pointerdown", onClick, { passive: true });
    window.addEventListener("resize", onResize);

    const tmpVec = new THREE.Vector3();
    let raf = 0;
    const startTime = performance.now();

    const animate = (now: number) => {
      raf = requestAnimationFrame(animate);
      const t = (now - startTime) * 0.001;

      smoothMouse.lerp(targetMouse, 0.05);

      // Lerped camera parallax
      camera.position.x += (smoothMouse.x * 1.15 - camera.position.x) * 0.05;
      camera.position.y += (smoothMouse.y * 0.85 - camera.position.y) * 0.05;
      camera.lookAt(0, 0, -2);

      // Cursor-tracking 3D PointLight
      mouseWorld.set(smoothMouse.x * 8.5, smoothMouse.y * 5.2, 2.2);
      cursorLight.position.lerp(
        tmpVec.set(smoothMouse.x * 9, smoothMouse.y * 5.5, 7.5),
        0.08
      );

      // Orbs organic drift + proximity repulsion
      for (const orb of orbs) {
        const idleX = Math.sin(t * orb.speed + orb.phase) * orb.amp;
        const idleY = Math.cos(t * orb.speed * 0.82 + orb.phase) * (orb.amp * 0.85);
        const idleZ = Math.sin(t * orb.speed * 0.6 + orb.phase) * 0.4;

        tmpVec.set(
          orb.basePos.x + idleX - mouseWorld.x,
          orb.basePos.y + idleY - mouseWorld.y,
          0
        );
        const dist = tmpVec.length();
        const repelRadius = 4.6;
        if (dist > 0.001 && dist < repelRadius) {
          const strength = ((repelRadius - dist) / repelRadius) * 0.95;
          tmpVec.normalize().multiplyScalar(strength);
          orb.offset.lerp(tmpVec, 0.08);
        } else {
          orb.offset.lerp(tmpVec.set(0, 0, 0), 0.045);
        }

        orb.mesh.position.set(
          orb.basePos.x + idleX + orb.offset.x,
          orb.basePos.y + idleY + orb.offset.y,
          orb.basePos.z + idleZ
        );
      }

      // Ceramic torus rings slow orbit + click impulse wave
      for (const ring of rings) {
        ring.impulse *= 0.94;
        ring.mesh.position.x = ring.basePos.x + Math.sin(t * 0.35 + ring.phase) * 0.35;
        ring.mesh.position.y = ring.basePos.y + Math.cos(t * 0.3 + ring.phase) * 0.32;
        ring.mesh.rotation.x += (ring.rotSpeed.x * 0.012) + ring.impulse * 0.35;
        ring.mesh.rotation.y += (ring.rotSpeed.y * 0.012) + ring.impulse * 0.55;
        ring.mesh.rotation.z += (ring.rotSpeed.z * 0.008) + smoothMouse.x * 0.0008;
      }

      renderer.render(scene, camera);
    };

    raf = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("pointerdown", onClick);
      window.removeEventListener("resize", onResize);
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
      container.innerHTML = "";
    };
  }, [intensity]);

  if (intensity === "off") return null;

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden"
    />
  );
}
