import React, { useEffect } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, AlertTriangle, Sparkles } from "lucide-react";
import { CATEGORY_CONFIG, type JeeElement } from "@/data/elements";
import { BohrPreview3D } from "./BohrPreview3D";

interface ElementJeeSheetProps {
  element: JeeElement;
  onBack: () => void;
  onNavigate: (z: number) => void;
}

/**
 * Exam-Only Full Element Detail View (JEE Main, JEE Advanced & Class 12 Board).
 * Renders ONLY the 4 high-yield cards:
 *   1. Identity & Shell Structure (with rotating Bohr model & Aufbau exception badge)
 *   2. Periodic Properties Snapshot (Radius, Valency, EN, IE1, EA + 1-line note)
 *   3. Oxidation States (common bolded + anomalous/inert-pair states)
 *   4. NCERT / Board & JEE Must-Knows (concise bullets)
 * Zero history, applications, abundance, photos, isotopes, spectra, or CAS/PubChem IDs.
 */
export function ElementJeeSheet({ element, onBack, onNavigate }: ElementJeeSheetProps) {
  const cat = CATEGORY_CONFIG[element.category];
  const neutrons = Math.max(0, Math.round(element.mass) - element.z);

  // Keyboard shortcuts: Esc to return, Left/Right arrows for Z-1 / Z+1
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onBack();
      else if (e.key === "ArrowLeft" && element.z > 1) onNavigate(element.z - 1);
      else if (e.key === "ArrowRight" && element.z < 118) onNavigate(element.z + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [element.z, onBack, onNavigate]);

  const cardClass =
    "rounded-xl bg-[#151821] border border-white/10 p-5 sm:p-6 shadow-lg";
  const badgeClass =
    "inline-block px-3 py-1 rounded-md text-xs font-bold uppercase tracking-wider bg-[#222836] text-slate-200 border border-white/10";

  return (
    <div className="relative rounded-2xl bg-[#0b0d12] border border-white/10 p-5 sm:p-8 text-slate-100 animate-in fade-in duration-200">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#181c26] hover:bg-[#232938] border border-white/10 text-sm font-semibold text-slate-100 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Table
        </button>

        <div className="flex items-center gap-2.5">
          <button
            disabled={element.z <= 1}
            onClick={() => onNavigate(element.z - 1)}
            className="w-10 h-10 rounded-full bg-white text-[#0b0d12] hover:bg-slate-200 disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center shadow-md transition-transform active:scale-95 cursor-pointer"
            title="Previous element (←)"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <span className="text-xs font-mono text-slate-400 px-1">
            {element.z} / 118
          </span>
          <button
            disabled={element.z >= 118}
            onClick={() => onNavigate(element.z + 1)}
            className="w-10 h-10 rounded-full bg-white text-[#0b0d12] hover:bg-slate-200 disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center shadow-md transition-transform active:scale-95 cursor-pointer"
            title="Next element (→)"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Layout matching the video's clean matte dark sheet */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: Summary Tile + P/N/E Counters + Identity */}
        <div className="lg:col-span-4 space-y-5">
          <div className={cardClass}>
            <div className="text-center text-sm font-bold tracking-[0.22em] uppercase text-slate-200 border-b border-white/10 pb-3 mb-5">
              {element.name}
            </div>

            <div className="flex items-center justify-center gap-5">
              {/* Symbol Tile */}
              <div
                className="w-32 h-32 rounded-xl border-2 flex flex-col items-center justify-center relative shrink-0"
                style={{ borderColor: cat.color, backgroundColor: `${cat.color}18` }}
              >
                <span className="absolute top-2.5 left-3 text-sm font-semibold text-slate-300">
                  {element.z}
                </span>
                <span className="text-5xl font-semibold tracking-tight text-white">
                  {element.symbol}
                </span>
              </div>

              {/* Group / Period / Block */}
              <div className="space-y-3 text-sm min-w-[100px]">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-400">Group</span>
                  <span className="font-bold text-white">{element.group ?? "—"}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-400">Period</span>
                  <span className="font-bold text-white">{element.period}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-400">Block</span>
                  <span className="font-bold text-white">{element.block}</span>
                </div>
              </div>
            </div>

            {/* Protons / Neutrons / Electrons */}
            <div className="grid grid-cols-3 gap-2 text-center mt-6 pt-5 border-t border-white/10">
              <div>
                <div className="text-xs text-slate-400">Protons</div>
                <div className="text-2xl font-bold text-white mt-1">{element.z}</div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Neutrons</div>
                <div className="text-2xl font-bold text-white mt-1">{neutrons}</div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Electrons</div>
                <div className="text-2xl font-bold text-white mt-1">{element.z}</div>
              </div>
            </div>
          </div>

          {/* Card 3: Oxidation States (JEE / Board) */}
          <div className={`${cardClass} space-y-4`}>
            <span className={badgeClass}>Oxidation States</span>
            <div className="flex flex-wrap gap-2">
              {element.oxidationStates.map((ox) => {
                const isCommon = element.commonOxStates.includes(ox);
                return (
                  <span
                    key={ox}
                    className={`px-3.5 py-1.5 rounded-lg text-sm font-mono border ${
                      isCommon
                        ? "font-bold text-white border-white/40"
                        : "text-slate-300 bg-white/5 border-white/10"
                    }`}
                    style={isCommon ? { backgroundColor: `${cat.color}55`, borderColor: cat.color } : undefined}
                  >
                    {ox}
                  </span>
                );
              })}
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Highlighted states are most common / stable.
              {element.block === "p" && element.period >= 6 && (
                <span className="text-amber-300"> Inert pair effect strongly stabilizes the lower state (+{element.valency === 3 ? 1 : element.valency - 2}).</span>
              )}
              {element.category === "lanthanide" && (
                <span className="text-amber-300"> +3 is the dominant stable state across Lanthanides.</span>
              )}
            </p>
          </div>
        </div>

        {/* RIGHT 2 COLUMNS: Card 1 (Shells + Bohr), Card 2 (Properties), Card 4 (JEE Must-Knows) */}
        <div className="lg:col-span-8 space-y-5">
          {/* Card 1: Identity & Shell Structure */}
          <div className={`${cardClass} grid grid-cols-1 md:grid-cols-12 gap-6 items-center`}>
            <div className="md:col-span-7 space-y-4">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className={badgeClass}>Identity &amp; Shell Structure</span>
                {element.isException && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                    <AlertTriangle className="w-3.5 h-3.5" /> Aufbau Exception
                  </span>
                )}
              </div>

              <div className="space-y-3 text-sm">
                <div className="flex justify-between gap-4 border-b border-white/10 pb-2">
                  <span className="text-slate-400">Atomic Mass</span>
                  <span className="font-semibold text-white">{element.mass} u</span>
                </div>
                <div className="flex justify-between gap-4 border-b border-white/10 pb-2">
                  <span className="text-slate-400">Category</span>
                  <span className="font-semibold" style={{ color: "#f8fafc" }}>
                    <span className="inline-block w-2.5 h-2.5 rounded-sm mr-2 align-middle" style={{ backgroundColor: cat.color }} />
                    {element.categoryLabel}
                  </span>
                </div>
                <div className="flex justify-between gap-4 border-b border-white/10 pb-2">
                  <span className="text-slate-400">Phase (STP)</span>
                  <span className="font-semibold text-white">{element.phase}</span>
                </div>
                <div className="flex justify-between gap-4 border-b border-white/10 pb-2">
                  <span className="text-slate-400">Electrons per shell</span>
                  <span className="font-mono font-semibold text-white">{element.shells.join(", ")}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-400">Electronic Config</span>
                  <span className={`font-mono font-bold ${element.isException ? "text-amber-300" : "text-white"}`}>
                    {element.config}
                  </span>
                </div>
              </div>
            </div>

            {/* Animated Rotating Bohr Shell Model */}
            <div className="md:col-span-5 flex flex-col items-center justify-center">
              <div className="w-48 h-48 flex items-center justify-center">
                <BohrPreview3D
                  shells={element.shells}
                  mode="bohr"
                  accentColor={cat.color}
                  size={192}
                  interactive
                />
              </div>
              <span className="text-xs text-slate-400 mt-1">Drag to tilt · Simplified Bohr shell view</span>
            </div>
          </div>

          {/* Card 2: Periodic Properties Snapshot */}
          <div className={`${cardClass} space-y-4`}>
            <span className={badgeClass}>Periodic Properties Snapshot</span>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
              {[
                { label: "Atomic Radius", value: element.radiusPm ? `${element.radiusPm} pm` : "N/A", note: "Covalent / calc." },
                { label: "Valency", value: String(element.valency), note: "Primary / group" },
                { label: "Pauling EN", value: element.enPauling !== null ? element.enPauling.toFixed(2) : "N/A", note: "F = 3.98 max" },
                { label: "1st IE (IE₁)", value: element.ie1KjMol ? `${element.ie1KjMol}` : "N/A", note: "kJ/mol" },
                { label: "Electron Affinity", value: element.eaKjMol !== null ? `${element.eaKjMol}` : "N/A", note: "kJ/mol (ΔE)" },
              ].map((stat) => (
                <div key={stat.label} className="rounded-xl bg-[#0e1118] border border-white/10 p-3.5 space-y-1">
                  <div className="text-xs text-slate-400">{stat.label}</div>
                  <div className="text-lg font-bold text-white font-mono">{stat.value}</div>
                  <div className="text-xs text-slate-500">{stat.note}</div>
                </div>
              ))}
            </div>

            {element.ieExceptionNote && (
              <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3.5 py-2.5 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span><strong>JEE IE₁ Anomaly:</strong> {element.ieExceptionNote}</span>
              </div>
            )}
          </div>

          {/* Card 4: NCERT / Board & JEE Must-Knows */}
          <div className={`${cardClass} space-y-4`}>
            <div className="flex items-center gap-2">
              <span className={badgeClass}>NCERT / Board &amp; JEE Must-Knows</span>
              <Sparkles className="w-4 h-4 text-sky-400" />
            </div>
            <ul className="space-y-2.5 text-sm text-slate-200 leading-relaxed list-disc list-inside">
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
