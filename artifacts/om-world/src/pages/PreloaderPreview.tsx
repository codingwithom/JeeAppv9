import { useCallback, useEffect, useRef, useState } from "react";
import { Monitor, Moon, RotateCcw, Sun } from "lucide-react";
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
type ThemeMode = "auto" | PreloaderTheme;

export default function PreloaderPreview() {
  const [systemTheme, setSystemTheme] = useState<PreloaderTheme>(() =>
    getSystemPreloaderTheme()
  );
  const [mode, setMode] = useState<ThemeMode>("auto");

  const activeTheme: PreloaderTheme = mode === "auto" ? systemTheme : mode;
  const activeThemeRef = useRef<PreloaderTheme>(activeTheme);
  activeThemeRef.current = activeTheme;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const spritesRef = useRef<Partial<Record<PreloaderTheme, HTMLImageElement>>>({});
  const rafRef = useRef<number>(0);
  const currentFrameRef = useRef(0);

  const [loadedThemes, setLoadedThemes] = useState<Record<PreloaderTheme, boolean>>({
    light: false,
    dark: false,
  });
  const [phase, setPhase] = useState<Phase>("forward");
  const [cycle, setCycle] = useState(1);

  const stateRef = useRef<{
    phase: Phase;
    phaseStart: number;
    cycle: number;
  }>({
    phase: "forward",
    phaseStart: 0,
    cycle: 1,
  });

  const drawCurrent = useCallback((frameIdx: number) => {
    currentFrameRef.current = frameIdx;
    const theme = activeThemeRef.current;
    const img = spritesRef.current[theme] ?? null;
    drawPreloaderFrame(canvasRef.current, img, frameIdx, PRELOADER_THEMES[theme].bg);
  }, []);

  const restartLoop = useCallback(() => {
    stateRef.current = {
      phase: "forward",
      phaseStart: performance.now(),
      cycle: 1,
    };
    setPhase("forward");
    setCycle(1);
    drawCurrent(0);
  }, [drawCurrent]);

  const toggleLightDark = useCallback(() => {
    setMode((prev) => {
      const current = prev === "auto" ? systemTheme : prev;
      return current === "dark" ? "light" : "dark";
    });
  }, [systemTheme]);

  // Listen to device/system dark mode changes
  useEffect(() => {
    clearPreloaderBootStyle();
    return subscribeSystemPreloaderTheme(setSystemTheme);
  }, []);

  // Preload both Light and Dark sprite sheets so switching options is instant
  useEffect(() => {
    let cancelled = false;
    const themes: PreloaderTheme[] = ["light", "dark"];

    themes.forEach((t) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        if (cancelled) return;
        spritesRef.current[t] = img;
        setLoadedThemes((prev) => ({ ...prev, [t]: true }));
        if (activeThemeRef.current === t) {
          drawCurrent(currentFrameRef.current);
        }
      };
      img.src = PRELOADER_THEMES[t].spriteSrc;
    });

    return () => {
      cancelled = true;
    };
  }, [drawCurrent]);

  // Redraw immediately when activeTheme changes
  useEffect(() => {
    drawCurrent(currentFrameRef.current);
  }, [activeTheme, drawCurrent]);

  // Keep animation loop running identically for both Light and Dark modes
  useEffect(() => {
    let cancelled = false;
    const { totalFrames, baseFps, playbackRate, holdMs } = PRELOADER_CONFIG;
    const durationMs = ((totalFrames - 1) / (baseFps * playbackRate)) * 1000;

    stateRef.current = {
      phase: "forward",
      phaseStart: performance.now(),
      cycle: 1,
    };

    const tick = (now: number) => {
      if (cancelled) return;
      const st = stateRef.current;
      const elapsed = now - st.phaseStart;

      if (st.phase === "forward") {
        const progress = Math.min(1, elapsed / durationMs);
        drawCurrent(progress * (totalFrames - 1));
        if (progress >= 1) {
          // Immediately switch to reverse with ZERO delay and ZERO flicker
          st.phase = "reverse";
          st.phaseStart = now;
          setPhase("reverse");
        }
      } else if (st.phase === "reverse") {
        const progress = Math.min(1, elapsed / durationMs);
        drawCurrent((1 - progress) * (totalFrames - 1));
        if (progress >= 1) {
          // Hold final reversed frame (frame 0) for 0.8s
          st.phase = "hold";
          st.phaseStart = now;
          setPhase("hold");
          drawCurrent(0);
        }
      } else {
        drawCurrent(0);
        if (elapsed >= holdMs) {
          st.phase = "forward";
          st.phaseStart = now;
          st.cycle += 1;
          setPhase("forward");
          setCycle(st.cycle);
        }
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafRef.current);
    };
  }, [drawCurrent]);

  const ready = loadedThemes[activeTheme];
  const isDark = activeTheme === "dark";
  const activeBg = PRELOADER_THEMES[activeTheme].bg;

  const phaseLabel: Record<Phase, string> = {
    forward: "Forward (1.5×)",
    reverse: "Reverse (1.5×)",
    hold: "Holding last frame (0.8s)",
  };

  return (
    <div
      className="fixed inset-0 w-screen h-[100dvh] overflow-hidden flex items-center justify-center select-none transition-colors duration-200"
      style={{ backgroundColor: activeBg }}
    >
      {/* Top-right quick Dark / Light toggle button */}
      <button
        type="button"
        onClick={toggleLightDark}
        aria-label={isDark ? "Switch to Light mode" : "Switch to Dark mode"}
        className={`fixed top-4 right-4 z-30 inline-flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-semibold shadow-lg backdrop-blur-md transition cursor-pointer ${
          isDark
            ? "bg-zinc-900/90 text-white border border-white/15 hover:bg-zinc-800"
            : "bg-black/80 text-white hover:bg-black"
        }`}
      >
        {isDark ? <Sun className="h-3.5 w-3.5 text-amber-300" /> : <Moon className="h-3.5 w-3.5 text-sky-300" />}
        <span>{isDark ? "Switch to Light" : "Switch to Dark"}</span>
      </button>

      {/* Pure Canvas renderer — fixed compact size across PC & all devices */}
      <canvas
        ref={canvasRef}
        width={PRELOADER_CONFIG.frameWidth}
        height={PRELOADER_CONFIG.frameHeight}
        aria-label={`OM World Preloader (${PRELOADER_THEMES[activeTheme].label} mode)`}
        className="block shrink-0"
        style={{
          width: `${PRELOADER_CONFIG.displayWidth}px`,
          height: `${PRELOADER_CONFIG.displayHeight}px`,
          opacity: ready ? 1 : 0,
        }}
      />

      {/* Preview status & Light / Dark / Auto controls */}
      <div
        className={`fixed bottom-5 left-1/2 -translate-x-1/2 z-30 flex flex-wrap items-center justify-center gap-2 sm:gap-2.5 px-3.5 sm:px-4 py-2 rounded-2xl sm:rounded-full backdrop-blur-md text-white text-[11px] sm:text-xs shadow-xl max-w-[94vw] ${
          isDark ? "bg-zinc-900/90 border border-white/15" : "bg-black/75"
        }`}
      >
        <span className="flex items-center gap-2 shrink-0">
          <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
          <span className="font-medium whitespace-nowrap">
            {ready ? phaseLabel[phase] : "Loading frames..."}
          </span>
        </span>

        <span className="font-mono text-white/70 whitespace-nowrap">Loop #{cycle}</span>

        {/* Theme switcher: Auto (System), Light, Dark */}
        <div
          className="inline-flex items-center rounded-full bg-white/10 p-0.5 shrink-0"
          role="group"
          aria-label="Preloader theme mode"
        >
          <button
            type="button"
            onClick={() => setMode("auto")}
            aria-pressed={mode === "auto"}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-semibold transition cursor-pointer whitespace-nowrap ${
              mode === "auto"
                ? "bg-white text-black shadow-sm"
                : "text-white/80 hover:text-white"
            }`}
          >
            <Monitor className="h-3 w-3" />
            <span>Auto ({systemTheme === "dark" ? "Dark" : "Light"})</span>
          </button>
          <button
            type="button"
            onClick={() => setMode("light")}
            aria-pressed={mode === "light"}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-semibold transition cursor-pointer ${
              mode === "light"
                ? "bg-white text-black shadow-sm"
                : "text-white/80 hover:text-white"
            }`}
          >
            <Sun className="h-3 w-3" />
            <span>Light</span>
          </button>
          <button
            type="button"
            onClick={() => setMode("dark")}
            aria-pressed={mode === "dark"}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-semibold transition cursor-pointer ${
              mode === "dark"
                ? "bg-white text-black shadow-sm"
                : "text-white/80 hover:text-white"
            }`}
          >
            <Moon className="h-3 w-3" />
            <span>Dark</span>
          </button>
        </div>

        <button
          type="button"
          onClick={restartLoop}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white text-black font-semibold hover:bg-white/90 transition cursor-pointer shrink-0"
        >
          <RotateCcw className="h-3 w-3" />
          <span>Restart</span>
        </button>

        <a
          href="/"
          className="px-2.5 py-1 rounded-full bg-white/15 text-white font-semibold hover:bg-white/25 transition shrink-0"
        >
          Open App
        </a>
      </div>
    </div>
  );
}
