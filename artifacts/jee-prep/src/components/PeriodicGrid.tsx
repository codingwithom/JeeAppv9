import React, { useEffect, useMemo, useState } from "react";
import { ArrowRight, AlertTriangle } from "lucide-react";
import {
  CATEGORY_CONFIG,
  JEE_ELEMENTS,
  ORDERED_CATEGORIES,
  type ElementBlock,
  type JeeElement,
} from "@/data/elements";
import type { ElementCategory } from "@/data/lab/elementsData";
import { BohrPreview3D } from "./BohrPreview3D";

export type TrendMode =
  | "category"
  | "size"
  | "valency"
  | "en"
  | "ie1"
  | "ea"
  | "block";

const TREND_OPTIONS: Array<{ id: TrendMode; label: string }> = [
  { id: "category", label: "Category" },
  { id: "size", label: "Size (Radius)" },
  { id: "valency", label: "Valency" },
  { id: "en", label: "EN (Pauling)" },
  { id: "ie1", label: "IE₁" },
  { id: "ea", label: "EA" },
  { id: "block", label: "Block" },
];

const BLOCK_COLORS: Record<ElementBlock, string> = {
  s: "#b62040",
  p: "#1f7e4d",
  d: "#1d5ec4",
  f: "#a87e0e",
};

const VALENCY_COLORS: Record<number, string> = {
  0: "#3a4152",
  1: "#0b7c8a",
  2: "#1d5ec4",
  3: "#1f7e4d",
  4: "#c46b1a",
  5: "#a61c8f",
};

const STORAGE_KEY = "jee_periodic_table_prefs_v1";

function loadPrefs(): { trend: TrendMode; block: ElementBlock | null; category: ElementCategory | null } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return { trend: "category", block: null, category: null };
}

function heatColor(val: number | null, min: number, max: number): string {
  if (val === null) return "#272c38";
  const t = Math.min(1, Math.max(0, (val - min) / (max - min)));
  const hue = (1 - t) * 215; // cool blue -> cyan -> green -> amber -> vivid red
  return `hsl(${Math.round(hue)}, 72%, ${Math.round(34 + t * 14)}%)`;
}

function getGridPos(el: JeeElement): { row: number; col: number } {
  if (el.category === "lanthanide") return { row: 9, col: 4 + (el.z - 57) };
  if (el.category === "actinide") return { row: 10, col: 4 + (el.z - 89) };
  return { row: el.period, col: el.group ?? 1 };
}

interface PeriodicGridProps {
  onOpenSheet: (el: JeeElement) => void;
}

export function PeriodicGrid({ onOpenSheet }: PeriodicGridProps) {
  const initial = useMemo(loadPrefs, []);
  const [trend, setTrend] = useState<TrendMode>(initial.trend);
  const [lockedBlock, setLockedBlock] = useState<ElementBlock | null>(initial.block);
  const [hoveredBlock, setHoveredBlock] = useState<ElementBlock | null>(null);
  const [lockedCategory, setLockedCategory] = useState<ElementCategory | null>(initial.category);
  const [hoveredCategory, setHoveredCategory] = useState<ElementCategory | null>(null);
  const [lockedGroup, setLockedGroup] = useState<number | null>(null);
  const [hoveredGroup, setHoveredGroup] = useState<number | null>(null);
  const [showIeExceptions, setShowIeExceptions] = useState(false);

  const [hoveredEl, setHoveredEl] = useState<JeeElement | null>(null);
  const [selectedEl, setSelectedEl] = useState<JeeElement>(JEE_ELEMENTS[0]); // Hydrogen default inside inline preview band

  // Persist user's last trend mode and active filters in localStorage
  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ trend, block: lockedBlock, category: lockedCategory })
      );
    } catch {}
  }, [trend, lockedBlock, lockedCategory]);

  const activeBlock = hoveredBlock ?? lockedBlock;
  const activeCategory = hoveredCategory ?? lockedCategory;
  const activeGroup = hoveredGroup ?? lockedGroup;
  const previewEl = hoveredEl ?? selectedEl;

  const isDimmed = (el: JeeElement): boolean => {
    if (activeBlock && el.block !== activeBlock) return true;
    if (activeCategory && el.category !== activeCategory) return true;
    if (activeGroup !== null && el.group !== activeGroup) return true;
    if (trend === "ie1" && showIeExceptions && !el.ieExceptionNote) return true;
    return false;
  };

  const getTileBg = (el: JeeElement): string => {
    switch (trend) {
      case "category":
        return CATEGORY_CONFIG[el.category].color;
      case "block":
        return BLOCK_COLORS[el.block];
      case "valency":
        return VALENCY_COLORS[Math.min(5, el.valency)] ?? "#52418a";
      case "size":
        return heatColor(el.radiusPm, 31, 298);
      case "en":
        return heatColor(el.enPauling, 0.7, 4.0);
      case "ie1":
        return heatColor(el.ie1KjMol, 375, 2375);
      case "ea":
        return heatColor(el.eaKjMol, -120, 350);
    }
  };

  const getTileBadge = (el: JeeElement): string | null => {
    if (trend === "size") return el.radiusPm ? `${el.radiusPm}` : "—";
    if (trend === "valency") return `V:${el.valency}`;
    if (trend === "en") return el.enPauling !== null ? el.enPauling.toFixed(1) : "—";
    if (trend === "ie1") return el.ie1KjMol ? `${el.ie1KjMol}` : "—";
    if (trend === "ea") return el.eaKjMol !== null ? `${Math.round(el.eaKjMol)}` : "—";
    if (trend === "block") return el.block;
    return null;
  };

  const previewBg = CATEGORY_CONFIG[previewEl.category].color;
  const activeHeaderGroup = hoveredEl?.group ?? activeGroup;
  const activeHeaderPeriod = hoveredEl?.period ?? null;

  return (
    <div className="rounded-2xl bg-[#10121a] border border-white/10 p-4 sm:p-5 text-slate-100 space-y-4 shadow-2xl">
      {/* Top Trend / Heatmap Switcher Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 bg-[#0a0c12] p-1 rounded-xl border border-white/10">
          {TREND_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              onClick={() => setTrend(opt.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                trend === opt.id
                  ? "bg-white text-[#0b0d12] shadow-sm"
                  : "text-slate-300 hover:text-white hover:bg-white/10"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Dynamic Trend Legend & IE1 Exceptions toggle */}
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
          {trend === "ie1" && (
            <button
              onClick={() => setShowIeExceptions((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-semibold cursor-pointer transition-all ${
                showIeExceptions
                  ? "bg-amber-500/20 border-amber-400 text-amber-300"
                  : "bg-white/5 border-white/15 text-slate-300 hover:border-amber-400/50"
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              JEE Exceptions (Be&gt;B, N&gt;O, Mg&gt;Al, P&gt;S)
            </button>
          )}

          {(trend === "size" || trend === "en" || trend === "ie1" || trend === "ea") && (
            <div className="flex items-center gap-2">
              <span className="font-mono text-slate-400">
                {trend === "size" ? "31 pm" : trend === "en" ? "0.7" : trend === "ie1" ? "375 kJ/mol" : "−120 kJ/mol"}
              </span>
              <div
                className="h-2.5 w-28 rounded-full border border-white/10"
                style={{
                  background: "linear-gradient(90deg, hsl(215,72%,34%), hsl(150,72%,39%), hsl(80,72%,44%), hsl(0,72%,48%))",
                }}
              />
              <span className="font-mono text-slate-400">
                {trend === "size" ? "298 pm" : trend === "en" ? "4.0" : trend === "ie1" ? "2375 kJ/mol" : "350 kJ/mol"}
              </span>
            </div>
          )}

          {(lockedBlock || lockedCategory || lockedGroup !== null) && (
            <button
              onClick={() => {
                setLockedBlock(null);
                setLockedCategory(null);
                setLockedGroup(null);
              }}
              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white font-semibold cursor-pointer"
            >
              Clear Filter
            </button>
          )}
        </div>
      </div>

      {/* ── MAIN 18-COLUMN PERIODIC GRID (EXACT VIDEO LAYOUT) ────────────── */}
      <div className="overflow-x-auto pb-1">
        <div
          className="grid gap-[4px] min-w-[1000px] items-stretch"
          style={{
            gridTemplateColumns: "40px repeat(18, minmax(48px, 1fr))",
            gridTemplateRows: "28px repeat(7, 56px) 12px 56px 56px",
          }}
        >
          {/* Top-left Group / Period indicator */}
          <div className="flex flex-col justify-center text-[10px] leading-tight text-slate-400 font-semibold pr-1 select-none" style={{ gridRow: 1, gridColumn: 1 }}>
            <span>Grp →</span>
            <span>↓ Per</span>
          </div>

          {/* Group 1–18 Headers (hover illuminates, click spotlights entire column!) */}
          {Array.from({ length: 18 }, (_, i) => i + 1).map((g) => {
            const lit = activeHeaderGroup === g;
            return (
              <button
                key={`g-${g}`}
                style={{ gridRow: 1, gridColumn: g + 1 }}
                onMouseEnter={() => setHoveredGroup(g)}
                onMouseLeave={() => setHoveredGroup(null)}
                onClick={() => setLockedGroup((cur) => (cur === g ? null : g))}
                className={`rounded text-xs font-bold flex items-center justify-center transition-colors cursor-pointer ${
                  lit ? "text-white bg-white/15" : "text-slate-400 hover:text-white"
                }`}
                title={`Spotlight Group ${g}`}
              >
                {g}
              </button>
            );
          })}

          {/* Period 1–7 Row Headers */}
          {Array.from({ length: 7 }, (_, i) => i + 1).map((p) => {
            const lit = activeHeaderPeriod === p;
            return (
              <div
                key={`p-${p}`}
                style={{ gridRow: p + 1, gridColumn: 1 }}
                className={`rounded text-xs font-bold flex items-center justify-center transition-colors select-none ${
                  lit ? "text-white bg-white/15" : "text-slate-400"
                }`}
              >
                {p}
              </div>
            );
          })}

          {/* INLINE BLOCK SELECTOR (s | p | d | f) positioned right above p-block (exact video placement) */}
          <div
            style={{ gridRow: 2, gridColumn: "14 / 19" }}
            className="flex items-center justify-center gap-2 select-none px-1"
          >
            <span className="text-[11px] font-bold tracking-widest text-slate-400 uppercase mr-1">
              Block
            </span>
            {(["s", "p", "d", "f"] as ElementBlock[]).map((b) => {
              const active = activeBlock === b;
              return (
                <button
                  key={b}
                  onMouseEnter={() => setHoveredBlock(b)}
                  onMouseLeave={() => setHoveredBlock(null)}
                  onClick={() => setLockedBlock((cur) => (cur === b ? null : b))}
                  className={`w-7 h-7 rounded-md font-serif italic font-bold text-sm transition-all cursor-pointer flex items-center justify-center ${
                    active
                      ? "bg-white text-[#0b0d12] scale-110 shadow-md"
                      : "text-slate-300 bg-white/5 hover:bg-white/20"
                  }`}
                  title={`Filter ${b}-block`}
                >
                  {b}
                </button>
              );
            })}
          </div>

          {/* ── SIGNATURE INLINE EXPANDABLE PREVIEW BAND (Rows 1–3, Cols 3–12) ── */}
          <div
            style={{
              gridRow: "2 / 5",
              gridColumn: "4 / 14",
              backgroundColor: previewBg,
            }}
            className="rounded-lg mx-1 my-0.5 px-5 py-3 flex items-center justify-between gap-4 shadow-xl transition-colors duration-200 relative overflow-hidden"
          >
            <div className="absolute inset-0 bg-gradient-to-br from-white/10 via-transparent to-black/25 pointer-events-none" />

            {/* Left: Z, Giant Symbol, Mass */}
            <div className="relative z-10 flex flex-col justify-between h-full min-w-[96px] py-1">
              <span className="text-sm font-semibold text-white/90 leading-none">{previewEl.z}</span>
              <span className="text-5xl font-semibold tracking-tight text-white leading-none my-auto">
                {previewEl.symbol}
              </span>
              <span className="text-xs font-mono text-white/90">{previewEl.mass}</span>
            </div>

            {/* Center: Rotating 3D Cube Preview (Three.js) */}
            <div className="relative z-10 hidden sm:flex items-center justify-center shrink-0">
              <BohrPreview3D
                shells={previewEl.shells}
                mode="cube"
                accentColor="#ffffff"
                size={112}
              />
            </div>

            {/* Right: Compact JEE Quick-Strip + Open JEE Sheet button */}
            <div className="relative z-10 flex-1 min-w-0 flex flex-col justify-between h-full py-0.5 text-white">
              <div className="flex items-start justify-between gap-2">
                <div className="truncate">
                  <div className="text-base font-extrabold tracking-wider uppercase truncate">
                    {previewEl.name}
                  </div>
                </div>
                <button
                  onClick={() => onOpenSheet(previewEl)}
                  className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-black/30 hover:bg-black/50 text-white text-xs font-bold border border-white/25 transition-colors cursor-pointer"
                >
                  Open JEE Sheet <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs mt-1">
                <div className="flex justify-between gap-2">
                  <span className="text-white/75 uppercase tracking-wide text-[10px]">Block / G,P</span>
                  <span className="font-semibold">{previewEl.block} · {previewEl.group ?? "f"}, {previewEl.period}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-white/75 uppercase tracking-wide text-[10px]">Phase</span>
                  <span className="font-semibold">{previewEl.phase}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-white/75 uppercase tracking-wide text-[10px]">Ox. States</span>
                  <span className="font-semibold font-mono truncate">{previewEl.oxidationStates.join(", ")}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-white/75 uppercase tracking-wide text-[10px]">Radius / Val.</span>
                  <span className="font-semibold font-mono">{previewEl.radiusPm ?? "—"}pm · V={previewEl.valency}</span>
                </div>
                <div className="col-span-2 flex justify-between gap-2 pt-0.5 border-t border-white/15">
                  <span className="text-white/75 uppercase tracking-wide text-[10px]">Config</span>
                  <span className="font-mono font-semibold truncate">
                    {previewEl.config}{previewEl.isException ? " ★" : ""}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Lanthanide / Actinide Markers (* and **) */}
          <button
            style={{ gridRow: 7, gridColumn: 4 }}
            onMouseEnter={() => setHoveredCategory("lanthanide")}
            onMouseLeave={() => setHoveredCategory(null)}
            onClick={() => setLockedCategory((c) => (c === "lanthanide" ? null : "lanthanide"))}
            className="rounded-md bg-[#181b25] hover:bg-[#a87e0e]/40 text-amber-300 font-bold text-sm flex items-center justify-center cursor-pointer transition-colors"
            title="Lanthanides (57–71)"
          >
            *
          </button>
          <button
            style={{ gridRow: 8, gridColumn: 4 }}
            onMouseEnter={() => setHoveredCategory("actinide")}
            onMouseLeave={() => setHoveredCategory(null)}
            onClick={() => setLockedCategory((c) => (c === "actinide" ? null : "actinide"))}
            className="rounded-md bg-[#181b25] hover:bg-[#686250]/60 text-stone-300 font-bold text-sm flex items-center justify-center cursor-pointer transition-colors"
            title="Actinides (89–103)"
          >
            **
          </button>

          {/* Bottom row labels: * Lanthanides / ** Actinides */}
          <div style={{ gridRow: 10, gridColumn: "1 / 4" }} className="flex items-center justify-end pr-2 text-xs font-semibold text-slate-300 select-none">
            * Lanthanides
          </div>
          <div style={{ gridRow: 11, gridColumn: "1 / 4" }} className="flex items-center justify-end pr-2 text-xs font-semibold text-slate-300 select-none">
            ** Actinides
          </div>

          {/* All 118 Element Tiles */}
          {JEE_ELEMENTS.map((el) => {
            const { row, col } = getGridPos(el);
            const gridRow = row <= 7 ? row + 1 : row + 1; // offset by 1 for group header row (rows 2..8, 10, 11)
            const dimmed = isDimmed(el);
            const isSel = selectedEl.z === el.z;
            const bg = getTileBg(el);
            const badge = getTileBadge(el);

            return (
              <button
                key={el.z}
                style={{
                  gridRow,
                  gridColumn: col + 1,
                  backgroundColor: bg,
                }}
                onMouseEnter={() => setHoveredEl(el)}
                onMouseLeave={() => setHoveredEl(null)}
                onClick={() => {
                  setSelectedEl(el);
                  onOpenSheet(el);
                }}
                className={`rounded-[5px] px-1 py-0.5 flex flex-col justify-between items-start relative text-white transition-all duration-200 cursor-pointer select-none ${
                  dimmed
                    ? "opacity-20 grayscale-[65%] scale-[0.97]"
                    : "opacity-100 hover:scale-[1.12] hover:z-30 hover:shadow-[0_6px_20px_rgba(0,0,0,0.65)]"
                } ${isSel && !dimmed ? "ring-2 ring-white/90 z-20" : ""}`}
                title={`${el.z} ${el.name} (${el.symbol}) — Click for JEE Sheet`}
              >
                <div className="w-full flex items-center justify-between leading-none">
                  <span className="text-[10px] font-semibold text-white/90">{el.z}</span>
                  {badge && <span className="text-[9px] font-mono text-white/95 font-bold">{badge}</span>}
                </div>
                <span className="w-full text-center text-[17px] font-semibold leading-none pb-1.5 tracking-tight">
                  {el.symbol}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ── BOTTOM 10-CATEGORY FILTER PILL BAR (EXACT VIDEO DESIGN) ──────── */}
      <div className="flex flex-wrap items-center justify-center gap-2 pt-2 border-t border-white/10">
        {ORDERED_CATEGORIES.map((catId) => {
          const cfg = CATEGORY_CONFIG[catId];
          const isActive = activeCategory === catId;
          return (
            <button
              key={catId}
              onMouseEnter={() => setHoveredCategory(catId)}
              onMouseLeave={() => setHoveredCategory(null)}
              onClick={() => setLockedCategory((cur) => (cur === catId ? null : catId))}
              className={`px-3 py-1 rounded-full text-xs font-semibold border transition-all cursor-pointer ${cfg.pillClass} ${
                isActive ? "scale-105 text-white shadow-md" : "bg-transparent hover:bg-white/5"
              }`}
              style={isActive ? { backgroundColor: cfg.color, borderColor: cfg.color } : undefined}
            >
              {cfg.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
