import React, { useEffect, useRef } from "react";
import { FESTIVALS, useSeasonContext, type FestivalId } from "@/context/SeasonContext";

interface BurstParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  maxLife: number;
  color: string;
  gravity: number;
}

/**
 * Global Interactive Indian Festival Overlay:
 * - Diwali: hanging fairy string lights at top + firecracker bursts on click/tap
 * - Christmas: subtle corner Christmas trees & gift boxes + snowball burst on click/tap
 * - Holi: vibrant multi-color rainbow ambient tint + gulal color splash on click/tap
 * - Navratri / Dussehra / Shivaratri / Janmashtami / Ganesh / Ram Navami / Sankranti / Chhath:
 *   festival-matched ambient glow + interactive click bursts
 * Controlled in Admin Panel -> Settings -> Festival Effects (Auto / Off / Manual Override).
 */
export function FestivalOverlay() {
  const { activeFestival, effectivePerfTier } = useSeasonContext();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const particlesRef = useRef<BurstParticle[]>([]);
  const isEco = effectivePerfTier === "eco";
  const isBalanced = effectivePerfTier === "balanced";

  useEffect(() => {
    if (!activeFestival) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const meta = FESTIVALS.find((f) => f.id === activeFestival);
    const colors = meta?.colors ?? ["#fbbf24", "#38bdf8", "#ec4899"];
    const dpr = isEco || isBalanced ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
    const burstScale = isEco ? 0.45 : isBalanced ? 0.72 : 1;
    const maxParticles = isEco ? 90 : isBalanced ? 160 : 220;

    const resize = () => {
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    let raf = 0;
    let last = 0;

    const tick = (now: number) => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

      const arr = particlesRef.current;
      for (let i = arr.length - 1; i >= 0; i--) {
        const p = arr[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          arr.splice(i, 1);
          continue;
        }
        p.vy += p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.97;
        const alpha = 1 - p.life / p.maxLife;
        ctx.globalAlpha = alpha * (activeFestival === "holi" ? 0.72 : 0.9);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (0.65 + alpha * 0.45), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // On-demand loop: stop immediately when no burst particles remain (zero idle CPU/GPU)
      if (arr.length > 0) {
        raf = requestAnimationFrame(tick);
      } else {
        raf = 0;
        last = 0;
      }
    };

    const spawnBurst = (x: number, y: number, fest: FestivalId) => {
      const base = fest === "diwali" ? 34 : fest === "holi" ? 28 : fest === "christmas" ? 18 : 20;
      const count = Math.max(8, Math.round(base * burstScale));
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
        const speed =
          fest === "diwali" ? 90 + Math.random() * 190 :
          fest === "holi" ? 70 + Math.random() * 160 :
          fest === "christmas" ? 45 + Math.random() * 110 :
          55 + Math.random() * 130;
        particlesRef.current.push({
          x,
          y,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed - (fest === "holi" ? 40 : 20),
          r: fest === "holi" ? 4 + Math.random() * 6 : fest === "christmas" ? 2.5 + Math.random() * 4 : 2 + Math.random() * 3.5,
          life: 0,
          maxLife: 0.65 + Math.random() * 0.45,
          color: colors[Math.floor(Math.random() * colors.length)],
          gravity: fest === "diwali" ? 240 : fest === "holi" ? 130 : 170,
        });
      }
      if (particlesRef.current.length > maxParticles) {
        particlesRef.current.splice(0, particlesRef.current.length - maxParticles);
      }
      if (!raf) {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      spawnBurst(e.clientX, e.clientY, activeFestival);
    };
    window.addEventListener("pointerdown", onPointerDown, { passive: true });

    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointerdown", onPointerDown);
      particlesRef.current = [];
    };
  }, [activeFestival, isEco, isBalanced]);

  if (!activeFestival) return null;

  const meta = FESTIVALS.find((f) => f.id === activeFestival);

  return (
    <>
      {/* Click Burst Canvas (always non-blocking) */}
      <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none fixed inset-0 z-[55]" />

      {/* Holi Multi-Color Corner Glow */}
      {activeFestival === "holi" && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 opacity-75"
          style={{
            background:
              "radial-gradient(circle at 8% 12%, rgba(236,72,153,0.14), transparent 42%), radial-gradient(circle at 92% 18%, rgba(250,204,21,0.12), transparent 42%), radial-gradient(circle at 18% 92%, rgba(34,197,94,0.12), transparent 45%), radial-gradient(circle at 88% 88%, rgba(56,189,248,0.13), transparent 45%)",
          }}
        />
      )}

      {/* Subtle Festival Ambient Glow for other festivals */}
      {activeFestival !== "holi" && meta && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0"
          style={{
            background: `radial-gradient(ellipse 75% 45% at 50% 0%, ${meta.accentHex}1c, transparent 70%)`,
          }}
        />
      )}

      {/* Diwali / Navratri Hanging Fairy String Lights along Top Edge */}
      {(activeFestival === "diwali" || activeFestival === "navratri" || activeFestival === "ganesh" || activeFestival === "ramnavami") && (
        <div aria-hidden="true" className="pointer-events-none fixed top-0 left-0 right-0 z-[52] flex justify-around items-start overflow-hidden h-9">
          {Array.from({ length: 22 }, (_, i) => {
            const col = meta?.colors[i % (meta.colors.length || 1)] ?? "#fbbf24";
            const drop = i % 2 === 0 ? "mt-2.5" : "mt-5";
            return (
              <div key={i} className={`flex flex-col items-center ${drop}`}>
                <div className="w-px h-2 bg-amber-200/35" />
                <div
                  className={isEco ? "w-2.5 h-2.5 rounded-full" : "w-2.5 h-2.5 rounded-full animate-pulse"}
                  style={{
                    backgroundColor: col,
                    boxShadow: isEco ? undefined : `0 0 8px 1px ${col}`,
                    animationDelay: `${(i * 0.14) % 1.4}s`,
                  }}
                />
              </div>
            );
          })}
        </div>
      )}

      {/* Christmas Corner Trees & Gift Boxes (tucked safely in bottom corners, never blocking clicks) */}
      {activeFestival === "christmas" && (
        <div aria-hidden="true" className="pointer-events-none fixed bottom-2 right-3 z-[48] hidden sm:flex items-end gap-2 opacity-80">
          <svg width="46" height="58" viewBox="0 0 46 58" fill="none">
            <polygon points="23,4 7,26 39,26" fill="#16a34a" />
            <polygon points="23,16 5,38 41,38" fill="#15803d" />
            <polygon points="23,28 3,50 43,50" fill="#166534" />
            <rect x="19" y="50" width="8" height="7" rx="1" fill="#78350f" />
            <circle cx="23" cy="5" r="2.8" fill="#fde047" />
            <circle cx="17" cy="24" r="1.8" fill="#ef4444" />
            <circle cx="28" cy="34" r="1.8" fill="#38bdf8" />
            <circle cx="14" cy="44" r="1.8" fill="#fde047" />
            <circle cx="31" cy="45" r="1.8" fill="#f472b6" />
          </svg>
          <svg width="26" height="24" viewBox="0 0 26 24" fill="none">
            <rect x="2" y="6" width="22" height="17" rx="2" fill="#ef4444" />
            <rect x="11" y="6" width="4" height="17" fill="#fde047" />
            <rect x="1" y="3" width="24" height="4" rx="1" fill="#dc2626" />
            <rect x="11" y="3" width="4" height="4" fill="#fde047" />
          </svg>
        </div>
      )}
    </>
  );
}
