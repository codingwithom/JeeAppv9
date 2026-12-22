import React, { useEffect, useRef } from "react";
import { useAppContext } from "@/context/AppContext";
import { useSeasonContext, type SeasonId } from "@/context/SeasonContext";

interface Particle {
  x: number;
  y: number;
  r: number;
  speedY: number;
  driftX: number;
  swayPhase: number;
  swayAmp: number;
  rot: number;
  rotSpeed: number;
  alpha: number;
  kind: "dot" | "hex" | "star" | "leaf" | "rain" | "petal";
  color: string;
  depth: "back" | "front";
  vx: number;
}

function drawHexSnowflake(ctx: CanvasRenderingContext2D, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const ang = (i * Math.PI) / 3;
    const x = Math.cos(ang) * r;
    const y = Math.sin(ang) * r;
    ctx.moveTo(0, 0);
    ctx.lineTo(x, y);
    const bx = Math.cos(ang) * (r * 0.58);
    const by = Math.sin(ang) * (r * 0.58);
    const bLen = r * 0.36;
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + Math.cos(ang + 0.58) * bLen, by + Math.sin(ang + 0.58) * bLen);
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + Math.cos(ang - 0.58) * bLen, by + Math.sin(ang - 0.58) * bLen);
  }
  ctx.stroke();
}

function drawStar(ctx: CanvasRenderingContext2D, r: number) {
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.lineTo(r * 0.34, -r * 0.34);
  ctx.lineTo(r, 0);
  ctx.lineTo(r * 0.34, r * 0.34);
  ctx.lineTo(0, r);
  ctx.lineTo(-r * 0.34, r * 0.34);
  ctx.lineTo(-r, 0);
  ctx.lineTo(-r * 0.34, -r * 0.34);
  ctx.closePath();
  ctx.fill();
}

function drawLeaf(ctx: CanvasRenderingContext2D, r: number) {
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.25);
  ctx.quadraticCurveTo(r * 0.98, -r * 0.2, 0, r * 1.25);
  ctx.quadraticCurveTo(-r * 0.98, -r * 0.2, 0, -r * 1.25);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.9);
  ctx.lineTo(0, r * 1.45);
  ctx.stroke();
}

function makeSeasonPalette(season: SeasonId, isDark: boolean): string[] {
  if (season === "winter") {
    return isDark
      ? ["255,255,255", "186,230,253", "165,243,252", "221,214,254", "147,197,253"]
      : ["14,165,233", "56,189,248", "99,102,241", "6,182,212", "125,211,252"];
  }
  if (season === "autumn") {
    return ["163,230,53", "132,204,22", "245,158,11", "249,115,22", "239,68,68", "110,231,183"];
  }
  if (season === "rainy") {
    return isDark
      ? ["125,211,252", "56,189,248", "186,230,253", "96,165,250"]
      : ["2,132,199", "14,165,233", "37,99,235", "56,189,248"];
  }
  if (season === "spring") {
    return ["244,114,182", "251,113,133", "192,132,252", "253,164,175", "167,139,250"];
  }
  return ["250,204,21", "251,191,36", "251,146,60", "56,189,248"];
}

/**
 * Dual-layer global seasonal particle backdrop with clearly visible random sizes,
 * varied vibrant/soft colors, cursor wind, and distinct Dark/Light mode palettes.
 */
export function SeasonalBackdrop() {
  const backRef = useRef<HTMLCanvasElement>(null);
  const frontRef = useRef<HTMLCanvasElement>(null);
  const { theme } = useAppContext();
  const { activeSeason, weather, particleSize, particleSpeed, particleCount, effectivePerfTier } = useSeasonContext();
  const isDark = theme === "dark";

  useEffect(() => {
    const back = backRef.current;
    const front = frontRef.current;
    if (!back || !front || !activeSeason) {
      if (back) back.getContext("2d")?.clearRect(0, 0, back.width, back.height);
      if (front) front.getContext("2d")?.clearRect(0, 0, front.width, front.height);
      return;
    }

    const bCtx = back.getContext("2d");
    const fCtx = front.getContext("2d");
    if (!bCtx || !fCtx) return;

    const isEco = effectivePerfTier === "eco";
    const isBalanced = effectivePerfTier === "balanced";
    const dpr = isEco || isBalanced ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
    const frameIntervalMs = isEco ? 33 : 0; // Cap ~30fps in eco mode to keep UI silky smooth
    let w = window.innerWidth;
    let h = window.innerHeight;
    const resize = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      for (const [c, ctx] of [[back, bCtx], [front, fCtx]] as const) {
        c.width = w * dpr;
        c.height = h * dpr;
        c.style.width = `${w}px`;
        c.style.height = `${h}px`;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    };
    resize();
    window.addEventListener("resize", resize);

    const palette = makeSeasonPalette(activeSeason, isDark);
    const rawTotal = Math.max(20, Math.min(260, Math.round(particleCount)));
    const total = isEco
      ? Math.max(16, Math.min(55, Math.round(rawTotal * 0.28)))
      : isBalanced
        ? Math.max(24, Math.min(130, Math.round(rawTotal * 0.55)))
        : rawTotal;

    const particles: Particle[] = Array.from({ length: total }, () => {
      const roll = Math.random();
      const depth: "back" | "front" = roll > 0.56 ? "front" : "back";
      let kind: Particle["kind"] = "dot";
      if (activeSeason === "winter") kind = roll < 0.42 ? "dot" : roll < 0.78 ? "hex" : "star";
      else if (activeSeason === "autumn") kind = roll < 0.76 ? "leaf" : "dot";
      else if (activeSeason === "rainy") kind = "rain";
      else if (activeSeason === "spring") kind = roll < 0.7 ? "petal" : "dot";
      else kind = roll < 0.55 ? "dot" : "star";

      const isFront = depth === "front";
      // Randomized small / medium / large sizes for natural depth
      const sizeRand = Math.pow(Math.random(), 0.75);
      return {
        x: Math.random() * w,
        y: Math.random() * h,
        r:
          (kind === "hex" ? (isFront ? 5.0 + sizeRand * 7.5 : 3.2 + sizeRand * 4.5) :
          kind === "leaf" ? (isFront ? 6.5 + sizeRand * 7.0 : 4.2 + sizeRand * 4.5) :
          kind === "rain" ? (isFront ? 18 + sizeRand * 18 : 11 + sizeRand * 12) :
          kind === "petal" ? (isFront ? 5.5 + sizeRand * 5.5 : 3.5 + sizeRand * 3.5) :
          kind === "star" ? (isFront ? 3.8 + sizeRand * 4.5 : 2.2 + sizeRand * 3.0) :
          (isFront ? 2.4 + sizeRand * 3.8 : 1.4 + sizeRand * 2.2)) * particleSize,
        speedY:
          (kind === "rain" ? (isFront ? 480 + Math.random() * 200 : 340 + Math.random() * 140) :
          kind === "leaf" ? (isFront ? 40 + Math.random() * 28 : 26 + Math.random() * 20) :
          (isFront ? 30 + Math.random() * 34 : 18 + Math.random() * 22)) * particleSpeed,
        driftX: kind === "rain" ? -78 : (Math.random() - 0.5) * 22,
        swayPhase: Math.random() * Math.PI * 2,
        swayAmp: kind === "rain" ? 0 : kind === "leaf" ? 32 + Math.random() * 28 : 14 + Math.random() * 22,
        rot: Math.random() * Math.PI * 2,
        rotSpeed: kind === "rain" ? 0 : (Math.random() - 0.5) * (kind === "leaf" ? 1.8 : 0.9),
        alpha: isFront ? 0.52 + Math.random() * 0.42 : 0.34 + Math.random() * 0.38,
        kind,
        color: palette[Math.floor(Math.random() * palette.length)],
        depth,
        vx: 0,
      };
    });

    const pointer = { x: -9999, y: -9999, vx: 0, active: false };
    let lastPx = -9999;
    const onMove = (e: PointerEvent) => {
      if (lastPx > -9000) pointer.vx = Math.max(-180, Math.min(180, (e.clientX - lastPx) * 4.8));
      lastPx = e.clientX;
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.active = true;
    };
    const onLeave = () => { pointer.active = false; pointer.vx = 0; lastPx = -9999; };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerleave", onLeave);

    const weatherWind = weather ? Math.min(34, weather.windKmh * 0.85) : 0;
    // Clearly visible in BOTH Dark and Light mode
    const globalScale = isDark ? 0.9 : 0.58;

    let raf = 0;
    let last = performance.now();
    let hidden = document.visibilityState === "hidden";
    const onVis = () => {
      hidden = document.visibilityState === "hidden";
      if (!hidden) {
        last = performance.now();
        if (!raf) raf = requestAnimationFrame(tick);
      }
    };
    document.addEventListener("visibilitychange", onVis);

    const tick = (now: number) => {
      if (hidden) {
        raf = 0;
        return;
      }
      raf = requestAnimationFrame(tick);
      const elapsedMs = now - last;
      if (frameIntervalMs > 0 && elapsedMs < frameIntervalMs) return;
      const dt = Math.min(0.05, elapsedMs / 1000);
      last = now;
      const t = now * 0.001;
      pointer.vx *= 0.92;

      bCtx.clearRect(0, 0, w, h);
      fCtx.clearRect(0, 0, w, h);

      for (const p of particles) {
        if (!isEco && pointer.active && p.kind !== "rain") {
          const dx = p.x - pointer.x;
          const dy = p.y - pointer.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 180) {
            const strength = (1 - dist / 180) * 90;
            const push = pointer.vx !== 0 ? pointer.vx * 0.6 : (dx >= 0 ? 1 : -1) * strength;
            p.vx += push * dt * 2.6;
          }
        }
        p.vx *= Math.pow(0.16, dt);

        p.y += p.speedY * dt;
        p.x += (p.driftX + weatherWind + Math.sin(t * 0.85 + p.swayPhase) * p.swayAmp + p.vx) * dt;
        p.rot += p.rotSpeed * dt;

        if (p.y > h + 28) { p.y = -24; p.x = Math.random() * w; p.vx = 0; }
        if (p.x > w + 28) p.x = -24;
        if (p.x < -28) p.x = w + 24;

        const ctx = p.depth === "front" ? fCtx : bCtx;
        const a = Math.min(1, p.alpha * globalScale * (p.depth === "front" ? 0.82 : 1));
        const col = `rgba(${p.color}, ${a.toFixed(3)})`;

        ctx.fillStyle = col;
        ctx.strokeStyle = col;
        ctx.lineWidth = p.kind === "rain" ? 1.5 : 1.2;

        if (p.kind === "dot" || (isEco && p.kind !== "rain")) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.kind === "rain") {
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - 3.2, p.y + p.r);
          ctx.stroke();
        } else {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          if (p.kind === "hex") {
            drawHexSnowflake(ctx, p.r);
          } else if (p.kind === "star") {
            drawStar(ctx, p.r);
          } else {
            drawLeaf(ctx, p.r);
          }
          ctx.restore();
        }
      }
    };
    if (!hidden) raf = requestAnimationFrame(tick);

    return () => {
      if (raf) cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerleave", onLeave);
    };
  }, [activeSeason, isDark, weather, particleSize, particleSpeed, particleCount, effectivePerfTier]);

  if (!activeSeason) return null;

  const ambientTint =
    activeSeason === "autumn"
      ? "radial-gradient(ellipse 80% 60% at 85% 10%, rgba(163, 230, 53, 0.14), transparent 70%), radial-gradient(ellipse 70% 50% at 10% 90%, rgba(132, 204, 22, 0.11), transparent 70%)"
      : activeSeason === "winter"
        ? "radial-gradient(ellipse 75% 55% at 50% 0%, rgba(186, 230, 253, 0.12), transparent 70%)"
        : activeSeason === "rainy"
          ? "radial-gradient(ellipse 80% 55% at 50% 0%, rgba(56, 189, 248, 0.11), transparent 70%)"
          : activeSeason === "spring"
            ? "radial-gradient(ellipse 70% 50% at 80% 10%, rgba(249, 168, 212, 0.11), transparent 70%)"
            : "radial-gradient(ellipse 70% 50% at 50% 0%, rgba(253, 230, 138, 0.10), transparent 70%)";

  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 transition-opacity duration-700"
        style={{ background: ambientTint }}
      />
      <canvas ref={backRef} aria-hidden="true" className="pointer-events-none fixed inset-0 z-0" />
      <canvas ref={frontRef} aria-hidden="true" className="pointer-events-none fixed inset-0 z-[45]" />
    </>
  );
}
