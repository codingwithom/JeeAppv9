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

export const PRELOADER_THEMES: Record<
  PreloaderTheme,
  {
    label: string;
    spriteSrc: string;
    bg: string;
  }
> = {
  light: {
    label: "Light",
    spriteSrc: "/preloader/frames.webp",
    bg: "#FBFBFB",
  },
  dark: {
    label: "Dark",
    spriteSrc: "/preloader/frames-dark.webp",
    bg: "#000000",
  },
};

export function getSystemPrefersDark(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function getSystemPreloaderTheme(): PreloaderTheme {
  return getSystemPrefersDark() ? "dark" : "light";
}

export function subscribeSystemPreloaderTheme(
  onChange: (theme: PreloaderTheme) => void
): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  const handler = (event: MediaQueryListEvent) => {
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
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute("content", "#E8ECE7");
  }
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
