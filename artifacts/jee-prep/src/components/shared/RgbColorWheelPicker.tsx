import React, { useEffect, useRef, useState } from "react";
import { Shuffle, X } from "lucide-react";

interface RgbColorWheelPickerProps {
  /** Current selected hex color (e.g. "#7dd3fc") */
  value: string;
  onChange: (hex: string) => void;
  onRandomMix?: () => void;
  onClose?: () => void;
}

function hsvToHex(h: number, s: number, v: number): string {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    const val = v - v * s * Math.max(Math.min(k, 4 - k, 1), 0);
    return Math.round(val * 255).toString(16).padStart(2, "0");
  };
  return `#${f(5)}${f(3)}${f(1)}`;
}

function hexToHsv(hex: string): { h: number; s: number; v: number } {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return { h: 200, s: 0.45, v: 0.96 };
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    else if (max === g) h = ((b - r) / d + 2) * 60;
    else h = ((r - g) / d + 4) * 60;
  }
  const s = max === 0 ? 0 : d / max;
  return { h, s, v: max };
}

/**
 * Interactive Linear RGB Color Wheel Picker (inspired by Wikimedia's Linear_RGB_color_wheel).
 * Click or drag anywhere inside the circular wheel to select hue & saturation.
 */
export function RgbColorWheelPicker({
  value,
  onChange,
  onRandomMix,
  onClose,
}: RgbColorWheelPickerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const draggingRef = useRef(false);
  const initial = hexToHsv(value);
  const [hsv, setHsv] = useState(initial);
  const size = 188;
  const radius = size / 2;

  // Render crisp linear RGB color wheel
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const img = ctx.createImageData(size, size);
    const data = img.data;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = x - radius;
        const dy = y - radius;
        const dist = Math.hypot(dx, dy);
        if (dist <= radius) {
          const sat = Math.min(1, dist / radius);
          const hue = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
          const c = hsv.v * sat;
          const hh = hue / 60;
          const xx = c * (1 - Math.abs((hh % 2) - 1));
          const m = hsv.v - c;
          let r = 0, g = 0, b = 0;
          if (hh < 1) { r = c; g = xx; }
          else if (hh < 2) { r = xx; g = c; }
          else if (hh < 3) { g = c; b = xx; }
          else if (hh < 4) { g = xx; b = c; }
          else if (hh < 5) { r = xx; b = c; }
          else { r = c; b = xx; }

          const idx = (y * size + x) * 4;
          data[idx] = Math.round((r + m) * 255);
          data[idx + 1] = Math.round((g + m) * 255);
          data[idx + 2] = Math.round((b + m) * 255);
          data[idx + 3] = dist > radius - 1.2 ? Math.round((radius - dist) * 212) : 255;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [hsv.v]);

  const pickAt = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dx = clientX - (rect.left + rect.width / 2);
    const dy = clientY - (rect.top + rect.height / 2);
    const maxR = rect.width / 2;
    const sat = Math.min(1, Math.hypot(dx, dy) / maxR);
    const hue = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
    const next = { h: hue, s: sat, v: hsv.v };
    setHsv(next);
    onChange(hsvToHex(next.h, next.s, next.v));
  };

  const rad = (hsv.h * Math.PI) / 180;
  const knobX = radius + Math.cos(rad) * hsv.s * (radius - 2);
  const knobY = radius + Math.sin(rad) * hsv.s * (radius - 2);
  const currentHex = hsvToHex(hsv.h, hsv.s, hsv.v);

  return (
    <div
      className="w-[228px] rounded-2xl bg-card/95 backdrop-blur-md border border-border shadow-2xl p-3.5 space-y-3 select-none"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="w-4 h-4 rounded-full border border-white/40 shadow-inner" style={{ backgroundColor: currentHex }} />
          <span className="text-xs font-bold text-foreground">Color Wheel</span>
        </div>
        {onClose && (
          <button onClick={onClose} className="p-1 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer">
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Circular RGB Wheel */}
      <div className="relative mx-auto" style={{ width: size, height: size }}>
        <canvas
          ref={canvasRef}
          width={size}
          height={size}
          className="rounded-full cursor-crosshair touch-none shadow-inner"
          onPointerDown={(e) => {
            draggingRef.current = true;
            (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId);
            pickAt(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (!draggingRef.current) return;
            pickAt(e.clientX, e.clientY);
          }}
          onPointerUp={() => { draggingRef.current = false; }}
          onPointerCancel={() => { draggingRef.current = false; }}
        />
        <div
          className="pointer-events-none absolute w-4 h-4 -ml-2 -mt-2 rounded-full border-2 border-white shadow-[0_0_6px_rgba(0,0,0,0.65)]"
          style={{ left: knobX, top: knobY, backgroundColor: currentHex }}
        />
      </div>

      {/* Lightness / Brightness Slider */}
      <div className="space-y-1">
        <div className="flex justify-between text-[11px] text-muted-foreground">
          <span>Brightness</span>
          <span className="font-mono">{Math.round(hsv.v * 100)}%</span>
        </div>
        <input
          type="range"
          min={0.35}
          max={1}
          step={0.01}
          value={hsv.v}
          onChange={(e) => {
            const v = parseFloat(e.target.value);
            const next = { ...hsv, v };
            setHsv(next);
            onChange(hsvToHex(next.h, next.s, next.v));
          }}
          className="w-full accent-primary cursor-pointer"
        />
      </div>

      {onRandomMix && (
        <button
          type="button"
          onClick={onRandomMix}
          className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-xl bg-muted hover:bg-accent border border-border text-xs font-semibold text-foreground transition-colors cursor-pointer"
        >
          <Shuffle className="h-3.5 w-3.5 text-primary" />
          Random Light VIBGYOR
        </button>
      )}
    </div>
  );
}

/**
 * Generates a soft, airy, faded VIBGYOR gradient background for new playlists
 * (randomly picking either a soft single-hue fade or a mixed 2-color pair like green+blue).
 */
export function generateRandomLightVibgyorBg(): { hex: string; css: string } {
  const vibgyorSoftHex = [
    "#c4b5fd", // Violet light
    "#a5b4fc", // Indigo light
    "#93c5fd", // Blue light
    "#86efac", // Green light
    "#fde68a", // Yellow light
    "#fdba74", // Orange light
    "#fda4af", // Red/Rose light
  ];
  const mix = Math.random() > 0.35; // 65% mixed 2-color VIBGYOR pairs (e.g. green+blue)
  const i1 = Math.floor(Math.random() * vibgyorSoftHex.length);
  const c1 = vibgyorSoftHex[i1];
  if (!mix) {
    return {
      hex: c1,
      css: `linear-gradient(155deg, ${c1}55 0%, ${c1}1f 58%, transparent 100%)`,
    };
  }
  const offset = Math.random() > 0.5 ? 1 : 2;
  const c2 = vibgyorSoftHex[(i1 + offset) % vibgyorSoftHex.length];
  return {
    hex: c1,
    css: `linear-gradient(135deg, ${c1}60 0%, ${c2}50 55%, ${c2}18 100%)`,
  };
}

export function buildPlaylistBgFromHex(hex: string): string {
  return `linear-gradient(155deg, ${hex}66 0%, ${hex}2a 58%, transparent 100%)`;
}
