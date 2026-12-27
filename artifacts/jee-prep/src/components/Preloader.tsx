import { useCallback, useEffect, useRef, useState } from "react";
import {
  clearPreloaderBootStyle,
  drawPreloaderFrame,
  getInitialPreloaderTheme,
  PRELOADER_CONFIG,
  PRELOADER_THEMES,
  subscribeSystemPreloaderTheme,
  type PreloaderTheme,
} from "@/lib/preloader";

type Phase = "forward" | "reverse" | "hold";

interface PreloaderProps {
  onFinish: () => void;
}

export default function Preloader({ onFinish }: PreloaderProps) {
  const [theme, setTheme] = useState<PreloaderTheme>(() => getInitialPreloaderTheme());
  const themeRef = useRef<PreloaderTheme>(theme);
  themeRef.current = theme;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const spritesRef = useRef<Partial<Record<PreloaderTheme, HTMLImageElement>>>({});
  const rafRef = useRef<number>(0);
  const fadingRef = useRef(false);
  const currentFrameRef = useRef(0);

  const [ready, setReady] = useState(false);
  const [fading, setFading] = useState(false);

  const stateRef = useRef<{ phase: Phase; phaseStart: number }>({
    phase: "forward",
    phaseStart: 0,
  });

  const drawActiveFrame = useCallback((frameIdx: number) => {
    currentFrameRef.current = frameIdx;
    const active = themeRef.current;
    const img = spritesRef.current[active] ?? null;
    drawPreloaderFrame(canvasRef.current, img, frameIdx, PRELOADER_THEMES[active].bg);
  }, []);

  useEffect(() => {
    clearPreloaderBootStyle();
    return subscribeSystemPreloaderTheme(setTheme);
  }, []);

  useEffect(() => {
    if (spritesRef.current[theme]) {
      drawActiveFrame(currentFrameRef.current);
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    let triedFallback = false;
    img.onload = () => {
      if (cancelled) return;
      spritesRef.current[theme] = img;
      if (themeRef.current === theme) {
        drawActiveFrame(currentFrameRef.current);
      }
    };
    img.onerror = () => {
      if (!triedFallback && PRELOADER_THEMES[theme].fallbackSrc !== PRELOADER_THEMES[theme].spriteSrc) {
        triedFallback = true;
        img.src = PRELOADER_THEMES[theme].fallbackSrc;
      }
    };
    img.src = PRELOADER_THEMES[theme].spriteSrc;

    return () => {
      cancelled = true;
    };
  }, [theme, drawActiveFrame]);

  useEffect(() => {
    let cancelled = false;
    let fadeTimer: number | null = null;
    const { totalFrames, baseFps, playbackRate, holdMs, fadeMs } = PRELOADER_CONFIG;
    const durationMs = ((totalFrames - 1) / (baseFps * playbackRate)) * 1000;
    const initialTheme = themeRef.current;

    const finishWithFade = () => {
      if (fadingRef.current || cancelled) return;
      fadingRef.current = true;
      setFading(true);
      fadeTimer = window.setTimeout(() => {
        if (!cancelled) onFinish();
      }, fadeMs);
    };

    const startAnimation = (img: HTMLImageElement, loadedTheme: PreloaderTheme) => {
      spritesRef.current[loadedTheme] = img;
      setReady(true);
      stateRef.current = { phase: "forward", phaseStart: performance.now() };
      drawActiveFrame(0);

      const tick = (now: number) => {
        if (cancelled || fadingRef.current) return;
        const st = stateRef.current;
        const elapsed = now - st.phaseStart;

        if (st.phase === "forward") {
          const p = Math.min(1, elapsed / durationMs);
          drawActiveFrame(p * (totalFrames - 1));
          if (p >= 1) {
            st.phase = "reverse";
            st.phaseStart = now;
          }
        } else if (st.phase === "reverse") {
          const p = Math.min(1, elapsed / durationMs);
          drawActiveFrame((1 - p) * (totalFrames - 1));
          if (p >= 1) {
            st.phase = "hold";
            st.phaseStart = now;
            drawActiveFrame(0);
          }
        } else {
          drawActiveFrame(0);
          if (elapsed >= holdMs) {
            finishWithFade();
            return;
          }
        }

        rafRef.current = requestAnimationFrame(tick);
      };

      rafRef.current = requestAnimationFrame(tick);
    };

    const existing = spritesRef.current[initialTheme];
    if (existing) {
      startAnimation(existing, initialTheme);
    } else {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.decoding = "async";
      let triedFallback = false;
      img.onload = () => {
        if (cancelled) return;
        startAnimation(img, initialTheme);
      };
      img.onerror = () => {
        if (!triedFallback && PRELOADER_THEMES[initialTheme].fallbackSrc !== PRELOADER_THEMES[initialTheme].spriteSrc) {
          triedFallback = true;
          img.src = PRELOADER_THEMES[initialTheme].fallbackSrc;
          return;
        }
        finishWithFade();
      };
      img.src = PRELOADER_THEMES[initialTheme].spriteSrc;
    }

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafRef.current);
      if (fadeTimer !== null) window.clearTimeout(fadeTimer);
    };
  }, [drawActiveFrame, onFinish]);

  const activeConfig = PRELOADER_THEMES[theme];

  return (
    <div
      className="fixed inset-0 z-[99999] w-screen h-[100dvh] overflow-hidden flex items-center justify-center select-none transition-opacity duration-400"
      style={{
        backgroundColor: activeConfig.bg,
        opacity: fading ? 0 : 1,
        pointerEvents: fading ? "none" : "auto",
      }}
      aria-busy="true"
      aria-label="Loading StudE"
    >
      <canvas
        ref={canvasRef}
        width={PRELOADER_CONFIG.frameWidth}
        height={PRELOADER_CONFIG.frameHeight}
        className="block shrink-0"
        style={{
          width: `${PRELOADER_CONFIG.displayWidth}px`,
          height: `${PRELOADER_CONFIG.displayHeight}px`,
          opacity: ready ? 1 : 0,
        }}
      />
    </div>
  );
}
