export type PreloaderTheme = "light" | "dark";

export const PRELOADER_CONFIG = {
  cols: 8,
  frameWidth: 960,
  frameHeight: 540,
  displayWidth: 240,
  displayHeight: 135,
  totalFrames: 51, // 1.70s @ 30fps
  baseFps: 30,
  playbackRate: 1.5, // Plays at exact 1.5x speed (45 fps effective)
  holdMs: 800, // 0.8s pause on final reversed frame (frame 0)
  fadeMs: 420,
} as const;

const PRELOADER_CDN_BASE = "https://cdn.jsdelivr.net/gh/codingwithom/dist@main/";

export const PRELOADER_THEMES: Record<
  PreloaderTheme,
  {
    label: string;
    spriteSrc: string;
    fallbackSrc: string;
    bg: string;
  }
> = {
  light: {
    label: "Light",
    spriteSrc: "./preloader/frames.webp",
    fallbackSrc: `${PRELOADER_CDN_BASE}preloader/frames.webp`,
    bg: "#FBFBFB",
  },
  dark: {
    label: "Dark",
    spriteSrc: "./preloader/frames-dark.webp",
    fallbackSrc: `${PRELOADER_CDN_BASE}preloader/frames-dark.webp`,
    bg: "#000000",
  },
};

export function getInitialPreloaderTheme(): PreloaderTheme {
  if (typeof document !== "undefined") {
    if (document.documentElement.classList.contains("dark")) return "dark";
    if (document.documentElement.classList.contains("light")) return "light";
  }
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  return "light";
}

export function subscribeSystemPreloaderTheme(
  onChange: (theme: PreloaderTheme) => void
): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  const handler = (event: MediaQueryListEvent) => {
    try {
      if (localStorage.getItem("jee_theme_explicit") === "true") return;
    } catch {}
    onChange(event.matches ? "dark" : "light");
  };
  if (typeof mq.addEventListener === "function") {
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }
  mq.addListener(handler);
  return () => mq.removeListener(handler);
}

export function clearPreloaderBootStyle(): void {
  if (typeof document === "undefined") return;
  document.documentElement.classList.remove("preloader-dark-boot");
}

export function drawPreloaderFrame(
  canvas: HTMLCanvasElement | null,
  img: HTMLImageElement | null,
  frameIdx: number,
  bg: string
): void {
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (!img) return;

  const { cols, frameWidth, frameHeight, totalFrames } = PRELOADER_CONFIG;
  const clamped = Math.max(0, Math.min(totalFrames - 1, Math.round(frameIdx)));
  const col = clamped % cols;
  const row = Math.floor(clamped / cols);

  ctx.drawImage(
    img,
    col * frameWidth,
    row * frameHeight,
    frameWidth,
    frameHeight,
    0,
    0,
    canvas.width,
    canvas.height
  );
}
