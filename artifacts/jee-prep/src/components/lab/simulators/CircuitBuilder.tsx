import React, { useMemo, useState } from "react";
import { Plus, Trash2, ToggleLeft, ToggleRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { useAppContext } from "@/context/AppContext";
import {
  solveCircuitGraph,
  type CircuitComponent,
  type CircuitComponentType,
} from "@/lib/lab/physicsEngine";
import { SimulatorWorkspace } from "../SimulatorWorkspace";
import type { SimulatorProps } from "./FunctionGrapher";

const PRESETS: Record<string, { label: string; items: CircuitComponent[] }> = {
  series: {
    label: "Series R + Switch",
    items: [
      { id: "V1", type: "battery", nodeA: "n1", nodeB: "n0", value: 12, label: "Battery" },
      { id: "S1", type: "switch", nodeA: "n1", nodeB: "n2", value: 0, closed: true, label: "Switch" },
      { id: "R1", type: "resistor", nodeA: "n2", nodeB: "n3", value: 4, label: "R1" },
      { id: "R2", type: "resistor", nodeA: "n3", nodeB: "n0", value: 2, label: "R2" },
    ],
  },
  parallel: {
    label: "Parallel R || R + C",
    items: [
      { id: "V1", type: "battery", nodeA: "n1", nodeB: "n0", value: 12, label: "Battery" },
      { id: "R1", type: "resistor", nodeA: "n1", nodeB: "n0", value: 6, label: "R1" },
      { id: "R2", type: "resistor", nodeA: "n1", nodeB: "n0", value: 3, label: "R2" },
      { id: "C1", type: "capacitor", nodeA: "n1", nodeB: "n0", value: 10, label: "C1" },
    ],
  },
  mixed: {
    label: "Mixed RC Network",
    items: [
      { id: "V1", type: "battery", nodeA: "n1", nodeB: "n0", value: 18, label: "Battery" },
      { id: "A1", type: "ammeter", nodeA: "n1", nodeB: "n2", value: 0, label: "Ammeter" },
      { id: "R1", type: "resistor", nodeA: "n2", nodeB: "n3", value: 3, label: "R1" },
      { id: "R2", type: "resistor", nodeA: "n3", nodeB: "n0", value: 6, label: "R2" },
      { id: "R3", type: "resistor", nodeA: "n3", nodeB: "n0", value: 12, label: "R3" },
      { id: "C1", type: "capacitor", nodeA: "n3", nodeB: "n0", value: 20, label: "C1" },
      { id: "VM1", type: "voltmeter", nodeA: "n3", nodeB: "n0", value: 0, label: "Voltmeter" },
    ],
  },
};

const COMP_COLORS: Record<CircuitComponentType, string> = {
  battery: "#eab308",
  resistor: "#f97316",
  capacitor: "#06b6d4",
  switch: "#10b981",
  wire: "#94a3b8",
  ammeter: "#a855f7",
  voltmeter: "#3b82f6",
};

const UNIT_OF: Record<CircuitComponentType, string> = {
  battery: "V",
  resistor: "Ω",
  capacitor: "µF",
  switch: "",
  wire: "",
  ammeter: "A",
  voltmeter: "V",
};

export default function CircuitBuilder(props: SimulatorProps) {
  const { theme } = useAppContext();
  const isDark = theme === "dark";

  const [items, setItems] = useState<CircuitComponent[]>(PRESETS.parallel.items);
  const [electronFlow, setElectronFlow] = useState(false);
  const [newType, setNewType] = useState<CircuitComponentType>("resistor");
  const [newNodeA, setNewNodeA] = useState("n1");
  const [newNodeB, setNewNodeB] = useState("n0");
  const [newValue, setNewValue] = useState(10);

  const solved = useMemo(() => solveCircuitGraph(items), [items]);
  const nodes = useMemo(() => {
    const s = new Set<string>(["n0", "n1", "n2", "n3"]);
    items.forEach((c) => { s.add(c.nodeA); s.add(c.nodeB); });
    return Array.from(s).sort();
  }, [items]);

  // Layout nodes on a clean schematic ring/bus
  const W = 740;
  const H = 390;
  const nodePos = useMemo(() => {
    const map: Record<string, { x: number; y: number }> = {};
    nodes.forEach((n, i) => {
      const ang = (i / nodes.length) * Math.PI * 2 - Math.PI / 2;
      map[n] = { x: W / 2 + Math.cos(ang) * 230, y: H / 2 + Math.sin(ang) * 125 };
    });
    return map;
  }, [nodes]);

  const addComponent = () => {
    if (newNodeA === newNodeB) return;
    const prefix = newType === "battery" ? "V" : newType === "resistor" ? "R" : newType === "capacitor" ? "C" : newType === "switch" ? "S" : newType === "ammeter" ? "A" : newType === "voltmeter" ? "VM" : "W";
    const id = `${prefix}${Date.now().toString().slice(-3)}`;
    setItems((prev) => [
      ...prev,
      { id, type: newType, nodeA: newNodeA, nodeB: newNodeB, value: newValue, closed: true, label: id },
    ]);
  };

  const reset = () => setItems(PRESETS.parallel.items);

  return (
    <SimulatorWorkspace
      {...props}
      onReset={reset}
      controlsPanel={
        <div className="space-y-4 text-xs">
          <div className="space-y-1.5">
            <span className="font-bold text-foreground block">Load Circuit Preset</span>
            <div className="grid grid-cols-1 gap-1.5">
              {Object.entries(PRESETS).map(([k, p]) => (
                <button key={k} onClick={() => setItems(p.items)} className="text-left px-3 py-1.5 rounded-xl border border-border/70 bg-muted/40 hover:border-primary/50 font-semibold cursor-pointer transition-all">
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-border/60">
            <Label className="text-xs">Show Electron Flow (vs Conventional)</Label>
            <Switch checked={electronFlow} onCheckedChange={setElectronFlow} />
          </div>

          {/* Add component builder */}
          <div className="p-3 rounded-xl border border-border/70 bg-muted/20 space-y-2">
            <div className="font-bold text-foreground">Add Component to Node Graph</div>
            <select value={newType} onChange={(e) => setNewType(e.target.value as CircuitComponentType)} className="w-full h-8 rounded-lg border border-border bg-background px-2 text-xs">
              <option value="resistor">Resistor (Ω)</option>
              <option value="capacitor">Capacitor (µF)</option>
              <option value="battery">Battery (V)</option>
              <option value="switch">Switch</option>
              <option value="wire">Connecting Wire</option>
              <option value="ammeter">Ammeter</option>
              <option value="voltmeter">Voltmeter</option>
            </select>
            <div className="grid grid-cols-3 gap-1.5">
              <Input value={newNodeA} onChange={(e) => setNewNodeA(e.target.value)} placeholder="n1" className="h-8 text-xs font-mono" />
              <Input value={newNodeB} onChange={(e) => setNewNodeB(e.target.value)} placeholder="n0" className="h-8 text-xs font-mono" />
              <Input type="number" value={newValue} onChange={(e) => setNewValue(Number(e.target.value))} className="h-8 text-xs font-mono" disabled={newType === "switch" || newType === "wire" || newType === "ammeter" || newType === "voltmeter"} />
            </div>
            <Button size="sm" className="w-full h-8 rounded-xl gap-1" onClick={addComponent}>
              <Plus className="w-3.5 h-3.5" /> Connect Component
            </Button>
          </div>

          {/* Live Network Summary */}
          <div className="p-3 lab-neu-inset font-mono text-xs space-y-1">
            <div className="text-xs font-bold text-primary uppercase">MNA Solver Results</div>
            {!solved.ok ? (
              <p className="text-red-500 font-sans">{solved.error}</p>
            ) : (
              <>
                <div>Source Voltage V = <strong>{solved.totalVoltage.toFixed(2)} V</strong></div>
                <div>Total Current I = <strong>{solved.totalCurrent.toFixed(3)} A</strong></div>
                <div>R_eq = <strong>{solved.equivalentResistance !== null ? `${solved.equivalentResistance.toFixed(3)} Ω` : "∞ (open)"}</strong></div>
                <div>Total Power P = <strong>{solved.totalPower.toFixed(2)} W</strong></div>
                {solved.totalCapacitanceMicroF !== null && (
                  <div>Total Q/V (C_eff) = <strong>{solved.totalCapacitanceMicroF.toFixed(2)} µF</strong></div>
                )}
              </>
            )}
          </div>
        </div>
      }
      bottomExtra={
        <div className="lab-neu p-4 space-y-2 overflow-x-auto">
          <div className="text-sm font-bold text-foreground">Component Values &amp; Live Branch Readouts</div>
          <table className="w-full text-xs font-mono">
            <thead>
              <tr className="text-left text-muted-foreground border-b border-border/60">
                <th className="py-1.5 pr-2">ID</th>
                <th className="py-1.5 pr-2">Type</th>
                <th className="py-1.5 pr-2">Nodes</th>
                <th className="py-1.5 pr-2">Value</th>
                <th className="py-1.5 pr-2">ΔV (V)</th>
                <th className="py-1.5 pr-2">I (A)</th>
                <th className="py-1.5 pr-2">P / Q / U</th>
                <th className="py-1.5" />
              </tr>
            </thead>
            <tbody>
              {items.map((c) => {
                const r = solved.components[c.id];
                return (
                  <tr key={c.id} className="border-b border-border/30">
                    <td className="py-1.5 pr-2 font-bold" style={{ color: COMP_COLORS[c.type] }}>{c.id}</td>
                    <td className="py-1.5 pr-2 capitalize font-sans">{c.type}</td>
                    <td className="py-1.5 pr-2">{c.nodeA}→{c.nodeB}</td>
                    <td className="py-1.5 pr-2">
                      {c.type === "switch" ? (
                        <button
                          onClick={() => setItems((prev) => prev.map((x) => (x.id === c.id ? { ...x, closed: !x.closed } : x)))}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-muted cursor-pointer"
                        >
                          {c.closed ? <ToggleRight className="w-4 h-4 text-emerald-500" /> : <ToggleLeft className="w-4 h-4 text-muted-foreground" />}
                          {c.closed ? "Closed" : "Open"}
                        </button>
                      ) : UNIT_OF[c.type] && c.type !== "ammeter" && c.type !== "voltmeter" ? (
                        <div className="flex items-center gap-1">
                          <Input
                            type="number"
                            value={c.value}
                            onChange={(e) => setItems((prev) => prev.map((x) => (x.id === c.id ? { ...x, value: Number(e.target.value) } : x)))}
                            className="h-6 w-16 text-xs px-1"
                          />
                          <span>{UNIT_OF[c.type]}</span>
                        </div>
                      ) : "—"}
                    </td>
                    <td className="py-1.5 pr-2">{r ? r.voltageDrop.toFixed(2) : "—"}</td>
                    <td className="py-1.5 pr-2">{r ? r.current.toFixed(3) : "—"}</td>
                    <td className="py-1.5 pr-2 text-xs">
                      {c.type === "capacitor" && r?.chargeMicroC !== undefined
                        ? `Q=${r.chargeMicroC.toFixed(1)}µC · U=${r.energyMicroJ!.toFixed(1)}µJ`
                        : r ? `${r.power.toFixed(2)} W` : "—"}
                    </td>
                    <td className="py-1.5 text-right">
                      <button onClick={() => setItems((prev) => prev.filter((x) => x.id !== c.id))} className="text-muted-foreground hover:text-red-500 p-1">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      }
    >
      <div className="lab-neu overflow-hidden shadow-sm">
        <div className="px-4 py-2 border-b border-border/60 flex items-center justify-between text-xs text-muted-foreground">
          <span>Node-Connectivity Schematic Graph ({electronFlow ? "Electron Flow (− → +)" : "Conventional Current (+ → −)"})</span>
          <span className="font-mono">Ground: {items.find((i) => i.type === "battery")?.nodeB ?? "n0"} (0.00 V)</span>
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-[380px] block" style={{ background: isDark ? "#07131d" : "#f7fbff" }}>
          <defs>
            <marker id="curr-arrow" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto">
              <path d="M 0 0 L 10 5 L 0 10 z" fill={electronFlow ? "#38bdf8" : "#f59e0b"} />
            </marker>
          </defs>

          {/* Edges (components curved cleanly if parallel between same nodes) */}
          {items.map((c, idx) => {
            const pA = nodePos[c.nodeA];
            const pB = nodePos[c.nodeB];
            if (!pA || !pB) return null;
            const samePair = items.filter((x) => (x.nodeA === c.nodeA && x.nodeB === c.nodeB) || (x.nodeA === c.nodeB && x.nodeB === c.nodeA));
            const pairIdx = samePair.findIndex((x) => x.id === c.id);
            const offset = (pairIdx - (samePair.length - 1) / 2) * 52;
            const mx = (pA.x + pB.x) / 2;
            const my = (pA.y + pB.y) / 2;
            const dx = pB.x - pA.x;
            const dy = pB.y - pA.y;
            const len = Math.max(1, Math.hypot(dx, dy));
            const nx = -dy / len;
            const ny = dx / len;
            const cx = mx + nx * offset;
            const cy = my + ny * offset;

            const r = solved.components[c.id];
            const flowing = r && Math.abs(r.current) > 1e-4;
            const forward = r ? (electronFlow ? r.current < 0 : r.current > 0) : true;
            const pathD = forward
              ? `M ${pA.x} ${pA.y} Q ${cx} ${cy} ${pB.x} ${pB.y}`
              : `M ${pB.x} ${pB.y} Q ${cx} ${cy} ${pA.x} ${pA.y}`;

            return (
              <g key={`${c.id}-${idx}`}>
                <path
                  d={`M ${pA.x} ${pA.y} Q ${cx} ${cy} ${pB.x} ${pB.y}`}
                  fill="none"
                  stroke={COMP_COLORS[c.type]}
                  strokeWidth={flowing ? 3 : 2}
                  strokeDasharray={c.type === "switch" && !c.closed ? "6 6" : undefined}
                />
                {flowing && (
                  <path d={pathD} fill="none" stroke={electronFlow ? "#38bdf8" : "#f59e0b"} strokeWidth={1.5} strokeDasharray="4 14" markerMid="url(#curr-arrow)" opacity={0.85} />
                )}
                <g transform={`translate(${(mx + cx) / 2}, ${(my + cy) / 2})`}>
                  <rect x={-34} y={-13} width={68} height={26} rx={7} fill={isDark ? "#0f172a" : "#ffffff"} stroke={COMP_COLORS[c.type]} strokeWidth={1.5} />
                  <text textAnchor="middle" y={-1} fontSize={10} fontWeight="bold" fill={COMP_COLORS[c.type]}>
                    {c.id}{c.type === "switch" ? (c.closed ? " ON" : " OFF") : UNIT_OF[c.type] && c.type !== "ammeter" && c.type !== "voltmeter" ? ` ${c.value}${UNIT_OF[c.type]}` : ""}
                  </text>
                  <text textAnchor="middle" y={10} fontSize={8.5} fill={isDark ? "#cbd5e1" : "#334155"} fontFamily="monospace">
                    {r ? (c.type === "voltmeter" ? `${Math.abs(r.voltageDrop).toFixed(1)}V` : `${Math.abs(r.current).toFixed(2)}A`) : ""}
                  </text>
                </g>
              </g>
            );
          })}

          {/* Nodes */}
          {nodes.map((n) => {
            const p = nodePos[n];
            const v = solved.nodeVoltages[n];
            return (
              <g key={n}>
                <circle cx={p.x} cy={p.y} r={16} fill={isDark ? "#0f172a" : "#ffffff"} stroke="#0ea5e9" strokeWidth={2.5} />
                <text x={p.x} y={p.y + 3} textAnchor="middle" fontSize={11} fontWeight="bold" fill={isDark ? "#e2e8f0" : "#0f172a"}>{n}</text>
                {v !== undefined && (
                  <text x={p.x} y={p.y + 30} textAnchor="middle" fontSize={10} fontFamily="monospace" fill="#10b981">
                    {v.toFixed(2)}V
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </SimulatorWorkspace>
  );
}
