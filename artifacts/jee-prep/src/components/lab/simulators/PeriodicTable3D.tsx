import React, { useState } from "react";
import { JEE_ELEMENTS_BY_Z, type JeeElement } from "@/data/elements";
import { PeriodicGrid } from "@/components/PeriodicGrid";
import { ElementJeeSheet } from "@/components/ElementJeeSheet";
import { SimulatorWorkspace } from "../SimulatorWorkspace";
import type { SimulatorProps } from "./FunctionGrapher";

/**
 * JEE-Focused Interactive Periodic Table wired into Others → Tools.
 * Renders the exact video-matched PeriodicGrid with inline rotating 3D cube preview
 * and opens the distraction-free exam-only ElementJeeSheet on click.
 */
export default function PeriodicTable3D(props: SimulatorProps) {
  const [activeElement, setActiveElement] = useState<JeeElement | null>(null);

  const handleNavigate = (z: number) => {
    const el = JEE_ELEMENTS_BY_Z.get(z);
    if (el) setActiveElement(el);
  };

  const handleReset = () => {
    setActiveElement(null);
    try {
      localStorage.removeItem("jee_periodic_table_prefs_v2");
    } catch {}
  };

  return (
    <SimulatorWorkspace {...props} onReset={handleReset} fullWidthCanvas>
      {activeElement ? (
        <ElementJeeSheet
          element={activeElement}
          onBack={() => setActiveElement(null)}
          onNavigate={handleNavigate}
        />
      ) : (
        <PeriodicGrid onOpenSheet={setActiveElement} />
      )}
    </SimulatorWorkspace>
  );
}
