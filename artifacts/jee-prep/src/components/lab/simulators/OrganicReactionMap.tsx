import React, { useMemo, useState } from "react";
import { Search, AlertTriangle, Sparkles } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useAppContext } from "@/context/AppContext";
import {
  ORGANIC_REACTIONS,
  REACTION_NODES,
  type FunctionalGroup,
  type OrganicReaction,
} from "@/data/lab/organicReactionsData";
import { SimulatorWorkspace } from "../SimulatorWorkspace";
import type { SimulatorProps } from "./FunctionGrapher";

export default function OrganicReactionMap(props: SimulatorProps) {
  const { theme } = useAppContext();
  const isDark = theme === "dark";

  const [selected, setSelected] = useState<OrganicReaction>(ORGANIC_REACTIONS[4]); // Hydration default
  const [query, setQuery] = useState("");
  const [groupFilter, setGroupFilter] = useState<FunctionalGroup | "All">("All");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ORGANIC_REACTIONS.filter((r) => {
      if (groupFilter !== "All" && r.group !== groupFilter) return false;
      if (!q) return true;
      return `${r.name} ${r.reactant} ${r.product} ${r.reagents} ${r.mechanism} ${r.group}`.toLowerCase().includes(q);
    });
  }, [query, groupFilter]);

  const nodeMap = useMemo(() => new Map(REACTION_NODES.map((n) => [n.id, n])), []);

  const reset = () => {
    setQuery("");
    setGroupFilter("All");
    setSelected(ORGANIC_REACTIONS[4]);
  };

  return (
    <SimulatorWorkspace
      {...props}
      onReset={reset}
      controlsPanel={
        <div className="space-y-4 text-xs">
          <div className="p-3.5 rounded-2xl border border-primary/30 bg-primary/5 space-y-2">
            <div className="text-xs font-bold uppercase text-primary">{selected.reactionType}</div>
            <h3 className="text-sm font-black text-foreground">{selected.name}</h3>
            <div className="font-mono text-xs bg-card p-2 rounded-lg border border-border/60 break-words">
              {selected.equation}
            </div>
            <div className="space-y-1 text-xs">
              <div><span className="text-muted-foreground">Reactant:</span> <strong>{selected.reactant}</strong></div>
              <div><span className="text-muted-foreground">Product:</span> <strong>{selected.product}</strong></div>
              <div><span className="text-muted-foreground">Reagents:</span> <strong>{selected.reagents}</strong></div>
              <div><span className="text-muted-foreground">Conditions:</span> {selected.conditions}</div>
              <div><span className="text-muted-foreground">Mechanism:</span> {selected.mechanism}</div>
            </div>

            <div className="grid grid-cols-2 gap-1.5 pt-1 text-xs">
              <div className="p-2 rounded-lg bg-red-500/10 border border-red-500/20">
                <div className="font-bold text-red-500">Bonds Broken</div>
                <div className="font-mono">{selected.bondsBroken}</div>
              </div>
              <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
                <div className="font-bold text-emerald-600 dark:text-emerald-400">Bonds Formed</div>
                <div className="font-mono">{selected.bondsFormed}</div>
              </div>
            </div>

            <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/20 space-y-0.5 text-xs">
              <div className="font-bold text-amber-600 dark:text-amber-400 flex items-center gap-1">
                <AlertTriangle className="w-3 h-3" /> Exceptions &amp; Regioselectivity
              </div>
              <p className="text-foreground/90 leading-relaxed">{selected.exceptions}</p>
            </div>

            <div className="p-2 rounded-lg bg-card border border-border/60 space-y-0.5 text-xs">
              <div className="font-bold text-primary flex items-center gap-1">
                <Sparkles className="w-3 h-3" /> NCERT / JEE Note
              </div>
              <p className="text-muted-foreground leading-relaxed">{selected.jeeNote}</p>
            </div>
          </div>
        </div>
      }
      bottomExtra={
        <div className="lab-neu p-4 space-y-3">
          <div className="flex flex-col sm:flex-row gap-2 sm:items-center sm:justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by reagent (PCC, KOH), reaction, or group..."
                className="pl-8 h-8 text-xs"
              />
            </div>
            <select
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value as FunctionalGroup | "All")}
              className="h-8 rounded-lg border border-border bg-background px-2 text-xs"
            >
              <option value="All">All Functional Groups</option>
              <option value="Hydrocarbon">Hydrocarbons</option>
              <option value="Haloalkane">Haloalkanes</option>
              <option value="Alcohol / Phenol / Ether">Alcohols, Phenols &amp; Ethers</option>
              <option value="Aldehyde / Ketone">Aldehydes &amp; Ketones</option>
              <option value="Carboxylic Acid">Carboxylic Acids</option>
              <option value="Amine">Amines</option>
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {filtered.map((r) => (
              <button
                key={r.id}
                onClick={() => setSelected(r)}
                className={`text-left p-2.5 rounded-xl border transition-all cursor-pointer text-xs ${
                  selected.id === r.id ? "border-primary bg-primary/10" : "border-border/70 bg-muted/20 hover:border-primary/40"
                }`}
              >
                <div className="font-bold text-foreground truncate">{r.name}</div>
                <div className="text-xs text-muted-foreground truncate">{r.reactant} → {r.product}</div>
                <div className="text-xs font-mono text-primary truncate mt-0.5">{r.reagents}</div>
              </button>
            ))}
          </div>
        </div>
      }
    >
      <div className="lab-neu overflow-hidden shadow-sm">
        <div className="px-4 py-2 border-b border-border/60 text-xs text-muted-foreground">
          Click any reaction arrow to inspect verified reagents, mechanisms, bond changes &amp; exceptions
        </div>
        <svg viewBox="0 0 900 460" className="w-full h-[430px] block" style={{ background: isDark ? "#07131d" : "#f7fbff" }}>
          <defs>
            <marker id="org-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#64748b" />
            </marker>
            <marker id="org-arrow-active" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#0ea5e9" />
            </marker>
          </defs>

          {/* Edges */}
          {ORGANIC_REACTIONS.map((r) => {
            const a = nodeMap.get(r.from);
            const b = nodeMap.get(r.to);
            if (!a || !b) return null;
            const isSel = selected.id === r.id;
            const hasReverse = ORGANIC_REACTIONS.some((x) => x.from === r.to && x.to === r.from);
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const len = Math.max(1, Math.hypot(dx, dy));
            const ux = dx / len;
            const uy = dy / len;
            const curve = hasReverse ? 28 : 0;
            const mx = (a.x + b.x) / 2 - uy * curve;
            const my = (a.y + b.y) / 2 + ux * curve;
            const sx = a.x + ux * 46;
            const sy = a.y + uy * 26;
            const ex = b.x - ux * 48;
            const ey = b.y - uy * 28;

            return (
              <g key={r.id} className="cursor-pointer" onClick={() => setSelected(r)}>
                <path
                  d={`M ${sx} ${sy} Q ${mx} ${my} ${ex} ${ey}`}
                  fill="none"
                  stroke={isSel ? "#0ea5e9" : isDark ? "#475569" : "#94a3b8"}
                  strokeWidth={isSel ? 3.5 : 2}
                  markerEnd={isSel ? "url(#org-arrow-active)" : "url(#org-arrow)"}
                />
                {/* Invisible wider click target */}
                <path d={`M ${sx} ${sy} Q ${mx} ${my} ${ex} ${ey}`} fill="none" stroke="transparent" strokeWidth={18} />
                <rect x={mx - 36} y={my - 9} width={72} height={17} rx={5} fill={isSel ? "#0ea5e9" : isDark ? "#0f172a" : "#ffffff"} stroke={isSel ? "#0ea5e9" : "#64748b"} strokeWidth={0.9} />
                <text x={mx} y={my + 3} textAnchor="middle" fontSize={8.5} fontWeight="bold" fill={isSel ? "#ffffff" : isDark ? "#cbd5e1" : "#334155"}>
                  {r.reagents.split(" ")[0].slice(0, 12)}
                </text>
              </g>
            );
          })}

          {/* Nodes */}
          {REACTION_NODES.map((n) => (
            <g key={n.id}>
              <rect
                x={n.x - 52}
                y={n.y - 26}
                width={104}
                height={52}
                rx={12}
                fill={isDark ? "#0f172a" : "#ffffff"}
                stroke={n.color}
                strokeWidth={2.4}
              />
              <text x={n.x} y={n.y - 4} textAnchor="middle" fontSize={11} fontWeight="bold" fill={n.color}>
                {n.label}
              </text>
              <text x={n.x} y={n.y + 13} textAnchor="middle" fontSize={10} fontFamily="monospace" fill={isDark ? "#cbd5e1" : "#334155"}>
                {n.formula}
              </text>
            </g>
          ))}
        </svg>
      </div>
    </SimulatorWorkspace>
  );
}
