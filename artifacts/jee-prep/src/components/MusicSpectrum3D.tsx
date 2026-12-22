import { useEffect, useRef } from "react";

export type SongMood = "calm" | "party" | "sad" | "hindi" | "english";

interface TrackMeta {
  title?: string;
  artist?: string;
  tags?: string[];
  description?: string;
}

interface MusicSpectrum3DProps {
  isPlaying: boolean;
  analyserNode?: AnalyserNode | null;
  hasLiveAnalyser?: boolean;
  volume?: number;
  isMuted?: boolean;
  backgroundHint?: string;
  trackMeta?: TrackMeta | null;
  progress?: number;
  duration?: number;
  className?: string;
}

interface RGB {
  r: number;
  g: number;
  b: number;
}

interface MoodConfig {
  hue: number;
  hueSpread: number;
  shiftOnBeat: number;
  saturation: number;
  bpm: number;
  drive: number;
  kickPattern: number[];
  snarePattern: number[];
  hatPattern: number[];
  melodySpeed: number;
  swing: number;
}

const MOOD_CONFIGS: Record<SongMood, MoodConfig> = {
  english: {
    hue: 192,
    hueSpread: 28,
    shiftOnBeat: 22,
    saturation: 0.94,
    bpm: 116,
    drive: 1.08,
    kickPattern:  [1.0, 0.0, 0.18, 0.45, 0.96, 0.0, 0.34, 0.12],
    snarePattern: [0.0, 0.0, 0.96, 0.16, 0.0, 0.24, 1.0, 0.32],
    hatPattern:   [0.74, 0.28, 0.64, 0.36, 0.8, 0.3, 0.72, 0.46, 0.74, 0.28, 0.66, 0.38, 0.86, 0.36, 0.76, 0.52],
    melodySpeed: 1.25,
    swing: 0.07,
  },
  calm: {
    hue: 168,
    hueSpread: 24,
    shiftOnBeat: 12,
    saturation: 0.8,
    bpm: 74,
    drive: 0.84,
    kickPattern:  [0.72, 0.0, 0.0, 0.12, 0.52, 0.0, 0.0, 0.0],
    snarePattern: [0.0, 0.0, 0.44, 0.0, 0.0, 0.0, 0.48, 0.0],
    hatPattern:   [0.34, 0.06, 0.26, 0.06, 0.36, 0.06, 0.26, 0.12, 0.34, 0.06, 0.28, 0.08, 0.38, 0.08, 0.28, 0.1],
    melodySpeed: 0.75,
    swing: 0.04,
  },
  party: {
    hue: 312,
    hueSpread: 48,
    shiftOnBeat: 34,
    saturation: 0.98,
    bpm: 128,
    drive: 1.22,
    kickPattern:  [1.0, 0.2, 0.96, 0.26, 1.0, 0.18, 0.96, 0.58],
    snarePattern: [0.0, 0.14, 1.0, 0.32, 0.0, 0.28, 1.0, 0.46],
    hatPattern:   [0.78, 0.42, 0.98, 0.5, 0.8, 0.44, 0.98, 0.58, 0.78, 0.42, 0.98, 0.52, 0.86, 0.54, 1.0, 0.7],
    melodySpeed: 1.55,
    swing: 0.05,
  },
  sad: {
    hue: 222,
    hueSpread: 22,
    shiftOnBeat: 12,
    saturation: 0.84,
    bpm: 78,
    drive: 0.86,
    kickPattern:  [0.84, 0.0, 0.0, 0.26, 0.66, 0.0, 0.0, 0.0],
    snarePattern: [0.0, 0.0, 0.6, 0.0, 0.0, 0.0, 0.66, 0.14],
    hatPattern:   [0.38, 0.12, 0.34, 0.1, 0.4, 0.14, 0.32, 0.16, 0.38, 0.12, 0.34, 0.12, 0.44, 0.16, 0.36, 0.2],
    melodySpeed: 0.82,
    swing: 0.06,
  },
  hindi: {
    hue: 28,
    hueSpread: 36,
    shiftOnBeat: 24,
    saturation: 0.94,
    bpm: 104,
    drive: 1.1,
    kickPattern:  [1.0, 0.0, 0.26, 0.62, 0.94, 0.0, 0.46, 0.24],
    snarePattern: [0.0, 0.24, 0.88, 0.0, 0.32, 0.0, 0.96, 0.4],
    hatPattern:   [0.68, 0.34, 0.56, 0.48, 0.74, 0.3, 0.62, 0.44, 0.68, 0.36, 0.58, 0.5, 0.8, 0.38, 0.66, 0.52],
    melodySpeed: 1.16,
    swing: 0.12,
  },
};

const TAILWIND_HUES: Record<string, number> = {
  violet: 262, purple: 274, indigo: 238, blue: 217, sky: 199,
  cyan: 188, teal: 173, emerald: 158, green: 142, lime: 84,
  yellow: 48, amber: 38, orange: 26, red: 0, rose: 348, pink: 330,
};

function hexToHslSimple(hex: string): { h: number; l: number } | null {
  const m = hex.match(/#([0-9a-f]{6})/i);
  if (!m) return null;
  const r = parseInt(m[1].slice(0, 2), 16) / 255;
  const g = parseInt(m[1].slice(2, 4), 16) / 255;
  const b = parseInt(m[1].slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;
  if (d === 0) return { h: 0, l };
  let h = 0;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (max === g) h = ((b - r) / d + 2) * 60;
  else h = ((r - g) / d + 4) * 60;
  return { h, l };
}

function parseBackgroundTheme(hint: string): { isLight: boolean; hue: number | null } {
  // Support direct custom hex colors from the RGB Color Wheel picker
  const hexParsed = hexToHslSimple(hint);
  if (hexParsed) {
    return { isLight: hexParsed.l >= 0.56, hue: hexParsed.h };
  }

  const shades = (hint.match(/-(100|200|300|400|500|600|700|800|900)\b/g) || []).map((s) =>
    Number(s.slice(1)),
  );
  const isLight = shades.length > 0 ? shades.reduce((a, b) => a + b, 0) / shades.length <= 420 : false;

  const lower = hint.toLowerCase();
  const matchedHues: number[] = [];
  for (const [name, hue] of Object.entries(TAILWIND_HUES)) {
    if (lower.includes(`-${name}-`)) matchedHues.push(hue);
  }
  if (matchedHues.length === 0) return { isLight, hue: null };
  let sx = 0, sy = 0;
  for (const h of matchedHues) {
    const rad = (h * Math.PI) / 180;
    sx += Math.cos(rad);
    sy += Math.sin(rad);
  }
  return { isLight, hue: ((Math.atan2(sy, sx) * 180) / Math.PI + 360) % 360 };
}

function hueDistance(a: number, b: number): number {
  return Math.abs((((a - b) % 360) + 540) % 360 - 180);
}

// Exact VIBGYOR spectrum hue order (no abrupt pink -> blue jumps)
const VIBGYOR_HUES = [275, 245, 212, 140, 52, 28, 4]; // V -> I -> B -> G -> Y -> O -> R
const MOOD_VIBGYOR_INDEX: Record<SongMood, number> = {
  sad: 0.2,     // Violet -> Indigo
  english: 2.0, // Blue
  calm: 3.0,    // Green / Emerald
  hindi: 4.8,   // Yellow -> Orange
  party: 5.8,   // Orange -> Red
};

/**
 * Samples a hue continuously along VIBGYOR order (V -> I -> B -> G -> Y -> O -> R)
 * wrapping smoothly back around with zero sudden jumps.
 */
function sampleVibgyorHue(pos: number): number {
  const n = VIBGYOR_HUES.length;
  const wrapped = ((pos % n) + n) % n;
  const i0 = Math.floor(wrapped);
  const i1 = (i0 + 1) % n;
  const frac = wrapped - i0;
  const h0 = VIBGYOR_HUES[i0];
  const h1 = VIBGYOR_HUES[i1];
  // Interpolate monotonically downward in hue (V->I->B->G->Y->O->R), wrapping R->V cleanly
  let diff = h1 - h0;
  if (i0 === n - 1) {
    // Red (4) -> Violet (275) goes smoothly through magenta (350->275)
    diff = -((h0 + 360 - h1) % 360);
  }
  return ((h0 + diff * frac) % 360 + 360) % 360;
}

/**
 * Advances a VIBGYOR index forward smoothly if the sampled hue gets too close
 * to the playlist background hue so dots stay readable and stay in VIBGYOR order.
 */
function harmonizeVibgyorIndex(
  vibIdx: number,
  bgHue: number | null,
  isLight: boolean,
): number {
  if (bgHue === null) return sampleVibgyorHue(vibIdx);
  let candidate = sampleVibgyorHue(vibIdx);
  const minSep = isLight ? 72 : 60; // Always keep spectrum distinct from playlist background
  if (hueDistance(candidate, bgHue) >= minSep) return candidate;
  // Step forward strictly along VIBGYOR until we reach a clear harmonious neighbor
  for (let step = 0.25; step <= 3.5; step += 0.25) {
    const next = sampleVibgyorHue(vibIdx + step);
    if (hueDistance(next, bgHue) >= minSep) return next;
  }
  return candidate;
}

function hslToRgb(h: number, s: number, l: number): RGB {
  const hn = (((h % 360) + 360) % 360) / 360;
  if (s === 0) {
    const v = Math.round(l * 255);
    return { r: v, g: v, b: v };
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return {
    r: Math.round(hue2rgb(hn + 1 / 3) * 255),
    g: Math.round(hue2rgb(hn) * 255),
    b: Math.round(hue2rgb(hn - 1 / 3) * 255),
  };
}

function rgba(c: RGB, a: number): string {
  return `rgba(${c.r},${c.g},${c.b},${a.toFixed(3)})`;
}

function classifyMoodFromMeta(meta?: TrackMeta | null): SongMood {
  if (!meta) return "english";
  const text = `${meta.title || ""} ${meta.artist || ""} ${(meta.tags || []).join(" ")} ${meta.description || ""}`.toLowerCase();
  if (/mantra|bhajan|aarti|meditat|spiritual|\bom\b|flute|bansuri|relax|calm|sleep|study|lofi|lo-fi|ambient|rain|nature|piano|healing|chakra|zen|peace|soft|chill|instrumental|krishna|shiva|hanuman|gayatri|sufi/.test(text)) return "calm";
  if (/party|edm|dance|club|\bdj\b|remix|phonk|trap|bass boost|drop|workout|gym|hype|festival|rave|electro|house|techno|dubstep|banger|mashup/.test(text)) return "party";
  if (/sad|heartbreak|broken|alone|cry|tears|dard|bewafa|tanhai|judai|yaad|alvida|hurt|miss you|depress|emotional|lonely|pain|grief|sorry|goodbye|slowed|reverb/.test(text)) return "sad";
  if (/[\u0900-\u097F]/.test(text) || /hindi|bollywood|punjabi|desi|ghazal|qawwali|arijit|shreya|neha kakkar|atif|kishore|lata|rafi|\bkk\b|jubin|vishal|pritam|rahman|t-series|zeemusic|diljit|ap dhillon|badshah|honey singh|bhojpuri|marathi|tamil|telugu/.test(text)) return "hindi";
  return "english";
}

function hash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/**
 * Halftone LED Dot-Matrix Audio Spectrum (styled after reference dot-matrix display).
 * - Volume scales amplitude directly: volume UP = taller spikes, volume DOWN = lower,
 *   volume 0 / mute / pause / stop = completely flat & still.
 * - Beats drive crisp up-down-up-down bounces across bass, mid, and high-pitch spike clusters.
 * - Song fade-outs gently lower every dot and peak spike all the way down to zero
 *   (both from real FFT decay and an outro fade envelope when `duration` is known).
 * - Color automatically harmonizes with both the music mood/pitch and playlist background theme.
 */
export function MusicSpectrum3D({
  isPlaying,
  analyserNode,
  hasLiveAnalyser = false,
  volume = 1,
  isMuted = false,
  backgroundHint = "",
  trackMeta = null,
  progress = 0,
  duration = 0,
  className = "",
}: MusicSpectrum3DProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const isPlayingRef = useRef(isPlaying);
  const analyserRef = useRef<AnalyserNode | null>(analyserNode ?? null);
  const hasLiveAnalyserRef = useRef(hasLiveAnalyser);
  const volumeRef = useRef(volume);
  const isMutedRef = useRef(isMuted);
  const progressRef = useRef(progress);
  const durationRef = useRef(duration);
  const bgThemeRef = useRef(parseBackgroundTheme(backgroundHint));
  const metaMoodRef = useRef<SongMood>(classifyMoodFromMeta(trackMeta));

  const clockSyncRef = useRef({ lastProgress: progress, lastPerf: performance.now() });
  if (Math.abs(progress - clockSyncRef.current.lastProgress) > 0.001) {
    clockSyncRef.current.lastProgress = progress;
    clockSyncRef.current.lastPerf = performance.now();
  }

  isPlayingRef.current = isPlaying;
  analyserRef.current = analyserNode ?? null;
  hasLiveAnalyserRef.current = hasLiveAnalyser;
  volumeRef.current = volume;
  isMutedRef.current = isMuted;
  progressRef.current = progress;
  durationRef.current = duration;

  const metaKey = `${trackMeta?.title || ""}|${trackMeta?.artist || ""}|${(trackMeta?.tags || []).join(",")}`;

  useEffect(() => {
    bgThemeRef.current = parseBackgroundTheme(backgroundHint);
    metaMoodRef.current = classifyMoodFromMeta(trackMeta);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backgroundHint, metaKey]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const MAX_COLS = 132;
    const MIN_FREQ = 28;
    const MAX_FREQ = 15500;
    let colCount = 64;
    let rowCount = 18;
    let cellSize = 8;
    let cssW = 480;
    let cssH = 112;

    const binStart = new Int32Array(MAX_COLS);
    const binEnd = new Int32Array(MAX_COLS);
    const tiltGain = new Float32Array(MAX_COLS);
    let lastBinCount = 0;
    let lastSampleRate = 0;

    const rebuildLogMap = (freqBinCount: number, sampleRate: number) => {
      if (freqBinCount <= 0 || sampleRate <= 0) return;
      lastBinCount = freqBinCount;
      lastSampleRate = sampleRate;
      const nyquist = sampleRate / 2;
      const safeMax = Math.min(MAX_FREQ, nyquist * 0.94);
      const logMin = Math.log10(MIN_FREQ);
      const logMax = Math.log10(safeMax);

      for (let i = 0; i < colCount; i++) {
        const t0 = i / colCount;
        const t1 = (i + 1) / colCount;
        const f0 = Math.pow(10, logMin + t0 * (logMax - logMin));
        const f1 = Math.pow(10, logMin + t1 * (logMax - logMin));
        const b0 = Math.max(0, Math.min(freqBinCount - 1, Math.floor((f0 / nyquist) * freqBinCount)));
        const b1 = Math.max(b0, Math.min(freqBinCount - 1, Math.ceil((f1 / nyquist) * freqBinCount)));
        binStart[i] = b0;
        binEnd[i] = b1;
        tiltGain[i] = 0.85 + Math.pow(t0, 0.7) * 1.3;
      }
    };

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      cssW = Math.max(parent.clientWidth, 1);
      cssH = Math.max(parent.clientHeight, 1);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const targetCell = cssW < 420 ? 6.5 : cssW < 900 ? 7.5 : 8.5;
      colCount = Math.max(32, Math.min(MAX_COLS, Math.floor(cssW / targetCell)));
      cellSize = cssW / colCount;
      rowCount = Math.max(10, Math.min(24, Math.floor((cssH - 4) / (cellSize * 0.94))));

      if (lastBinCount > 0 && lastSampleRate > 0) {
        rebuildLogMap(lastBinCount, lastSampleRate);
      }
    };

    resize();
    const ro = new ResizeObserver(resize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);
    window.addEventListener("resize", resize);

    const colValues = new Float32Array(MAX_COLS).fill(0);
    const targetCols = new Float32Array(MAX_COLS).fill(0);
    const peakSpikes = new Float32Array(MAX_COLS).fill(0);
    const peakVel = new Float32Array(MAX_COLS).fill(0);

    let freqData: Uint8Array<ArrayBuffer> | null = null;
    let timeData: Uint8Array<ArrayBuffer> | null = null;

    let avgBass = 0.14;
    let prevBass = 0;
    let avgEnergy = 0.18;
    let beatPulse = 0;
    let pitchShift = 0;
    let colorShift = 0;
    let vibCursor = MOOD_VIBGYOR_INDEX[metaMoodRef.current]; // Continuous VIBGYOR position
    let floorGlow = 0;
    let prevColCount = colCount;
    let detectedMood: SongMood = metaMoodRef.current;
    let lastMoodCheck = 0;
    let lastFrameMs = performance.now();
    const startMs = lastFrameMs;
    let freePlayTime = 0;
    let chordPhase = 0;
    let rafId = 0;

    const draw = (nowMs: number) => {
      rafId = requestAnimationFrame(draw);
      const dt = Math.min(0.05, Math.max(0.004, (nowMs - lastFrameMs) / 1000));
      lastFrameMs = nowMs;
      const elapsed = (nowMs - startMs) / 1000;

      const playing = isPlayingRef.current;
      const analyser = analyserRef.current;
      const useLiveAnalyser = Boolean(hasLiveAnalyserRef.current && analyser);
      const effectiveVol = isMutedRef.current ? 0 : Math.max(0, Math.min(1, volumeRef.current));
      const isAudible = playing && effectiveVol > 0.005;
      const { isLight: isLightBg, hue: bgHue } = bgThemeRef.current;
      const cols = colCount;
      const rows = rowCount;

      if (cols !== prevColCount) {
        prevColCount = cols;
        if (analyser) {
          rebuildLogMap(analyser.frequencyBinCount, analyser.context.sampleRate);
        }
      }

      // Compute smooth outro fade-out multiplier during the last 6 seconds of a song
      const sinceSync = Math.min(0.55, (nowMs - clockSyncRef.current.lastPerf) / 1000);
      const songPos = progressRef.current > 0 ? clockSyncRef.current.lastProgress + sinceSync : 0;
      const songDur = durationRef.current;
      let outroFade = 1;
      if (songDur > 12 && songPos > 0) {
        const remaining = songDur - songPos;
        if (remaining <= 0) outroFade = 0;
        else if (remaining < 6) outroFade = Math.max(0, Math.pow(remaining / 6, 1.15));
      }

      // Combined strict volume * outro fade envelope
      const masterAmp = isAudible ? Math.pow(effectiveVol, 0.72) * outroFade : 0;

      let hasLiveAudio = false;
      let bassLevel = 0;
      let midLevel = 0;
      let trebleLevel = 0;
      let totalEnergy = 0;
      let transientBoost = 0;
      let spectralCentroid = 0.42;

      // ── 1. Real Web Audio FFT Analysis ────────────────────────────────────
      if (isAudible && useLiveAnalyser && analyser) {
        if (!freqData || freqData.length !== analyser.frequencyBinCount) {
          freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
          timeData = new Uint8Array(new ArrayBuffer(analyser.fftSize));
          rebuildLogMap(analyser.frequencyBinCount, analyser.context.sampleRate);
        } else if (lastBinCount !== analyser.frequencyBinCount || lastSampleRate !== analyser.context.sampleRate) {
          rebuildLogMap(analyser.frequencyBinCount, analyser.context.sampleRate);
        }

        analyser.getByteFrequencyData(freqData);

        if (timeData) {
          analyser.getByteTimeDomainData(timeData);
          let sumSq = 0;
          let peakAbs = 0;
          for (let i = 0; i < timeData.length; i++) {
            const v = (timeData[i] - 128) / 128;
            sumSq += v * v;
            const a = Math.abs(v);
            if (a > peakAbs) peakAbs = a;
          }
          const rms = Math.sqrt(sumSq / timeData.length);
          const crest = rms > 0.008 ? peakAbs / rms : 1;
          transientBoost = Math.max(0, Math.min(1, (crest - 1.5) * 0.34));
        }

        const len = freqData.length;
        const nyquist = analyser.context.sampleRate / 2;
        const hzToBin = (hz: number) => Math.max(0, Math.min(len - 1, Math.round((hz / nyquist) * len)));
        const bEnd = Math.max(2, hzToBin(140));
        const mEnd = Math.max(bEnd + 4, hzToBin(2800));

        let bSum = 0, mSum = 0, tSum = 0;
        let weightedFreq = 0, magSum = 0;
        for (let k = 0; k < len; k++) {
          const val = freqData[k];
          if (k < bEnd) bSum += val;
          else if (k < mEnd) mSum += val;
          else tSum += val;
          if (val > 5) {
            weightedFreq += val * (k / len);
            magSum += val;
          }
        }

        // True linear amplitude response: fade-outs naturally drop all the way to zero!
        bassLevel = Math.min(1, (bSum / (Math.max(1, bEnd) * 255)) * 1.25);
        midLevel = Math.min(1, (mSum / (Math.max(1, mEnd - bEnd) * 255)) * 1.3);
        trebleLevel = Math.min(1, (tSum / (Math.max(1, len - mEnd) * 255)) * 1.4);
        totalEnergy = bassLevel * 0.45 + midLevel * 0.35 + trebleLevel * 0.2;
        spectralCentroid = magSum > 0 ? Math.min(1, (weightedFreq / magSum) * 2.4) : 0.42;
        hasLiveAudio = true;
      }

      // ── 2. Auto-detect Mood from Audio Energy ─────────────────────────────
      if (isAudible && hasLiveAudio && totalEnergy > 0.04 && elapsed - lastMoodCheck > 1.0) {
        lastMoodCheck = elapsed;
        avgEnergy = avgEnergy * 0.7 + totalEnergy * 0.3;
        let nextMood = metaMoodRef.current;
        if (avgEnergy > 0.46 && bassLevel > 0.48) nextMood = "party";
        else if (avgEnergy < 0.18 && bassLevel < 0.22) {
          nextMood = metaMoodRef.current === "sad" ? "sad" : "calm";
        }
        detectedMood = nextMood;
      } else if (!hasLiveAudio && detectedMood !== metaMoodRef.current) {
        detectedMood = metaMoodRef.current;
      }

      const moodSpec = MOOD_CONFIGS[detectedMood];
      const { hue, hueSpread, shiftOnBeat, saturation, bpm, drive, kickPattern, snarePattern, hatPattern, melodySpeed, swing } = moodSpec;

      // ── 3. Compute Volume-Synced, Beat-Bouncing Targets ───────────────────
      if (masterAmp <= 0.005) {
        targetCols.fill(0, 0, cols);
      } else if (useLiveAnalyser && freqData) {
        // Real FFT follows actual audio loudness directly — fade-outs gracefully drop to 0
        const bassSpike = Math.max(0, bassLevel - avgBass * 1.04);
        const beatLift = Math.min(0.28, bassSpike * 1.6 + transientBoost * 0.16);
        // Gentle boost only for mid-low volume while keeping true silence/fade at 0
        const presence = Math.min(1, totalEnergy * 4.5);

        for (let i = 0; i < cols; i++) {
          const b0 = binStart[i];
          const b1 = binEnd[i];
          let peak = 0;
          let sum = 0;
          let n = 0;
          for (let bin = b0; bin <= b1; bin++) {
            const val = (freqData[bin] || 0) / 255;
            if (val > peak) peak = val;
            sum += val;
            n++;
          }
          const avg = n > 0 ? sum / n : 0;
          const raw = (peak * 0.78 + avg * 0.22) * tiltGain[i];
          if (raw < 0.015) {
            targetCols[i] = 0;
          } else {
            const spiked = (Math.pow(raw, 0.76) * 1.15 + beatLift * (1 - (i / cols) * 0.45)) * presence * outroFade;
            targetCols[i] = Math.min(1, Math.max(0, spiked));
          }
        }
      } else {
        // Cross-origin YouTube fallback: strictly proportional to volume AND outro fade!
        freePlayTime += dt;
        const songT = progressRef.current > 0 ? songPos : freePlayTime;

        const beatPos = (songT * bpm) / 60;
        const measureIdx = Math.floor(beatPos / 4);
        const step8 = Math.floor(beatPos * 2) % 8;
        const step16Raw = beatPos * 4;
        const step16 = Math.floor(step16Raw) % 16;

        const beatFrac8 = (beatPos * 2) % 1;
        const beatFrac16 = step16Raw % 1;
        const swungFrac8 = step8 % 2 === 1 ? Math.max(0, beatFrac8 - swing) : beatFrac8;

        // Snappy up-down-up-down pulse on every beat!
        const beatBounceWave = Math.pow(Math.max(0, Math.sin(beatPos * Math.PI)), 1.6);
        const sectionWave = 0.74 + 0.26 * Math.sin(measureIdx * 0.45 + 0.5);
        const dropBoost = (measureIdx % 8 === 0 || measureIdx % 8 === 4) ? 1.16 : 1.0;
        const energyEnv = Math.min(1.22, sectionWave * dropBoost * drive) * masterAmp;

        const kWeight = kickPattern[step8] * (0.85 + 0.15 * hash(measureIdx * 3.7 + step8));
        const kick = (Math.exp(-swungFrac8 * 4.5) * 0.8 + beatBounceWave * 0.3) * kWeight * energyEnv;

        const sWeight = snarePattern[step8] * (0.84 + 0.16 * hash(measureIdx * 5.1 + step8 * 1.9));
        const snare = Math.exp(-swungFrac8 * 5.8) * sWeight * energyEnv;

        const hWeight = hatPattern[step16] * (0.72 + 0.28 * hash(measureIdx * 7.3 + step16 * 2.1));
        const hat = Math.exp(-beatFrac16 * 8.0) * hWeight * energyEnv;

        chordPhase += dt * melodySpeed;
        const pitchCenter = 0.48 + 0.25 * Math.sin(songT * 0.95 * melodySpeed);
        spectralCentroid = Math.max(0, Math.min(1, pitchCenter + (hat - kick) * 0.22));

        bassLevel = Math.min(1, kick * 0.92);
        midLevel = Math.min(1, snare * 0.68 + (0.36 + 0.34 * Math.abs(Math.sin(beatPos * 0.9))) * energyEnv * 0.55);
        trebleLevel = Math.min(1, hat * 0.8 + snare * 0.3);

        const baseEnv = 0.15 * energyEnv;
        for (let i = 0; i < cols; i++) {
          const f = i / Math.max(1, cols - 1);
          const colWave = 0.62 + 0.38 * Math.sin(i * 1.85 + songT * 4.8);
          const clusterA = Math.pow(Math.abs(Math.sin(f * Math.PI * 5.2 - chordPhase * 0.65 + Math.sin(songT * 0.5))), 4.5);
          const clusterB = Math.pow(Math.abs(Math.sin(f * Math.PI * 9.0 + chordPhase * 0.95)), 6.0);
          const bassPeak = Math.exp(-Math.pow((f - 0.14) / 0.16, 2)) * kick * (0.55 + 0.45 * colWave);
          const midPeak = Math.exp(-Math.pow((f - pitchCenter) / 0.22, 2)) * (snare * 0.72 + clusterA * 0.8 * energyEnv);
          const highPeak = Math.pow(f, 0.72) * (hat * 0.62 + clusterB * 0.76 * energyEnv) * (0.62 + 0.38 * Math.cos(i * 2.3 - songT * 6.0));
          const spike =
            baseEnv * (0.58 + 0.42 * Math.sin(i * 1.15 - songT * 3.0)) +
            bassPeak * 0.96 +
            midPeak * 0.82 +
            highPeak * 0.88 +
            clusterA * 0.46 * energyEnv +
            clusterB * 0.34 * energyEnv;
          targetCols[i] = Math.min(0.98, Math.max(0, spike));
        }
      }

      // ── 4. Beat Onset / Pitch Hue Shift / Floor Glow ──────────────────────
      if (masterAmp > 0.005) {
        const bassRise = bassLevel - prevBass;
        prevBass = bassLevel;
        avgBass = avgBass * 0.88 + bassLevel * 0.12;

        const onset = Math.max(0, (bassLevel - avgBass * 1.05) * 3.8 + bassRise * 2.6);
        const instantPulse = Math.min(1, onset);
        beatPulse = instantPulse > beatPulse ? instantPulse : beatPulse * Math.pow(0.05, dt);

        const targetPitchShift = (spectralCentroid - 0.45) * 42;
        pitchShift += (targetPitchShift - pitchShift) * 0.14;

        const targetShift = beatPulse * shiftOnBeat + pitchShift;
        colorShift += (targetShift - colorShift) * (targetShift > colorShift ? 0.35 : 0.11);

        // Slow, fine, light RGB breathing along VIBGYOR (never harsh or matching playlist background)
        const beatStepSpeed = 0.022 + beatPulse * 0.055 + Math.max(0, totalEnergy - 0.15) * 0.03;
        vibCursor = (vibCursor + dt * beatStepSpeed) % VIBGYOR_HUES.length;

        const targetGlow = Math.min(1, Math.max(beatPulse * masterAmp, (bassLevel * 0.72 + midLevel * 0.38 + trebleLevel * 0.18) * masterAmp));
        floorGlow += (targetGlow - floorGlow) * (targetGlow > floorGlow ? 0.42 : 0.14);
      } else {
        prevBass = 0;
        beatPulse = 0;
        pitchShift += (0 - pitchShift) * 0.18;
        colorShift += (0 - colorShift) * 0.18;
        floorGlow += (0 - floorGlow) * 0.2;
      }

      // ── 5. Light, Fine RGB Palette Distinct from Playlist Background ──────
      const vibBaseIdx = vibCursor + (spectralCentroid - 0.45) * 0.18;
      const baseHue = harmonizeVibgyorIndex(vibBaseIdx, bgHue, isLightBg);
      const sat = isLightBg ? Math.min(0.76, saturation * 0.85) : Math.min(0.80, saturation * 0.88);

      // ── 6. Render Silky Continuous Sub-Row Halftone Dot Matrix ────────────
      ctx.clearRect(0, 0, cssW, cssH);

      const bottomPad = 2;
      const rowStep = (cssH - bottomPad - 2) / rows;
      const baseY = cssH - bottomPad;
      const maxDotR = Math.min(cellSize, rowStep) * 0.45;
      const centerColor = hslToRgb(baseHue, sat, isLightBg ? 0.36 : 0.68);

      if (floorGlow > 0.02) {
        const hazeH = Math.max(16, cssH * (0.48 + beatPulse * 0.2));
        const hazeGrad = ctx.createLinearGradient(0, baseY - hazeH, 0, baseY);
        hazeGrad.addColorStop(0, rgba(centerColor, 0));
        hazeGrad.addColorStop(0.68, rgba(centerColor, (isLightBg ? 0.1 : 0.2) * floorGlow));
        hazeGrad.addColorStop(1, rgba(centerColor, (isLightBg ? 0.2 : 0.44) * floorGlow));
        ctx.fillStyle = hazeGrad;
        ctx.fillRect(0, baseY - hazeH, cssW, hazeH);
      }

      const bgDotColor = isLightBg ? "rgba(15,23,42,0.065)" : "rgba(255,255,255,0.055)";
      const bgDotR = Math.max(0.75, maxDotR * 0.22);

      // Frame-rate independent attack/release for crisp beat bounce & smooth fade-out
      const attackK = 1 - Math.exp(-28 * dt);
      const releaseK = 1 - Math.exp(-(masterAmp > 0.01 ? 10 : 7) * dt);

      for (let i = 0; i < cols; i++) {
        const target = targetCols[i];
        const cur = colValues[i];
        colValues[i] = target > cur
          ? cur + (target - cur) * attackK
          : Math.max(0, cur + (target - cur) * releaseK);

        if (colValues[i] >= peakSpikes[i]) {
          peakSpikes[i] = colValues[i];
          peakVel[i] = -0.05;
        } else {
          peakVel[i] += dt * 0.72;
          peakSpikes[i] = Math.max(colValues[i], peakSpikes[i] - Math.max(0, peakVel[i]) * dt);
        }

        const f = i / Math.max(1, cols - 1);
        const cx = (i + 0.5) * cellSize;
        const val = colValues[i];
        const litRowsFloat = val * rows;

        const edgeDist = Math.abs(f - 0.5) * 2;
        // Narrow contiguous window traveling smoothly in VIBGYOR order across the matrix
        const colVibIdx = vibBaseIdx + (f - 0.5) * 1.15;
        const colHue = harmonizeVibgyorIndex(colVibIdx, bgHue, isLightBg);
        const centerBoost = (1 - edgeDist * 0.6) * (isLightBg ? -0.04 : 0.14);

        for (let r = 0; r < rows; r++) {
          const cy = baseY - (r + 0.5) * rowStep;
          const rowNorm = r / Math.max(1, rows - 1);
          const coverage = Math.max(0, Math.min(1, litRowsFloat - r));

          if (coverage <= 0.01) {
            ctx.fillStyle = bgDotColor;
            ctx.beginPath();
            ctx.arc(cx, cy, bgDotR, 0, Math.PI * 2);
            ctx.fill();
            continue;
          }

          const distFromPeak = litRowsFloat - r;
          const tipTaper = Math.min(1, Math.max(0.2, distFromPeak / Math.max(2.2, rows * 0.28)));
          const heightScale = Math.max(0.24, 1 - Math.pow(rowNorm, 1.32) * 0.72);
          const beatPop = 1 + beatPulse * 0.09 * (1 - rowNorm * 0.5);
          const smoothScale = 0.28 + 0.72 * Math.sqrt(coverage);
          const dotR = Math.max(0.85, Math.min(maxDotR * 1.03, maxDotR * tipTaper * heightScale * beatPop * smoothScale));

          const lum = isLightBg
            ? Math.max(0.24, Math.min(0.48, 0.44 - rowNorm * 0.14 + centerBoost * 0.4))
            : Math.max(0.46, Math.min(0.92, 0.68 - rowNorm * 0.17 + (1 - rowNorm) * centerBoost + beatPulse * 0.09));
          const dotColor = hslToRgb(colHue, sat, lum);
          const alpha = Math.min(1, (isLightBg ? 0.9 : 0.96) * coverage * (0.45 + 0.55 * tipTaper));

          ctx.fillStyle = rgba(dotColor, alpha);
          ctx.beginPath();
          ctx.arc(cx, cy, dotR, 0, Math.PI * 2);
          ctx.fill();
        }

        if (peakSpikes[i] > 0.08) {
          const peakY = Math.max(2, baseY - peakSpikes[i] * (rows * rowStep));
          const sparkColor = hslToRgb(colHue, sat, isLightBg ? 0.3 : 0.86);
          ctx.fillStyle = rgba(sparkColor, Math.min(0.95, 0.35 + peakSpikes[i] * 0.6));
          ctx.beginPath();
          ctx.arc(cx, peakY, Math.max(1.0, maxDotR * 0.29), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Crisp beat-reactive VIBGYOR baseline rail
      const leftRgb = hslToRgb(harmonizeVibgyorIndex(vibBaseIdx - 0.55, bgHue, isLightBg), sat, isLightBg ? 0.38 : 0.62);
      const midRgb = hslToRgb(baseHue, sat, isLightBg ? 0.32 : 0.82);
      const rightRgb = hslToRgb(harmonizeVibgyorIndex(vibBaseIdx + 0.55, bgHue, isLightBg), sat, isLightBg ? 0.38 : 0.62);
      const lineGrad = ctx.createLinearGradient(0, baseY, cssW, baseY);
      const lineAlpha = masterAmp > 0.01 ? 0.5 + floorGlow * 0.45 : isLightBg ? 0.16 : 0.22;
      lineGrad.addColorStop(0, rgba(leftRgb, lineAlpha * 0.72));
      lineGrad.addColorStop(0.5, rgba(midRgb, lineAlpha));
      lineGrad.addColorStop(1, rgba(rightRgb, lineAlpha * 0.72));
      ctx.fillStyle = lineGrad;
      ctx.fillRect(0, baseY - 1, cssW, masterAmp > 0.01 && beatPulse > 0.28 ? 2 : 1.5);
    };

    rafId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <div
      className={className}
      style={{ pointerEvents: "none" }}
      aria-hidden="true"
    >
      <canvas
        ref={canvasRef}
        style={{ display: "block", width: "100%", height: "100%" }}
      />
    </div>
  );
}
