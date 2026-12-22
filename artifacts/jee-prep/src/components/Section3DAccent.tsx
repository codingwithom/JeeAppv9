import { useEffect, useRef } from "react";
import * as THREE from "three";
import gsap from "gsap";

interface Section3DAccentProps {
  variant?: "calendar" | "video";
  size?: number;
  className?: string;
}

/**
 * Compact Three.js + GSAP 3D accent model for Calendar, Video, and other sections.
 */
export function Section3DAccent({
  variant = "calendar",
  size = 44,
  className = "",
}: Section3DAccentProps) {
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

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(size, size);
    renderer.setClearColor(0x000000, 0);
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 50);
    camera.position.z = 4.2;

    scene.add(new THREE.AmbientLight(0xe0f2fe, 1.4));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(3, 4, 4);
    scene.add(key);

    const group = new THREE.Group();
    scene.add(group);

    const geos: THREE.BufferGeometry[] = [];
    const mats: THREE.Material[] = [];

    if (variant === "video") {
      const prismGeo = new THREE.ConeGeometry(0.95, 1.65, 3);
      const prismMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.45,
        roughness: 0.18,
        metalness: 0.45,
        flatShading: true,
      });
      geos.push(prismGeo);
      mats.push(prismMat);
      const prism = new THREE.Mesh(prismGeo, prismMat);
      prism.rotation.z = -Math.PI / 2;
      group.add(prism);

      const ringGeo = new THREE.TorusGeometry(1.38, 0.055, 12, 48);
      const ringMat = new THREE.MeshStandardMaterial({
        color: 0x7dd3fc,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.55,
        metalness: 0.7,
        roughness: 0.2,
      });
      geos.push(ringGeo);
      mats.push(ringMat);
      const ring = new THREE.Mesh(ringGeo, ringMat);
      group.add(ring);
    } else {
      const gemGeo = new THREE.OctahedronGeometry(0.95, 0);
      const gemMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.4,
        roughness: 0.18,
        metalness: 0.35,
        flatShading: true,
      });
      geos.push(gemGeo);
      mats.push(gemMat);
      group.add(new THREE.Mesh(gemGeo, gemMat));

      const ringGeo = new THREE.TorusGeometry(1.32, 0.06, 12, 48);
      const ringMat = new THREE.MeshStandardMaterial({
        color: 0x0ea5e9,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.5,
        metalness: 0.65,
        roughness: 0.2,
      });
      geos.push(ringGeo);
      mats.push(ringMat);
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = 1.1;
      group.add(ring);
    }

    const onEnter = () => {
      gsap.to(group.scale, { x: 1.18, y: 1.18, z: 1.18, duration: 0.3, ease: "back.out(2)" });
    };
    const onLeave = () => {
      gsap.to(group.scale, { x: 1, y: 1, z: 1, duration: 0.35, ease: "power2.out" });
    };
    container.addEventListener("pointerenter", onEnter);
    container.addEventListener("pointerleave", onLeave);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      group.rotation.y += 0.018;
      group.rotation.x += 0.006;
      renderer?.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      container.removeEventListener("pointerenter", onEnter);
      container.removeEventListener("pointerleave", onLeave);
      gsap.killTweensOf(group.scale);
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      renderer?.dispose();
      if (renderer?.domElement && renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [variant, size]);

  return (
    <div
      ref={mountRef}
      className={className}
      style={{ width: size, height: size, flexShrink: 0 }}
      aria-hidden="true"
    />
  );
}
