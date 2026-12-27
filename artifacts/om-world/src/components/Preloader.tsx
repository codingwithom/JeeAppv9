import { useCallback, useEffect, useRef, useState } from "react";
import {
  clearPreloaderBootStyle,
  drawPreloaderFrame,
  getSystemPreloaderTheme,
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
  const [theme, setTheme] = useState<PreloaderTheme>(() => getSystemPreloaderTheme());
  const themeRef = useRef<PreloaderTheme>(theme);
  themeRef.current = theme;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const spritesRef = useRef<Partial<Record<PreloaderTheme, HTMLImageElement>>>({});
  const rafRef = useRef<number>(0);
  const fadingRef = useRef(false);
  const onlineRef = useRef(typeof navigator !== "undefined" ? navigator.onLine : true);
  const currentFrameRef = useRef(0);

  const [ready, setReady] = useState(false);
  const [fading, setFading] = useState(false);
  const [waitingOffline, setWaitingOffline] = useState(!onlineRef.current);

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
    const onOnline = () => {
      onlineRef.current = true;
      setWaitingOffline(false);
    };
    const onOffline = () => {
      onlineRef.current = false;
      setWaitingOffline(true);
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  // Ensure the sprite for the active system theme is loaded (supports live system theme changes)
  useEffect(() => {
    if (spritesRef.current[theme]) {
      drawActiveFrame(currentFrameRef.current);
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      if (cancelled) return;
      spritesRef.current[theme] = img;
      if (themeRef.current === theme) {
        drawActiveFrame(currentFrameRef.current);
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
            if (onlineRef.current) {
              // Connected -> finish once and fade cleanly into the app
              finishWithFade();
              return;
            }
            // Offline / unstable -> loop smoothly until connection returns
            setWaitingOffline(true);
            st.phase = "forward";
            st.phaseStart = now;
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
      img.decoding = "async";
      img.onload = () => {
        if (cancelled) return;
        startAnimation(img, initialTheme);
      };
      // If sprite fails to load (e.g., cold offline start), still open the app when online
      img.onerror = () => {
        if (onlineRef.current) {
          finishWithFade();
        } else {
          setWaitingOffline(true);
        }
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
  const isDark = theme === "dark";

  return (
    <div
      className="fixed inset-0 z-[9999] w-screen h-[100dvh] overflow-hidden flex items-center justify-center select-none transition-opacity duration-400"
      style={{
        backgroundColor: activeConfig.bg,
        opacity: fading ? 0 : 1,
        pointerEvents: fading ? "none" : "auto",
      }}
      aria-busy="true"
      aria-label="Loading OM World"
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

      {waitingOffline && (
        <div
          className={`fixed bottom-8 left-1/2 -translate-x-1/2 px-4 py-1.5 rounded-full backdrop-blur-md text-white text-xs font-medium flex items-center gap-2 shadow-lg ${
            isDark ? "bg-zinc-900/90 border border-white/15" : "bg-black/75"
          }`}
        >
          <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse" />
          Waiting for internet connection...
        </div>
      )}
    </div>
  );
}
