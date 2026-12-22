import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import gsap from "gsap";

interface Scene3DHeroProps {
  className?: string;
  size?: number;
}

/**
 * Interactive 3D Atomic Structure of Gold (Au · Z = 79, A = 197).
 * - Dense central nucleus packed with Protons (ruby-crimson) and Neutrons (brushed silver)
 *   using Fibonacci-sphere layered packing with subtle zero-point vibration.
 * - All 79 electrons arranged in Gold's real 6-shell configuration: [2, 8, 18, 32, 18, 1]
 *   orbiting smoothly along inclined luminous golden shells.
 * - Continuous 3D rotation when idle + smooth GSAP cursor tilt on hover.
 */
export function Scene3DHero({ className = "", size = 180 }: Scene3DHeroProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: "high-performance",
      });
    } catch {
      return;
    }

    const width = container.clientWidth || size;
    const height = container.clientHeight || size;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    // Pull back slightly so all 6 gold electron shells stay completely visible without clipping
    camera.position.set(0, 0, 7.0);

    // ── Studio Lighting (warm gold + crisp cool rim) ──
    scene.add(new THREE.AmbientLight(0xfff8e7, 1.25));

    const keyLight = new THREE.DirectionalLight(0xfff4d6, 2.4);
    keyLight.position.set(4, 5, 5);
    scene.add(keyLight);

    const goldFill = new THREE.PointLight(0xfbbf24, 7.5, 18);
    goldFill.position.set(-2.8, 1.6, 3.2);
    scene.add(goldFill);

    const rubyCoreLight = new THREE.PointLight(0xf43f5e, 5.5, 10);
    rubyCoreLight.position.set(0, 0, 1.2);
    scene.add(rubyCoreLight);

    const coolRim = new THREE.PointLight(0x93c5fd, 4.0, 16);
    coolRim.position.set(3.2, -2.4, -2.6);
    scene.add(coolRim);

    const masterGroup = new THREE.Group();
    scene.add(masterGroup);

    const spinGroup = new THREE.Group();
    masterGroup.add(spinGroup);

    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      geometries.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      materials.push(m);
      return m;
    };

    // ── 1. Gold Nucleus (Protons + Neutrons densely clustered at center) ──
    const nucleusGroup = new THREE.Group();
    spinGroup.add(nucleusGroup);

    // Inner glowing energy halo around nucleus
    const coreGlowGeo = trackGeo(new THREE.SphereGeometry(0.46, 24, 24));
    const coreGlowMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
      }),
    );
    nucleusGroup.add(new THREE.Mesh(coreGlowGeo, coreGlowMat));

    const nucleonGeo = trackGeo(new THREE.SphereGeometry(0.088, 12, 12));
    const protonMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xe11d48,
        emissive: 0x9f1239,
        emissiveIntensity: 0.55,
        roughness: 0.22,
        metalness: 0.55,
      }),
    );
    const neutronMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xcbd5e1,
        emissive: 0x475569,
        emissiveIntensity: 0.28,
        roughness: 0.28,
        metalness: 0.72,
      }),
    );

    // Visually represent dense nuclear cluster (~44 outer-visible + inner nucleons)
    const protonCount = 24;
    const neutronCount = 30;
    const totalNucleons = protonCount + neutronCount;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));

    const protonMesh = new THREE.InstancedMesh(nucleonGeo, protonMat, protonCount);
    const neutronMesh = new THREE.InstancedMesh(nucleonGeo, neutronMat, neutronCount);
    const dummy = new THREE.Object3D();
    let pIdx = 0;
    let nIdx = 0;

    for (let i = 0; i < totalNucleons; i++) {
      const y = 1 - (i / (totalNucleons - 1)) * 2;
      const rRing = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = goldenAngle * i;
      // Layered packing for realistic 3D spherical nucleus
      const shellR = i < 14 ? 0.14 : i < 32 ? 0.25 : 0.34;
      dummy.position.set(
        Math.cos(theta) * rRing * shellR,
        y * shellR,
        Math.sin(theta) * rRing * shellR,
      );
      const s = 0.88 + ((i * 7) % 5) * 0.04;
      dummy.scale.setScalar(s);
      dummy.updateMatrix();

      if ((i % 2 === 0 && pIdx < protonCount) || nIdx >= neutronCount) {
        protonMesh.setMatrixAt(pIdx++, dummy.matrix);
      } else {
        neutronMesh.setMatrixAt(nIdx++, dummy.matrix);
      }
    }
    protonMesh.instanceMatrix.needsUpdate = true;
    neutronMesh.instanceMatrix.needsUpdate = true;
    nucleusGroup.add(protonMesh);
    nucleusGroup.add(neutronMesh);

    // ── 2. Gold Electron Shells: [2, 8, 18, 32, 18, 1] = 79 Electrons ──
    const shells: {
      count: number;
      radius: number;
      tube: number;
      rx: number;
      ry: number;
      rz: number;
      speed: number;
      color: number;
    }[] = [
      { count: 2,  radius: 0.68, tube: 0.011, rx: 0.35,  ry: 0.15,  rz: 0.0,  speed: 2.1,   color: 0xfef08a },
      { count: 8,  radius: 0.94, tube: 0.010, rx: 1.05,  ry: 0.45,  rz: 0.25, speed: -1.55, color: 0xfde047 },
      { count: 18, radius: 1.22, tube: 0.010, rx: -0.78, ry: 0.92,  rz: 0.62, speed: 1.18,  color: 0xfacc15 },
      { count: 32, radius: 1.50, tube: 0.011, rx: 0.58,  ry: -0.84, rz: 1.15, speed: -0.86, color: 0xfbbf24 },
      { count: 18, radius: 1.76, tube: 0.012, rx: -1.18, ry: -0.35, rz: 0.42, speed: 0.66,  color: 0xf59e0b },
      { count: 1,  radius: 2.02, tube: 0.014, rx: 0.92,  ry: 0.62,  rz: -0.4, speed: 0.95,  color: 0xffe066 },
    ];

    const electronGeo = trackGeo(new THREE.SphereGeometry(0.048, 12, 12));
    const valenceGeo = trackGeo(new THREE.SphereGeometry(0.078, 16, 16));
    const electronMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfef9c3,
        emissive: 0xfbbf24,
        emissiveIntensity: 1.15,
        roughness: 0.12,
        metalness: 0.85,
      }),
    );

    const shellGroups: { group: THREE.Group; speed: number; wobble: number; baseRx: number; baseRy: number }[] = [];

    shells.forEach((sh, idx) => {
      const grp = new THREE.Group();
      grp.rotation.set(sh.rx, sh.ry, sh.rz);

      const ringGeo = trackGeo(new THREE.TorusGeometry(sh.radius, sh.tube, 10, 96));
      const ringMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: sh.color,
          emissive: 0xd97706,
          emissiveIntensity: idx === 5 ? 0.6 : 0.32,
          roughness: 0.25,
          metalness: 0.88,
          transparent: true,
          opacity: idx === 5 ? 0.72 : 0.42,
        }),
      );
      grp.add(new THREE.Mesh(ringGeo, ringMat));

      const isValence = idx === 5;
      const geo = isValence ? valenceGeo : electronGeo;
      for (let e = 0; e < sh.count; e++) {
        const angle = (e / sh.count) * Math.PI * 2;
        const m = new THREE.Mesh(geo, electronMat);
        m.position.set(Math.cos(angle) * sh.radius, Math.sin(angle) * sh.radius, 0);
        grp.add(m);
      }

      spinGroup.add(grp);
      shellGroups.push({
        group: grp,
        speed: sh.speed,
        wobble: 0.06 + idx * 0.015,
        baseRx: sh.rx,
        baseRy: sh.ry,
      });
    });

    // Subtle golden dust aura around the Gold atom
    const dustCount = 48;
    const dustPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const rad = 1.9 + Math.random() * 0.9;
      dustPos[i * 3] = rad * Math.sin(phi) * Math.cos(theta);
      dustPos[i * 3 + 1] = rad * Math.sin(phi) * Math.sin(theta);
      dustPos[i * 3 + 2] = rad * Math.cos(phi);
    }
    const dustGeo = trackGeo(new THREE.BufferGeometry());
    dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
    const dustMat = trackMat(
      new THREE.PointsMaterial({
        color: 0xfde047,
        size: 0.042,
        transparent: true,
        opacity: 0.58,
        sizeAttenuation: true,
      }),
    );
    const dust = new THREE.Points(dustGeo, dustMat);
    spinGroup.add(dust);

    // ── GSAP entrance & smooth hover steering ──
    const cursorState = { isHovering: false };
    gsap.fromTo(
      masterGroup.scale,
      { x: 0.35, y: 0.35, z: 0.35 },
      { x: 1, y: 1, z: 1, duration: 0.95, ease: "back.out(1.6)" },
    );

    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      cursorState.isHovering = true;
      gsap.to(masterGroup.rotation, {
        x: Math.max(-1.0, Math.min(1.0, ny * 0.85)),
        y: Math.max(-1.25, Math.min(1.25, nx * 1.1)),
        duration: 0.5,
        ease: "power3.out",
        overwrite: "auto",
      });
      gsap.to(masterGroup.scale, {
        x: 1.09, y: 1.09, z: 1.09,
        duration: 0.35, ease: "power2.out", overwrite: "auto",
      });
    };

    const onPointerLeave = () => {
      cursorState.isHovering = false;
      gsap.to(masterGroup.rotation, {
        x: 0, y: 0,
        duration: 0.85, ease: "power3.out", overwrite: "auto",
      });
      gsap.to(masterGroup.scale, {
        x: 1, y: 1, z: 1,
        duration: 0.45, ease: "power2.out", overwrite: "auto",
      });
    };

    const interactTarget = container.closest("header") || container;
    interactTarget.addEventListener("pointermove", onPointerMove as EventListener);
    interactTarget.addEventListener("pointerleave", onPointerLeave as EventListener);

    const ro = new ResizeObserver(() => {
      if (!renderer || !container) return;
      const w = container.clientWidth || size;
      const h = container.clientHeight || size;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    let rafId = 0;
    const clock = new THREE.Clock();
    let isVisible = true;
    let isTabActive = document.visibilityState === "visible";

    const io = new IntersectionObserver(
      (entries) => {
        isVisible = entries[0]?.isIntersecting ?? true;
        if (isVisible && isTabActive && !rafId) {
          clock.getDelta();
          rafId = requestAnimationFrame(animate);
        }
      },
      { threshold: 0.05 },
    );
    io.observe(container);

    const onVis = () => {
      isTabActive = document.visibilityState === "visible";
      if (isVisible && isTabActive && !rafId) {
        clock.getDelta();
        rafId = requestAnimationFrame(animate);
      }
    };
    document.addEventListener("visibilitychange", onVis);

    const animate = () => {
      if (!isVisible || !isTabActive) {
        rafId = 0;
        return;
      }
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, clock.getDelta());
      const t = clock.getElapsedTime();

      const spinFactor = cursorState.isHovering ? 0.35 : 1.0;
      spinGroup.rotation.y += dt * 0.32 * spinFactor;
      spinGroup.position.y = Math.sin(t * 1.6) * 0.06;

      // Subtle living vibration & slow tumble of the proton/neutron nucleus
      nucleusGroup.rotation.x += dt * 0.65;
      nucleusGroup.rotation.y -= dt * 0.52;
      const nPulse = 1 + Math.sin(t * 4.2) * 0.03;
      nucleusGroup.scale.setScalar(nPulse);

      // Orbit all 79 electrons along their 6 inclined shells
      for (let i = 0; i < shellGroups.length; i++) {
        const sg = shellGroups[i];
        sg.group.rotation.z += dt * sg.speed;
        sg.group.rotation.x = sg.baseRx + Math.sin(t * 0.55 + i) * sg.wobble;
        sg.group.rotation.y = sg.baseRy + Math.cos(t * 0.45 + i * 1.2) * sg.wobble;
      }

      dust.rotation.y -= dt * 0.08;
      renderer?.render(scene, camera);
    };
    if (isVisible && isTabActive) animate();

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      ro.disconnect();
      interactTarget.removeEventListener("pointermove", onPointerMove as EventListener);
      interactTarget.removeEventListener("pointerleave", onPointerLeave as EventListener);
      gsap.killTweensOf(masterGroup.rotation);
      gsap.killTweensOf(masterGroup.scale);
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      renderer?.dispose();
      if (renderer?.domElement && renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [size]);

  return (
    <>
      <div
        className={`relative select-none cursor-grab ${className}`}
        style={{ width: size, height: size }}
        onDoubleClick={() => setExpanded(true)}
        title="Double-click to enlarge"
      >
        <div
          ref={mountRef}
          style={{ width: size, height: size }}
          aria-label="Interactive 3D atomic model"
        />
      </div>

      {expanded && <ExpandedGoldAtomModal onClose={() => setExpanded(false)} />}
    </>
  );
}

/**
 * Borderless enlarged 3D model over a softly faded background (no dialog box, no atomic info).
 * - Scroll wheel: Zoom / resize
 * - Left-click hold & drag: Move (Pan)
 * - Right-click hold & drag: Change direction (Rotate)
 * - Click faded background (outside the atom): Shrink back to small
 */
function ExpandedGoldAtomModal({ onClose }: { onClose: () => void }) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      return;
    }

    const w = container.clientWidth || 680;
    const h = container.clientHeight || 680;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    renderer.setClearColor(0x000000, 0);
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 120);
    camera.position.set(0, 0, 8.2);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.minDistance = 2.6;
    controls.maxDistance = 22;
    controls.mouseButtons = {
      LEFT: THREE.MOUSE.PAN,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.ROTATE,
    };

    scene.add(new THREE.AmbientLight(0xfff8e7, 1.35));
    const key = new THREE.DirectionalLight(0xfff4d6, 2.2);
    key.position.set(5, 6, 6);
    scene.add(key);
    const goldFill = new THREE.PointLight(0xfbbf24, 9, 25);
    goldFill.position.set(-4, 2, 4);
    scene.add(goldFill);
    const rim = new THREE.PointLight(0x38bdf8, 5, 22);
    rim.position.set(4, -3, -4);
    scene.add(rim);

    const hoverTilt = new THREE.Group();
    scene.add(hoverTilt);

    const nuc = new THREE.Mesh(
      new THREE.SphereGeometry(0.55, 28, 28),
      new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0xbe123c, emissiveIntensity: 0.55, roughness: 0.3 })
    );
    hoverTilt.add(nuc);

    const shells = [2, 8, 18, 32, 18, 1];
    const shellGroups: Array<{ group: THREE.Group; speed: number; baseRx: number; baseRy: number; wobble: number }> = [];
    const eGeo = new THREE.SphereGeometry(0.085, 12, 12);
    const eMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xf59e0b, emissiveIntensity: 0.9 });

    shells.forEach((count, i) => {
      const r = 1.05 + i * 0.44;
      const g = new THREE.Group();
      const rx = (i * 0.52) % Math.PI;
      const ry = (i * 0.78) % Math.PI;
      g.rotation.set(rx, ry, 0);
      g.add(
        new THREE.Mesh(
          new THREE.TorusGeometry(r, 0.012, 10, 96),
          new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.36 })
        )
      );
      for (let k = 0; k < count; k++) {
        const ang = (k / count) * Math.PI * 2;
        const m = new THREE.Mesh(eGeo, eMat);
        m.position.set(Math.cos(ang) * r, Math.sin(ang) * r, 0);
        g.add(m);
      }
      hoverTilt.add(g);
      shellGroups.push({
        group: g,
        speed: (0.95 - i * 0.11) * (i % 2 === 0 ? 1 : -1),
        baseRx: rx,
        baseRy: ry,
        wobble: 0.08,
      });
    });

    const onMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width - 0.5;
      const ny = (e.clientY - rect.top) / rect.height - 0.5;
      gsap.to(hoverTilt.rotation, { x: ny * 0.45, y: nx * 0.55, duration: 0.5, ease: "power2.out" });
    };
    container.addEventListener("pointermove", onMove);

    let raf = 0;
    const clock = new THREE.Clock();
    const animate = () => {
      raf = requestAnimationFrame(animate);
      const dt = Math.min(0.05, clock.getDelta());
      const t = clock.getElapsedTime();
      shellGroups.forEach((sg, i) => {
        sg.group.rotation.z += dt * sg.speed;
        sg.group.rotation.x = sg.baseRx + Math.sin(t * 0.5 + i) * sg.wobble;
        sg.group.rotation.y = sg.baseRy + Math.cos(t * 0.4 + i) * sg.wobble;
      });
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const ro = new ResizeObserver(() => {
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
      container.removeEventListener("pointermove", onMove);
      gsap.killTweensOf(hoverTilt.rotation);
      controls.dispose();
      scene.traverse((obj) => {
        const m = obj as THREE.Mesh;
        m.geometry?.dispose?.();
        if (m.material) {
          (Array.isArray(m.material) ? m.material : [m.material]).forEach((mat) => mat.dispose?.());
        }
      });
      renderer.dispose();
    };
  }, []);

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] bg-black/55 backdrop-blur-[3px] flex items-center justify-center animate-in fade-in duration-200"
      onClick={onClose}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div
        ref={containerRef}
        onClick={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.preventDefault()}
        className="w-[min(86vw,86vh)] h-[min(86vw,86vh)] cursor-move touch-none"
      />
    </div>,
    document.body
  );
}
