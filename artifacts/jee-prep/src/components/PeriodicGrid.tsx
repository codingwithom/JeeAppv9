import React, { useEffect, useMemo, useState } from "react";
import { ArrowRight, AlertTriangle, Sparkles, Atom } from "lucide-react";
import { JEE_ELEMENTS, type ElementBlock, type JeeElement } from "@/data/elements";
import type { ElementCategory } from "@/data/lab/elementsData";
import { useAppContext } from "@/context/AppContext";

export type TrendMode =
  | "category"
  | "size"
  | "valency"
  | "en"
  | "ie1"
  | "ea"
  | "block";

const TREND_OPTIONS: Array<{ id: TrendMode; label: string }> = [
  { id: "category", label: "Families" },
  { id: "size", label: "Atomic Radius" },
  { id: "valency", label: "Valency" },
  { id: "en", label: "EN (Pauling)" },
  { id: "ie1", label: "IE₁" },
  { id: "ea", label: "EA" },
  { id: "block", label: "Block" },
];

// PT.png-inspired pastel light palette + luminous dark counterpart
export interface PastelStyle {
  lightBg: string;
  lightText: string;
  lightBorder: string;
  darkBg: string;
  darkText: string;
  darkBorder: string;
  accent: string;
}

export const PT_CATEGORY_STYLES: Record<ElementCategory | "superheavy", PastelStyle> = {
  "nonmetal": {
    lightBg: "#eef6ff",
    lightText: "#1d5fc9",
    lightBorder: "#dbeafe",
    darkBg: "rgba(56, 189, 248, 0.14)",
    darkText: "#7dd3fc",
    darkBorder: "rgba(56, 189, 248, 0.28)",
    accent: "#2563eb",
  },
  "alkali-metal": {
    lightBg: "#e6faf8",
    lightText: "#0891b2",
    lightBorder: "#ccf4ef",
    darkBg: "rgba(34, 211, 238, 0.14)",
    darkText: "#67e8f9",
    darkBorder: "rgba(34, 211, 238, 0.28)",
    accent: "#06b6d4",
  },
  "alkaline-earth": {
    lightBg: "#fdecef",
    lightText: "#dc1f46",
    lightBorder: "#fbd5dd",
    darkBg: "rgba(251, 113, 133, 0.15)",
    darkText: "#fda4af",
    darkBorder: "rgba(251, 113, 133, 0.3)",
    accent: "#e11d48",
  },
  "transition-metal": {
    lightBg: "#f3efff",
    lightText: "#6d35d8",
    lightBorder: "#e6ddff",
    darkBg: "rgba(167, 139, 250, 0.15)",
    darkText: "#c4b5fd",
    darkBorder: "rgba(167, 139, 250, 0.3)",
    accent: "#7c3aed",
  },
  "post-transition": {
    lightBg: "#e8f8f0",
    lightText: "#0b6e44",
    lightBorder: "#d1f0df",
    darkBg: "rgba(52, 211, 153, 0.14)",
    darkText: "#6ee7b7",
    darkBorder: "rgba(52, 211, 153, 0.28)",
    accent: "#059669",
  },
  "metalloid": {
    lightBg: "#fdf6e3",
    lightText: "#a15a07",
    lightBorder: "#f8e8c1",
    darkBg: "rgba(251, 191, 36, 0.14)",
    darkText: "#fcd34d",
    darkBorder: "rgba(251, 191, 36, 0.28)",
    accent: "#d97706",
  },
  "halogen": {
    lightBg: "#e6f3ff",
    lightText: "#0c63b8",
    lightBorder: "#cfe6ff",
    darkBg: "rgba(59, 130, 246, 0.16)",
    darkText: "#93c5fd",
    darkBorder: "rgba(59, 130, 246, 0.32)",
    accent: "#0284c7",
  },
  "noble-gas": {
    lightBg: "#fdedf3",
    lightText: "#be185d",
    lightBorder: "#fad4e2",
    darkBg: "rgba(244, 114, 182, 0.15)",
    darkText: "#f9a8d4",
    darkBorder: "rgba(244, 114, 182, 0.3)",
    accent: "#db2777",
  },
  "lanthanide": {
    lightBg: "#e8f4fc",
    lightText: "#0c4f78",
    lightBorder: "#cfe7f7",
    darkBg: "rgba(96, 165, 250, 0.15)",
    darkText: "#93c5fd",
    darkBorder: "rgba(96, 165, 250, 0.3)",
    accent: "#0284c7",
  },
  "actinide": {
    lightBg: "#fff1e6",
    lightText: "#c2410c",
    lightBorder: "#ffdfc6",
    darkBg: "rgba(251, 146, 60, 0.15)",
    darkText: "#fdba74",
    darkBorder: "rgba(251, 146, 60, 0.3)",
    accent: "#ea580c",
  },
  "superheavy": {
    lightBg: "#f1f3f5",
    lightText: "#374151",
    lightBorder: "#e2e6ea",
    darkBg: "rgba(148, 163, 184, 0.14)",
    darkText: "#cbd5e1",
    darkBorder: "rgba(148, 163, 184, 0.28)",
    accent: "#64748b",
  },
};

export function getElementVisualStyle(el: JeeElement): PastelStyle {
  if (el.z >= 109 && el.z <= 118) return PT_CATEGORY_STYLES.superheavy;
  return PT_CATEGORY_STYLES[el.category] ?? PT_CATEGORY_STYLES.nonmetal;
}

// Unified JEE Family & Category filter pills (including Boron, Carbon, Pnictogen, Chalcogen families!)
interface FamilyFilter {
  id: string;
  label: string;
  shortNote?: string;
  accent: string;
  lightBg: string;
  lightText: string;
  darkBg: string;
  darkText: string;
  match: (el: JeeElement) => boolean;
}

const FAMILY_FILTERS: FamilyFilter[] = [
  {
    id: "alkali",
    label: "Alkali Metals",
    shortNote: "Grp 1",
    accent: "#0891b2",
    lightBg: "#e6faf8",
    lightText: "#0e7490",
    darkBg: "rgba(34,211,238,0.16)",
    darkText: "#67e8f9",
    match: (el) => el.category === "alkali-metal",
  },
  {
    id: "alkaline",
    label: "Alkaline Earth",
    shortNote: "Grp 2",
    accent: "#dc1f46",
    lightBg: "#fdecef",
    lightText: "#be123c",
    darkBg: "rgba(251,113,133,0.16)",
    darkText: "#fda4af",
    match: (el) => el.category === "alkaline-earth",
  },
  {
    id: "transition",
    label: "Transition Metals",
    shortNote: "d-block",
    accent: "#6d35d8",
    lightBg: "#f3efff",
    lightText: "#5b21b6",
    darkBg: "rgba(167,139,250,0.16)",
    darkText: "#c4b5fd",
    match: (el) => el.category === "transition-metal",
  },
  {
    id: "boron",
    label: "Boron Family",
    shortNote: "Grp 13",
    accent: "#059669",
    lightBg: "#e8f8f0",
    lightText: "#047857",
    darkBg: "rgba(52,211,153,0.16)",
    darkText: "#6ee7b7",
    match: (el) => el.group === 13,
  },
  {
    id: "carbon",
    label: "Carbon Family",
    shortNote: "Grp 14",
    accent: "#b45309",
    lightBg: "#fdf6e3",
    lightText: "#92400e",
    darkBg: "rgba(251,191,36,0.16)",
    darkText: "#fcd34d",
    match: (el) => el.group === 14,
  },
  {
    id: "pnictogen",
    label: "Pnictogens",
    shortNote: "Grp 15 · N",
    accent: "#1d5fc9",
    lightBg: "#eef6ff",
    lightText: "#1e40af",
    darkBg: "rgba(96,165,250,0.16)",
    darkText: "#93c5fd",
    match: (el) => el.group === 15,
  },
  {
    id: "chalcogen",
    label: "Chalcogens",
    shortNote: "Grp 16 · O",
    accent: "#0284c7",
    lightBg: "#e6f3ff",
    lightText: "#0369a1",
    darkBg: "rgba(56,189,248,0.16)",
    darkText: "#7dd3fc",
    match: (el) => el.group === 16,
  },
  {
    id: "halogen",
    label: "Halogens",
    shortNote: "Grp 17",
    accent: "#0c63b8",
    lightBg: "#e0f2fe",
    lightText: "#075985",
    darkBg: "rgba(14,165,233,0.18)",
    darkText: "#7dd3fc",
    match: (el) => el.category === "halogen",
  },
  {
    id: "noble",
    label: "Noble Gases",
    shortNote: "Grp 18",
    accent: "#be185d",
    lightBg: "#fdedf3",
    lightText: "#9d174d",
    darkBg: "rgba(244,114,182,0.16)",
    darkText: "#f9a8d4",
    match: (el) => el.category === "noble-gas",
  },
  {
    id: "metalloid",
    label: "Metalloids",
    accent: "#a15a07",
    lightBg: "#fdf6e3",
    lightText: "#92400e",
    darkBg: "rgba(251,191,36,0.16)",
    darkText: "#fcd34d",
    match: (el) => el.category === "metalloid",
  },
  {
    id: "post-transition",
    label: "Post-Transition",
    accent: "#0b6e44",
    lightBg: "#e8f8f0",
    lightText: "#065f46",
    darkBg: "rgba(52,211,153,0.16)",
    darkText: "#6ee7b7",
    match: (el) => el.category === "post-transition",
  },
  {
    id: "nonmetal",
    label: "Nonmetals",
    accent: "#1d5fc9",
    lightBg: "#eef6ff",
    lightText: "#1d4ed8",
    darkBg: "rgba(56,189,248,0.16)",
    darkText: "#7dd3fc",
    match: (el) => el.category === "nonmetal",
  },
  {
    id: "lanthanide",
    label: "Lanthanides",
    shortNote: "4f",
    accent: "#0c4f78",
    lightBg: "#e8f4fc",
    lightText: "#0c4a6e",
    darkBg: "rgba(96,165,250,0.16)",
    darkText: "#93c5fd",
    match: (el) => el.category === "lanthanide",
  },
  {
    id: "actinide",
    label: "Actinides",
    shortNote: "5f",
    accent: "#c2410c",
    lightBg: "#fff1e6",
    lightText: "#9a3412",
    darkBg: "rgba(251,146,60,0.16)",
    darkText: "#fdba74",
    match: (el) => el.category === "actinide",
  },
];

const BLOCK_STYLES: Record<ElementBlock, PastelStyle> = {
  s: PT_CATEGORY_STYLES["alkaline-earth"],
  p: PT_CATEGORY_STYLES["post-transition"],
  d: PT_CATEGORY_STYLES["transition-metal"],
  f: PT_CATEGORY_STYLES["lanthanide"],
};

const VALENCY_STYLES: Record<number, PastelStyle> = {
  0: PT_CATEGORY_STYLES["superheavy"],
  1: PT_CATEGORY_STYLES["alkali-metal"],
  2: PT_CATEGORY_STYLES["nonmetal"],
  3: PT_CATEGORY_STYLES["post-transition"],
  4: PT_CATEGORY_STYLES["metalloid"],
  5: PT_CATEGORY_STYLES["transition-metal"],
};

const STORAGE_KEY = "jee_periodic_table_prefs_v2";

function loadPrefs(): { trend: TrendMode; block: ElementBlock | null; family: string | null } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return { trend: "category", block: null, family: null };
}

function heatStyle(val: number | null, min: number, max: number, isDark: boolean) {
  if (val === null) {
    return {
      bg: isDark ? "rgba(148,163,184,0.1)" : "#f1f3f5",
      text: isDark ? "#94a3b8" : "#64748b",
      border: isDark ? "rgba(148,163,184,0.2)" : "#e2e8f0",
    };
  }
  const t = Math.min(1, Math.max(0, (val - min) / (max - min)));
  const hue = Math.round((1 - t) * 215);
  return {
    bg: isDark ? `hsla(${hue}, 70%, 50%, 0.22)` : `hsl(${hue}, 82%, 93%)`,
    text: isDark ? `hsl(${hue}, 85%, 78%)` : `hsl(${hue}, 75%, 28%)`,
    border: isDark ? `hsla(${hue}, 70%, 60%, 0.35)` : `hsl(${hue}, 70%, 84%)`,
  };
}

// PT.png exact placement: La (57) & Ac (89) stay in col 3; Ce–Lu (58–71) & Th–Lr (90–103) sit cleanly in rows 9–10 cols 4–17
function getGridPos(el: JeeElement): { row: number; col: number } {
  if (el.z === 57) return { row: 6, col: 3 };
  if (el.z === 89) return { row: 7, col: 3 };
  if (el.z >= 58 && el.z <= 71) return { row: 9, col: 4 + (el.z - 58) };
  if (el.z >= 90 && el.z <= 103) return { row: 10, col: 4 + (el.z - 90) };
  return { row: el.period, col: el.group ?? 1 };
}

interface PeriodicGridProps {
  onOpenSheet: (el: JeeElement) => void;
}

export function PeriodicGrid({ onOpenSheet }: PeriodicGridProps) {
  const { theme } = useAppContext();
  const isDark = theme === "dark";

  const initial = useMemo(loadPrefs, []);
  const [trend, setTrend] = useState<TrendMode>(initial.trend);
  const [lockedBlock, setLockedBlock] = useState<ElementBlock | null>(initial.block);
  const [hoveredBlock, setHoveredBlock] = useState<ElementBlock | null>(null);
  const [lockedFamily, setLockedFamily] = useState<string | null>(initial.family);
  const [hoveredFamily, setHoveredFamily] = useState<string | null>(null);
  const [lockedGroup, setLockedGroup] = useState<number | null>(null);
  const [hoveredGroup, setHoveredGroup] = useState<number | null>(null);
  const [showIeExceptions, setShowIeExceptions] = useState(false);

  const [hoveredEl, setHoveredEl] = useState<JeeElement | null>(null);
  const [selectedEl, setSelectedEl] = useState<JeeElement>(JEE_ELEMENTS[0]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ trend, block: lockedBlock, family: lockedFamily })
      );
    } catch {}
  }, [trend, lockedBlock, lockedFamily]);

  const activeBlock = hoveredBlock ?? lockedBlock;
  const activeFamilyId = hoveredFamily ?? lockedFamily;
  const activeFamilyObj = useMemo(
    () => FAMILY_FILTERS.find((f) => f.id === activeFamilyId) ?? null,
    [activeFamilyId]
  );
  const activeGroup = hoveredGroup ?? lockedGroup;
  const previewEl = hoveredEl ?? selectedEl;

  const isDimmed = (el: JeeElement): boolean => {
    if (activeBlock && el.block !== activeBlock) return true;
    if (activeFamilyObj && !activeFamilyObj.match(el)) return true;
    if (activeGroup !== null && el.group !== activeGroup) return true;
    if (trend === "ie1" && showIeExceptions && !el.ieExceptionNote) return true;
    return false;
  };

  const getTileColors = (el: JeeElement): { bg: string; text: string; border: string } => {
    switch (trend) {
      case "category": {
        const st = getElementVisualStyle(el);
        return isDark
          ? { bg: st.darkBg, text: st.darkText, border: st.darkBorder }
          : { bg: st.lightBg, text: st.lightText, border: st.lightBorder };
      }
      case "block": {
        const st = BLOCK_STYLES[el.block];
        return isDark
          ? { bg: st.darkBg, text: st.darkText, border: st.darkBorder }
          : { bg: st.lightBg, text: st.lightText, border: st.lightBorder };
      }
      case "valency": {
        const st = VALENCY_STYLES[Math.min(5, el.valency)] ?? PT_CATEGORY_STYLES["transition-metal"];
        return isDark
          ? { bg: st.darkBg, text: st.darkText, border: st.darkBorder }
          : { bg: st.lightBg, text: st.lightText, border: st.lightBorder };
      }
      case "size":
        return heatStyle(el.radiusPm, 31, 298, isDark);
      case "en":
        return heatStyle(el.enPauling, 0.7, 4.0, isDark);
      case "ie1":
        return heatStyle(el.ie1KjMol, 375, 2375, isDark);
      case "ea":
        return heatStyle(el.eaKjMol, -120, 350, isDark);
    }
  };

  const getTileBadge = (el: JeeElement): string | null => {
    if (trend === "size") return el.radiusPm ? `${el.radiusPm}` : "—";
    if (trend === "valency") return `V${el.valency}`;
    if (trend === "en") return el.enPauling !== null ? el.enPauling.toFixed(1) : "—";
    if (trend === "ie1") return el.ie1KjMol ? `${el.ie1KjMol}` : "—";
    if (trend === "ea") return el.eaKjMol !== null ? `${Math.round(el.eaKjMol)}` : "—";
    if (trend === "block") return el.block;
    return null;
  };

  const previewStyle = getElementVisualStyle(previewEl);
  const hasFilter = Boolean(lockedBlock || lockedFamily || lockedGroup !== null || showIeExceptions);

  return (
    <div
      className={`rounded-3xl border p-4 sm:p-6 space-y-4 transition-colors duration-300 shadow-sm ${
        isDark
          ? "bg-[#0d1017] border-white/10 text-slate-100"
          : "bg-white border-slate-200/80 text-slate-900"
      }`}
    >
      {/* Top Toolbar: Trend Switcher + Block Pills */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className={`flex flex-wrap items-center gap-1 p-1 rounded-2xl border ${
            isDark ? "bg-white/5 border-white/10" : "bg-slate-100/80 border-slate-200/70"
          }`}
        >
          {TREND_OPTIONS.map((opt) => {
            const active = trend === opt.id;
            return (
              <button
                key={opt.id}
                onClick={() => setTrend(opt.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  active
                    ? isDark
                      ? "bg-white text-slate-950 shadow-sm"
                      : "bg-white text-slate-900 shadow-sm"
                    : isDark
                    ? "text-slate-300 hover:text-white hover:bg-white/10"
                    : "text-slate-600 hover:text-slate-900 hover:bg-white/60"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* Right: Block quick filter + IE1 exceptions + Clear */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            className={`flex items-center gap-1 px-2 py-1 rounded-xl border text-xs ${
              isDark ? "bg-white/5 border-white/10" : "bg-slate-50 border-slate-200"
            }`}
          >
            <span className={`font-semibold uppercase tracking-wider text-[10px] mr-1 ${isDark ? "text-slate-400" : "text-slate-500"}`}>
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
                  className={`w-6 h-6 rounded-lg font-serif italic font-bold text-xs transition-all cursor-pointer ${
                    active
                      ? isDark
                        ? "bg-white text-slate-950 shadow"
                        : "bg-slate-900 text-white shadow"
                      : isDark
                      ? "text-slate-300 hover:bg-white/10"
                      : "text-slate-600 hover:bg-slate-200/70"
                  }`}
                >
                  {b}
                </button>
              );
            })}
          </div>

          {trend === "ie1" && (
            <button
              onClick={() => setShowIeExceptions((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer transition-all ${
                showIeExceptions
                  ? "bg-amber-500/15 border-amber-500/50 text-amber-600 dark:text-amber-300"
                  : isDark
                  ? "bg-white/5 border-white/10 text-slate-300 hover:border-amber-400/50"
                  : "bg-white border-slate-200 text-slate-700 hover:border-amber-400"
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              IE₁ Exceptions
            </button>
          )}

          {hasFilter && (
            <button
              onClick={() => {
                setLockedBlock(null);
                setLockedFamily(null);
                setLockedGroup(null);
                setShowIeExceptions(false);
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                isDark
                  ? "bg-white/10 hover:bg-white/20 text-white"
                  : "bg-slate-900 hover:bg-slate-800 text-white"
              }`}
            >
              Clear Filter
            </button>
          )}
        </div>
      </div>

      {/* Heatmap Legend */}
      {(trend === "size" || trend === "en" || trend === "ie1" || trend === "ea") && (
        <div className="flex items-center justify-end gap-2 text-xs">
          <span className={`font-mono ${isDark ? "text-slate-400" : "text-slate-500"}`}>
            {trend === "size" ? "31 pm" : trend === "en" ? "0.7" : trend === "ie1" ? "375 kJ/mol" : "−120 kJ/mol"}
          </span>
          <div
            className="h-2 w-32 rounded-full"
            style={{
              background: isDark
                ? "linear-gradient(90deg, hsla(215,75%,55%,0.65), hsla(150,75%,50%,0.65), hsla(60,80%,55%,0.7), hsla(0,80%,60%,0.75))"
                : "linear-gradient(90deg, hsl(215,82%,80%), hsl(150,75%,78%), hsl(60,85%,76%), hsl(0,82%,78%))",
            }}
          />
          <span className={`font-mono ${isDark ? "text-slate-400" : "text-slate-500"}`}>
            {trend === "size" ? "298 pm" : trend === "en" ? "4.0" : trend === "ie1" ? "2375 kJ/mol" : "350 kJ/mol"}
          </span>
        </div>
      )}

      {/* ── FAMILY / CATEGORY SPOTLIGHT PILLS (Hover or Tap to isolate!) ── */}
      <div className="flex flex-wrap items-center gap-1.5 pb-1">
        <span className={`inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider mr-1 ${isDark ? "text-slate-400" : "text-slate-500"}`}>
          <Sparkles className="w-3 h-3" /> Families:
        </span>
        {FAMILY_FILTERS.map((fam) => {
          const isActive = activeFamilyId === fam.id;
          return (
            <button
              key={fam.id}
              onMouseEnter={() => setHoveredFamily(fam.id)}
              onMouseLeave={() => setHoveredFamily(null)}
              onClick={() => setLockedFamily((cur) => (cur === fam.id ? null : fam.id))}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-all duration-150 cursor-pointer flex items-center gap-1 ${
                isActive ? "scale-105 shadow-sm ring-1" : "hover:scale-[1.03]"
              }`}
              style={{
                backgroundColor: isActive
                  ? fam.accent
                  : isDark
                  ? fam.darkBg
                  : fam.lightBg,
                color: isActive
                  ? "#ffffff"
                  : isDark
                  ? fam.darkText
                  : fam.lightText,
                borderColor: isActive ? fam.accent : isDark ? "rgba(255,255,255,0.08)" : "transparent",
              }}
            >
              <span>{fam.label}</span>
              {fam.shortNote && (
                <span className={`text-[9px] font-medium ${isActive ? "text-white/80" : "opacity-65"}`}>
                  {fam.shortNote}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ── MAIN 18-COLUMN PASTEL PERIODIC TABLE (PT.png EXACT STYLE) ───── */}
      <div className="overflow-x-auto pb-2 -mx-1 px-1">
        <div
          className="grid gap-[5px] sm:gap-[6px] min-w-[1060px] items-stretch"
          style={{
            gridTemplateColumns: "repeat(18, minmax(54px, 1fr))",
            gridTemplateRows: "22px repeat(7, 68px) 16px 68px 68px",
          }}
        >
          {/* Subtle Group Numbers 1–18 */}
          {Array.from({ length: 18 }, (_, i) => i + 1).map((g) => {
            const lit = (hoveredEl?.group ?? activeGroup) === g;
            return (
              <button
                key={`grp-${g}`}
                style={{ gridRow: 1, gridColumn: g }}
                onMouseEnter={() => setHoveredGroup(g)}
                onMouseLeave={() => setHoveredGroup(null)}
                onClick={() => setLockedGroup((cur) => (cur === g ? null : g))}
                className={`text-[10px] font-bold rounded-md transition-colors cursor-pointer ${
                  lit
                    ? isDark
                      ? "bg-white/15 text-white"
                      : "bg-slate-900 text-white"
                    : isDark
                    ? "text-slate-500 hover:text-slate-200"
                    : "text-slate-400 hover:text-slate-800"
                }`}
                title={`Filter Group ${g}`}
              >
                {g}
              </button>
            );
          })}

          {/* Compact Live Preview Card tucked cleanly into the empty s/d gap (Rows 2–4, Cols 3–12) */}
          <div
            style={{
              gridRow: "2 / 4",
              gridColumn: "3 / 13",
              backgroundColor: isDark ? previewStyle.darkBg : previewStyle.lightBg,
              borderColor: isDark ? previewStyle.darkBorder : previewStyle.lightBorder,
            }}
            className="rounded-2xl border px-4 py-3 mx-1 flex items-center justify-between gap-4 transition-all duration-200"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div
                className="w-16 h-16 rounded-2xl flex flex-col items-center justify-center shrink-0 relative border"
                style={{
                  backgroundColor: isDark ? "rgba(0,0,0,0.28)" : "rgba(255,255,255,0.75)",
                  borderColor: isDark ? previewStyle.darkBorder : previewStyle.lightBorder,
                  color: isDark ? previewStyle.darkText : previewStyle.lightText,
                }}
              >
                <span className="absolute top-1.5 left-2 text-[9px] font-bold opacity-80">
                  {previewEl.z}
                </span>
                <span className="text-2xl font-bold leading-none mt-1">{previewEl.symbol}</span>
                <span className="text-[9px] font-mono opacity-75 mt-0.5">{previewEl.mass}</span>
              </div>

              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className="text-base font-extrabold tracking-tight truncate"
                    style={{ color: isDark ? previewStyle.darkText : previewStyle.lightText }}
                  >
                    {previewEl.name}
                  </span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      isDark ? "bg-white/10 text-slate-200" : "bg-white/80 text-slate-700"
                    }`}
                  >
                    {previewEl.categoryLabel}
                  </span>
                  {previewEl.isException && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300">
                      Aufbau ★
                    </span>
                  )}
                </div>
                <div
                  className={`text-xs font-mono font-semibold truncate ${
                    isDark ? "text-slate-200" : "text-slate-700"
                  }`}
                >
                  {previewEl.config}
                </div>
                <div
                  className={`flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] ${
                    isDark ? "text-slate-400" : "text-slate-600"
                  }`}
                >
                  <span>Grp {previewEl.group ?? "f"} · Per {previewEl.period} · {previewEl.block}-block</span>
                  <span>EN: <strong>{previewEl.enPauling ?? "—"}</strong></span>
                  <span>IE₁: <strong>{previewEl.ie1KjMol ?? "—"}</strong></span>
                  <span>Ox: <strong>{previewEl.commonOxStates.join(", ")}</strong></span>
                </div>
              </div>
            </div>

            <button
              onClick={() => onOpenSheet(previewEl)}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-sm hover:scale-[1.03] active:scale-95 ${
                isDark
                  ? "bg-white text-slate-950 hover:bg-slate-200"
                  : "bg-slate-900 text-white hover:bg-slate-800"
              }`}
            >
              <Atom className="w-3.5 h-3.5" />
              <span>3D &amp; JEE Info</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* All 118 Element Tiles matching PT.png */}
          {JEE_ELEMENTS.map((el) => {
            const { row, col } = getGridPos(el);
            const gridRow = row + 1; // offset by group header row
            const dimmed = isDimmed(el);
            const isSel = selectedEl.z === el.z;
            const colors = getTileColors(el);
            const badge = getTileBadge(el);

            return (
              <button
                key={el.z}
                style={{
                  gridRow,
                  gridColumn: col,
                  backgroundColor: colors.bg,
                  color: colors.text,
                  borderColor: isSel && !dimmed ? colors.text : colors.border,
                }}
                onMouseEnter={() => setHoveredEl(el)}
                onMouseLeave={() => setHoveredEl(null)}
                onClick={() => {
                  setSelectedEl(el);
                  onOpenSheet(el);
                }}
                className={`group rounded-[10px] border px-1.5 pt-1 pb-1.5 flex flex-col justify-between items-center relative transition-all duration-200 cursor-pointer select-none overflow-hidden ${
                  dimmed
                    ? "opacity-15 grayscale-[70%] scale-[0.95]"
                    : "opacity-100 hover:scale-[1.12] hover:z-30 hover:shadow-lg"
                } ${isSel && !dimmed ? "ring-2 ring-offset-0 z-20" : ""}`}
                title={`${el.z} ${el.name} (${el.symbol}) — Tap for 3D Model & JEE Info`}
              >
                {/* Top row: Atomic Number + optional Trend Badge */}
                <div className="w-full flex items-center justify-between leading-none">
                  <span className="text-[10px] font-bold opacity-85">{el.z}</span>
                  {badge ? (
                    <span className="text-[8.5px] font-mono font-bold opacity-90">{badge}</span>
                  ) : el.isException ? (
                    <span className="text-[8px] font-bold text-amber-500" title="Aufbau exception">★</span>
                  ) : null}
                </div>

                {/* Center: Bold Element Symbol */}
                <span className="text-[22px] sm:text-[23px] font-medium leading-none tracking-tight my-auto">
                  {el.symbol}
                </span>

                {/* Bottom: Element Name */}
                <span className="w-full text-center text-[8.5px] font-semibold leading-tight truncate opacity-95">
                  {el.name}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Subtle Bottom Hint */}
      <div className={`flex flex-wrap items-center justify-between gap-2 text-[11px] pt-2 border-t ${isDark ? "border-white/10 text-slate-400" : "border-slate-200/70 text-slate-500"}`}>
        <span>Hover or tap any <strong>family chip</strong> above to highlight only that group and fade others.</span>
        <span>Tap any element for its <strong>interactive 3D model</strong>, electronic configuration &amp; <strong>JEE Main/Adv notes</strong>.</span>
      </div>
    </div>
  );
}
