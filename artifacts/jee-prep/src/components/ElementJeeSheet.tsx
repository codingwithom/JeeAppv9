import React, { useEffect, useState } from "react";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  Sparkles,
  Orbit,
  Grid3x3,
  FlaskConical,
} from "lucide-react";
import { type JeeElement } from "@/data/elements";
import {
  getAtomicMassPair,
  getElementCrystalInfo,
  getElementVseprProfile,
} from "@/data/elementStructures";
import { getElementVisualStyle } from "./PeriodicGrid";
import { ElementModel3D, type ElementModelMode } from "./ElementModel3D";
import { useAppContext } from "@/context/AppContext";

interface ElementJeeSheetProps {
  element: JeeElement;
  onBack: () => void;
  onNavigate: (z: number) => void;
}

function getFamilyBadge(el: JeeElement): string {
  if (el.group === 1 && el.z > 1) return "Alkali Metal Family (Grp 1)";
  if (el.group === 2) return "Alkaline Earth Family (Grp 2)";
  if (el.group === 13) return "Boron Family / Icosagens (Grp 13)";
  if (el.group === 14) return "Carbon Family / Crystallogens (Grp 14)";
  if (el.group === 15) return "Pnictogens / Nitrogen Family (Grp 15)";
  if (el.group === 16) return "Chalcogens / Oxygen Family (Grp 16)";
  if (el.group === 17) return "Halogens (Grp 17)";
  if (el.group === 18) return "Noble Gases / Aerogens (Grp 18)";
  return el.categoryLabel;
}

export function ElementJeeSheet({ element, onBack, onNavigate }: ElementJeeSheetProps) {
  const { theme } = useAppContext();
  const isDark = theme === "dark";
  const [modelMode, setModelMode] = useState<ElementModelMode>("orbital3d");

  const st = getElementVisualStyle(element);
  const massPair = getAtomicMassPair(element.z, element.mass);
  const crystal = getElementCrystalInfo(element);
  const vsepr = getElementVseprProfile(element);
  const neutrons = Math.max(0, Math.round(element.mass) - element.z);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onBack();
      else if (e.key === "ArrowLeft" && element.z > 1) onNavigate(element.z - 1);
      else if (e.key === "ArrowRight" && element.z < 118) onNavigate(element.z + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [element.z, onBack, onNavigate]);

  const cardClass = isDark
    ? "rounded-2xl bg-[#141822] border border-white/10 p-5 sm:p-6 shadow-lg"
    : "rounded-2xl bg-slate-50/80 border border-slate-200/80 p-5 sm:p-6 shadow-sm";

  const sectionLabel = isDark
    ? "inline-block px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-white/10 text-slate-200 border border-white/10"
    : "inline-block px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-white text-slate-700 border border-slate-200 shadow-xs";

  const tileBg = isDark ? st.darkBg : st.lightBg;
  const tileText = isDark ? st.darkText : st.lightText;
  const tileBorder = isDark ? st.darkBorder : st.lightBorder;

  return (
    <div
      className={`relative rounded-3xl border p-5 sm:p-8 animate-in fade-in duration-200 transition-colors ${
        isDark
          ? "bg-[#0d1017] border-white/10 text-slate-100"
          : "bg-white border-slate-200/80 text-slate-900"
      }`}
    >
      {/* Top Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <button
          onClick={onBack}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl border text-sm font-semibold transition-colors cursor-pointer ${
            isDark
              ? "bg-white/5 hover:bg-white/10 border-white/10 text-slate-100"
              : "bg-slate-100 hover:bg-slate-200/80 border-slate-200 text-slate-800"
          }`}
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Periodic Table
        </button>

        <div className="flex items-center gap-2.5">
          <button
            disabled={element.z <= 1}
            onClick={() => onNavigate(element.z - 1)}
            className={`w-10 h-10 rounded-full disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center shadow-sm transition-transform active:scale-95 cursor-pointer ${
              isDark
                ? "bg-white text-slate-950 hover:bg-slate-200"
                : "bg-slate-900 text-white hover:bg-slate-800"
            }`}
            title="Previous element (←)"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <span className={`text-xs font-mono font-bold px-1.5 ${isDark ? "text-slate-400" : "text-slate-500"}`}>
            {element.z} / 118
          </span>
          <button
            disabled={element.z >= 118}
            onClick={() => onNavigate(element.z + 1)}
            className={`w-10 h-10 rounded-full disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center shadow-sm transition-transform active:scale-95 cursor-pointer ${
              isDark
                ? "bg-white text-slate-950 hover:bg-slate-200"
                : "bg-slate-900 text-white hover:bg-slate-800"
            }`}
            title="Next element (→)"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: Element Hero Card + Both Mass Numbers + Oxidation States */}
        <div className="lg:col-span-4 space-y-5">
          <div className={cardClass}>
            <div className="flex items-center justify-between gap-2 border-b pb-3 mb-5" style={{ borderColor: isDark ? "rgba(255,255,255,0.1)" : "#e2e8f0" }}>
              <span className="text-sm font-extrabold tracking-[0.16em] uppercase">{element.name}</span>
              <span
                className="text-[10px] font-bold px-2.5 py-0.5 rounded-full border"
                style={{ backgroundColor: tileBg, color: tileText, borderColor: tileBorder }}
              >
                {element.block}-block
              </span>
            </div>

            <div className="flex items-center justify-center gap-5">
              <div
                className="w-32 h-32 rounded-2xl border-2 flex flex-col items-center justify-center relative shrink-0 shadow-sm"
                style={{ backgroundColor: tileBg, borderColor: tileBorder, color: tileText }}
              >
                <span className="absolute top-2.5 left-3 text-sm font-bold opacity-85">
                  {element.z}
                </span>
                <span className="text-5xl font-semibold tracking-tight leading-none">
                  {element.symbol}
                </span>
                <span className="text-[11px] font-semibold mt-1 opacity-90">
                  A ≈ {massPair.rough}
                </span>
              </div>

              <div className="space-y-3 text-sm min-w-[96px]">
                <div className="flex items-center justify-between gap-3">
                  <span className={isDark ? "text-slate-400" : "text-slate-500"}>Group</span>
                  <span className="font-bold">{element.group ?? "f"}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className={isDark ? "text-slate-400" : "text-slate-500"}>Period</span>
                  <span className="font-bold">{element.period}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className={isDark ? "text-slate-400" : "text-slate-500"}>Phase</span>
                  <span className="font-bold">{element.phase}</span>
                </div>
              </div>
            </div>

            {/* Both Actual & Rough/Est. Atomic Mass Numbers */}
            <div className="grid grid-cols-2 gap-2.5 mt-5">
              <div className={`rounded-xl border p-3 ${isDark ? "bg-white/5 border-white/10" : "bg-white border-slate-200/80"}`}>
                <div className={`text-[10px] font-bold uppercase tracking-wider ${isDark ? "text-slate-400" : "text-slate-500"}`}>
                  Actual Mass
                </div>
                <div className="text-base font-extrabold font-mono mt-0.5">{massPair.actual}</div>
              </div>
              <div className="rounded-xl border p-3" style={{ backgroundColor: tileBg, borderColor: tileBorder }}>
                <div className="text-[10px] font-bold uppercase tracking-wider opacity-80" style={{ color: tileText }}>
                  Est. Mass No. (A)
                </div>
                <div className="text-base font-extrabold font-mono mt-0.5" style={{ color: tileText }}>
                  {massPair.rough}
                  {massPair.note && <span className="text-[9px] font-sans font-semibold ml-1 opacity-75">({massPair.note})</span>}
                </div>
              </div>
            </div>

            {/* Protons / Neutrons / Electrons */}
            <div className="grid grid-cols-3 gap-2 text-center mt-4 pt-4 border-t" style={{ borderColor: isDark ? "rgba(255,255,255,0.1)" : "#e2e8f0" }}>
              {[
                { label: "Protons", val: element.z },
                { label: "Neutrons", val: neutrons },
                { label: "Electrons", val: element.z },
              ].map((item) => (
                <div key={item.label} className={`rounded-xl py-2.5 ${isDark ? "bg-white/5" : "bg-white border border-slate-200/70"}`}>
                  <div className={`text-[11px] ${isDark ? "text-slate-400" : "text-slate-500"}`}>{item.label}</div>
                  <div className="text-xl font-extrabold mt-0.5 tabular-nums">{item.val}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Oxidation States */}
          <div className={`${cardClass} space-y-4`}>
            <span className={sectionLabel}>Oxidation States</span>
            <div className="flex flex-wrap gap-2">
              {element.oxidationStates.map((ox) => {
                const isCommon = element.commonOxStates.includes(ox);
                return (
                  <span
                    key={ox}
                    className={`px-3.5 py-1.5 rounded-xl text-sm font-mono border transition-colors ${
                      isCommon
                        ? "font-bold shadow-xs"
                        : isDark
                        ? "text-slate-300 bg-white/5 border-white/10"
                        : "text-slate-600 bg-white border-slate-200"
                    }`}
                    style={
                      isCommon
                        ? { backgroundColor: tileBg, borderColor: tileText, color: tileText }
                        : undefined
                    }
                  >
                    {ox}
                  </span>
                );
              })}
            </div>
            <p className={`text-xs leading-relaxed ${isDark ? "text-slate-400" : "text-slate-600"}`}>
              Highlighted states are most common / stable.
              {element.block === "p" && element.period >= 6 && (
                <span className="text-amber-600 dark:text-amber-300 font-medium">
                  {" "}Inert pair effect stabilizes the lower state (+{element.valency === 3 ? 1 : element.valency - 2}).
                </span>
              )}
              {element.category === "lanthanide" && (
                <span className="text-amber-600 dark:text-amber-300 font-medium">
                  {" "}+3 is the dominant stable oxidation state across Lanthanides.
                </span>
              )}
            </p>
          </div>
        </div>

        {/* RIGHT 2 COLUMNS: Interactive 3D Models (3D Atom | Crystal Lattice | VBT/VSEPR) + Properties + Notes */}
        <div className="lg:col-span-8 space-y-5">
          <div className={`${cardClass} grid grid-cols-1 md:grid-cols-12 gap-6 items-start`}>
            {/* Left Info matching active 3D Mode */}
            <div className="md:col-span-6 space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className={sectionLabel}>Electronic Config &amp; Family</span>
                {element.isException && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/40">
                    <AlertTriangle className="w-3 h-3" /> Aufbau Exception
                  </span>
                )}
              </div>

              <div className="rounded-xl border px-3.5 py-3" style={{ backgroundColor: tileBg, borderColor: tileBorder }}>
                <div className={`text-[10px] font-bold uppercase tracking-wider mb-1 ${isDark ? "text-slate-300" : "text-slate-600"}`}>
                  Full Subshell Configuration
                </div>
                <div className="text-base sm:text-lg font-mono font-bold break-words" style={{ color: tileText }}>
                  {element.config}
                </div>
              </div>

              <div className="space-y-2 text-sm">
                <div className="flex justify-between gap-4 border-b pb-2" style={{ borderColor: isDark ? "rgba(255,255,255,0.08)" : "#e2e8f0" }}>
                  <span className={isDark ? "text-slate-400" : "text-slate-500"}>Family</span>
                  <span className="font-semibold text-right">{getFamilyBadge(element)}</span>
                </div>
                <div className="flex justify-between gap-4 border-b pb-2" style={{ borderColor: isDark ? "rgba(255,255,255,0.08)" : "#e2e8f0" }}>
                  <span className={isDark ? "text-slate-400" : "text-slate-500"}>Shells (K, L, M…)</span>
                  <span className="font-mono font-semibold">{element.shells.join(", ")}</span>
                </div>
                <div className="flex justify-between gap-4 border-b pb-2" style={{ borderColor: isDark ? "rgba(255,255,255,0.08)" : "#e2e8f0" }}>
                  <span className={isDark ? "text-slate-400" : "text-slate-500"}>Crystal Lattice</span>
                  <span className="font-semibold">{crystal.name} ({crystal.shortCode})</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className={isDark ? "text-slate-400" : "text-slate-500"}>VBT / VSEPR</span>
                  <span className="font-semibold">{vsepr.example} · {vsepr.hybridization}</span>
                </div>
              </div>
            </div>

            {/* Interactive 3D Viewport */}
            <div className="md:col-span-6 flex flex-col items-center space-y-3">
              <div
                className={`relative w-full h-56 rounded-2xl border flex items-center justify-center overflow-hidden ${
                  isDark ? "bg-[#0a0d14] border-white/10" : "bg-white border-slate-200/80 shadow-inner"
                }`}
              >
                <ElementModel3D
                  mode={modelMode}
                  shells={element.shells}
                  latticeKind={crystal.kind}
                  vsepr={vsepr}
                  accentColor={st.accent}
                  isDark={isDark}
                  className="w-full h-full"
                />
                <div className={`absolute bottom-2 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full text-[10px] font-medium pointer-events-none ${isDark ? "bg-black/55 text-slate-300" : "bg-white/90 text-slate-500 border border-slate-200/70"}`}>
                  Drag to rotate · Scroll to zoom
                </div>
              </div>

              {/* 3 Distinct Interactive Model Switcher Tabs */}
              <div className={`flex items-center gap-1 p-1 rounded-xl border ${isDark ? "bg-white/5 border-white/10" : "bg-white border-slate-200"}`}>
                {[
                  { id: "orbital3d" as ElementModelMode, label: "3D Atom", icon: Orbit },
                  { id: "crystal" as ElementModelMode, label: `Crystal (${crystal.shortCode})`, icon: Grid3x3 },
                  { id: "vsepr" as ElementModelMode, label: "VBT / VSEPR", icon: FlaskConical },
                ].map((m) => {
                  const Icon = m.icon;
                  const active = modelMode === m.id;
                  return (
                    <button
                      key={m.id}
                      onClick={() => setModelMode(m.id)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                        active
                          ? isDark
                            ? "bg-white text-slate-950 shadow-sm"
                            : "bg-slate-900 text-white shadow-sm"
                          : isDark
                          ? "text-slate-400 hover:text-white"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {m.label}
                    </button>
                  );
                })}
              </div>

              {/* Context-Sensitive Structure Info Box */}
              {modelMode === "crystal" && (
                <div className={`w-full rounded-xl border p-3 text-xs space-y-1 ${isDark ? "bg-white/5 border-white/10" : "bg-white border-slate-200/80"}`}>
                  <div className="flex flex-wrap justify-between gap-2 font-semibold">
                    <span>{crystal.name}</span>
                    <span className={isDark ? "text-slate-400" : "text-slate-500"}>
                      Z = {crystal.atomsPerCell} · CN = {crystal.coordination} · {crystal.packingEfficiency}
                    </span>
                  </div>
                  <p className={isDark ? "text-slate-400" : "text-slate-600"}>{crystal.note}</p>
                </div>
              )}

              {modelMode === "vsepr" && (
                <div className={`w-full rounded-xl border p-3 text-xs space-y-1 ${isDark ? "bg-white/5 border-white/10" : "bg-white border-slate-200/80"}`}>
                  <div className="flex flex-wrap justify-between gap-2 font-semibold">
                    <span>{vsepr.example} — {vsepr.geometry}</span>
                    <span className="text-amber-600 dark:text-amber-300">{vsepr.hybridization} · {vsepr.bondAngle}</span>
                  </div>
                  <p className={isDark ? "text-slate-400" : "text-slate-600"}>
                    BP = {vsepr.bp}, LP = {vsepr.lp} (orange lobes = lone pairs). {vsepr.note}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Periodic Properties Snapshot */}
          <div className={`${cardClass} space-y-4`}>
            <span className={sectionLabel}>Class 11–12 Periodic Properties</span>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
              {[
                { label: "Atomic Radius", value: element.radiusPm ? `${element.radiusPm} pm` : "N/A", note: "Covalent / calc." },
                { label: "Valency", value: String(element.valency), note: "Primary / group" },
                { label: "Pauling EN", value: element.enPauling !== null ? element.enPauling.toFixed(2) : "N/A", note: "F = 3.98 max" },
                { label: "1st IE (IE₁)", value: element.ie1KjMol ? `${element.ie1KjMol}` : "N/A", note: "kJ/mol" },
                { label: "Electron Affinity", value: element.eaKjMol !== null ? `${element.eaKjMol}` : "N/A", note: "kJ/mol (ΔE)" },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className={`rounded-xl border p-3.5 space-y-1 ${
                    isDark ? "bg-[#0e1118] border-white/10" : "bg-white border-slate-200/80"
                  }`}
                >
                  <div className={`text-[11px] font-medium ${isDark ? "text-slate-400" : "text-slate-500"}`}>{stat.label}</div>
                  <div className="text-lg font-extrabold font-mono">{stat.value}</div>
                  <div className={`text-[10px] ${isDark ? "text-slate-500" : "text-slate-400"}`}>{stat.note}</div>
                </div>
              ))}
            </div>

            {element.ieExceptionNote && (
              <div className="text-xs text-amber-700 dark:text-amber-300 bg-amber-500/12 border border-amber-500/35 rounded-xl px-3.5 py-2.5 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span><strong>JEE IE₁ Anomaly:</strong> {element.ieExceptionNote}</span>
              </div>
            )}
          </div>

          {/* JEE Main, Advanced & NCERT Must-Knows */}
          <div className={`${cardClass} space-y-4`}>
            <div className="flex items-center gap-2">
              <span className={sectionLabel}>JEE Main · Advanced &amp; Class 11–12 Key Notes</span>
              <Sparkles className="w-4 h-4 text-sky-500" />
            </div>
            <ul className={`space-y-2.5 text-sm leading-relaxed list-disc list-inside ${isDark ? "text-slate-200" : "text-slate-700"}`}>
              {element.jeeNotes.map((note, idx) => (
                <li key={idx}>{note}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
