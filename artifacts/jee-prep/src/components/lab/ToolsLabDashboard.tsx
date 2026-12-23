import React, { Suspense, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  Search,
  Star,
  Clock,
  Sparkles,
  FlaskConical,
  Atom,
  Compass,
  Zap,
  Waves,
  CircuitBoard,
  Network,
  LineChart,
  Orbit,
  Grid3x3,
  ArrowLeft,
  ArrowRight,
  Lock,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAppContext } from "@/context/AppContext";
import { isCbtEligible } from "@/components/questions/NtaCbtExamSimulator";
import {
  LAB_CATEGORIES,
  SIMULATOR_REGISTRY,
  getSimulatorById,
  type LabCategory,
  type SimulatorMeta,
} from "./simulatorRegistry";
import {
  getLabFavourites,
  getLabProgress,
  getLabRecents,
  markChallengeDone,
  markLabExplored,
  recordLabRecent,
  toggleLabFavourite,
} from "./labStorage";
import type { SimulatorProps } from "./simulators/FunctionGrapher";
import { InlineTexText } from "./SimulatorWorkspace";

const SIMULATOR_COMPONENTS: Record<string, React.LazyExoticComponent<React.ComponentType<SimulatorProps>>> = {
  "periodic-table": React.lazy(() => import("./simulators/PeriodicTable3D")),
  "vsepr": React.lazy(() => import("./simulators/VseprExplorer")),
  "orbital-bonding": React.lazy(() => import("./simulators/OrbitalBondingLab")),
  "coordinate-geometry": React.lazy(() => import("./simulators/CoordinateGeometry3D")),
  "crystal-lattice": React.lazy(() => import("./simulators/CrystalLattice")),
  "projectile-motion": React.lazy(() => import("./simulators/ProjectileMotion")),
  "ray-optics": React.lazy(() => import("./simulators/RayOptics")),
  "waves-shm": React.lazy(() => import("./simulators/WaveShm")),
  "circuit-builder": React.lazy(() => import("./simulators/CircuitBuilder")),
  "organic-reactions": React.lazy(() => import("./simulators/OrganicReactionMap")),
  "function-grapher": React.lazy(() => import("./simulators/FunctionGrapher")),
  "conic-sections": React.lazy(() => import("./simulators/ConicSections")),
};

const SIM_ICONS: Record<string, React.ComponentType<{ className?: string; style?: React.CSSProperties }>> = {
  "periodic-table": Atom,
  "vsepr": FlaskConical,
  "orbital-bonding": Orbit,
  "coordinate-geometry": Compass,
  "crystal-lattice": Grid3x3,
  "projectile-motion": Zap,
  "ray-optics": Sparkles,
  "waves-shm": Waves,
  "circuit-builder": CircuitBoard,
  "organic-reactions": Network,
  "function-grapher": LineChart,
  "conic-sections": Orbit,
};

interface ToolsLabDashboardProps {
  onExit: () => void;
}

export default function ToolsLabDashboard({ onExit }: ToolsLabDashboardProps) {
  const { selectedGoal, setGoalSelectionOpen } = useAppContext();
  const isEligible = useMemo(() => isCbtEligible(selectedGoal), [selectedGoal]);

  const [activeSimId, setActiveSimId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<LabCategory | "all" | "favourites">("all");
  const [favourites, setFavourites] = useState<string[]>(() => getLabFavourites());
  const [recents, setRecents] = useState<string[]>(() => getLabRecents());
  const [progress, setProgress] = useState(() => getLabProgress());

  if (!isEligible) {
    return (
      <div className="min-h-[75vh] flex items-center justify-center p-4">
        <div className="lab-neu max-w-md w-full p-8 text-center space-y-5">
          <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-amber-500 flex items-center justify-center mx-auto">
            <Lock className="w-8 h-8" />
          </div>
          <div className="space-y-2">
            <h2 className="text-xl font-bold text-foreground">JEE Tools Restricted</h2>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Available for <strong>JEE Class 11, Class 12, and Dropper</strong> students only.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5 justify-center">
            <Button variant="outline" onClick={onExit} className="rounded-xl gap-2 text-sm">
              <ArrowLeft className="w-4 h-4" /> Back
            </Button>
            <Button onClick={() => setGoalSelectionOpen(true)} className="rounded-xl text-sm font-semibold">
              Switch Goal to JEE
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const openSimulator = (id: string) => {
    setActiveSimId(id);
    setRecents(recordLabRecent(id));
    setProgress(markLabExplored(id));
  };

  if (activeSimId) {
    const meta = getSimulatorById(activeSimId);
    const Comp = SIMULATOR_COMPONENTS[activeSimId];
    if (meta && Comp) {
      return (
        <Suspense
          fallback={
            <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 text-muted-foreground">
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
              <span className="text-sm font-medium">Loading {meta.title}...</span>
            </div>
          }
        >
          <Comp
            meta={meta}
            isFavourite={favourites.includes(meta.id)}
            onToggleFavourite={() => setFavourites(toggleLabFavourite(meta.id))}
            onBack={() => setActiveSimId(null)}
            completedChallenges={progress.challengesCompleted[meta.id] ?? []}
            onCompleteChallenge={(chId) => setProgress(markChallengeDone(meta.id, chId))}
          />
        </Suspense>
      );
    }
  }

  const filtered = SIMULATOR_REGISTRY.filter((s) => {
    if (category === "favourites" && !favourites.includes(s.id)) return false;
    if (category !== "all" && category !== "favourites" && s.category !== category) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return `${s.title} ${s.shortDesc} ${s.subject} ${s.topic} ${s.tags.join(" ")}`.toLowerCase().includes(q);
  });

  const recentSims = recents.map(getSimulatorById).filter(Boolean) as SimulatorMeta[];
  const exploredPct = Math.round((progress.explored.length / SIMULATOR_REGISTRY.length) * 100);

  return (
    <div className="dashboard-3d-stage p-5 sm:p-8 max-w-7xl mx-auto space-y-7 animate-in fade-in duration-200">
      {/* Clean Minimal Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-5">
        <div className="space-y-2.5">
          <button
            onClick={onExit}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" /> Back to Others
          </button>
          <h1 className="text-3xl sm:text-4xl font-extrabold font-display tracking-tight text-foreground">
            Interactive Learning Lab
          </h1>
          <p className="text-sm text-muted-foreground">
            Clean, JEE Main &amp; Advanced visual tools — {progress.explored.length}/{SIMULATOR_REGISTRY.length} explored ({exploredPct}%)
          </p>
        </div>

        {/* Search */}
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tools..."
            className="pl-10 h-11 rounded-2xl lab-neu-inset border-0 text-sm"
          />
        </div>
      </div>

      {/* Category Filter Pills */}
      <div className="flex flex-wrap items-center gap-2.5">
        {LAB_CATEGORIES.map((c) => (
          <button
            key={c.id}
            onClick={() => setCategory(c.id)}
            className={`px-4 py-2 rounded-xl text-sm font-semibold transition-all cursor-pointer ${
              category === c.id
                ? "bg-primary text-primary-foreground shadow-sm"
                : "lab-neu text-foreground hover:border-primary/40"
            }`}
          >
            {c.label}
          </button>
        ))}
        <button
          onClick={() => setCategory(category === "favourites" ? "all" : "favourites")}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold transition-all cursor-pointer ${
            category === "favourites"
              ? "bg-amber-500/15 border border-amber-500/40 text-amber-600 dark:text-amber-300"
              : "lab-neu text-foreground"
          }`}
        >
          <Star className={`w-4 h-4 ${category === "favourites" ? "fill-amber-500 text-amber-500" : ""}`} />
          Saved ({favourites.length})
        </button>
      </div>

      {/* Recents */}
      {recentSims.length > 0 && category === "all" && !search && (
        <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground shrink-0">
            <Clock className="w-3.5 h-3.5" /> Recent
          </span>
          {recentSims.map((s) => (
            <button
              key={s.id}
              onClick={() => openSimulator(s.id)}
              className="shrink-0 flex items-center gap-2 px-3.5 py-2 rounded-xl lab-neu text-xs font-semibold text-foreground hover:border-primary/40 cursor-pointer"
            >
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: s.accentColor }} />
              {s.title}
            </button>
          ))}
        </div>
      )}

      {/* Clean Subtle-Neumorphic Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {filtered.map((sim, idx) => {
          const Icon = SIM_ICONS[sim.id] ?? FlaskConical;
          const isFav = favourites.includes(sim.id);

          return (
            <motion.div
              key={sim.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18, delay: idx * 0.025 }}
            >
              <div
                onClick={() => openSimulator(sim.id)}
                className="lab-neu lab-neu-interactive h-full p-5 flex flex-col justify-between gap-4 cursor-pointer group"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className="w-11 h-11 rounded-xl flex items-center justify-center border"
                      style={{
                        backgroundColor: `${sim.accentColor}1a`,
                        borderColor: `${sim.accentColor}40`,
                      }}
                    >
                      <Icon className="w-5 h-5" style={{ color: sim.accentColor }} />
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setFavourites(toggleLabFavourite(sim.id));
                      }}
                      className="p-2 rounded-xl hover:bg-muted transition-colors cursor-pointer"
                      title={isFav ? "Remove from saved" : "Save"}
                    >
                      <Star className={`w-4 h-4 ${isFav ? "fill-amber-500 text-amber-500" : "text-muted-foreground"}`} />
                    </button>
                  </div>

                  <div className="space-y-1">
                    <h3 className="text-base font-bold text-foreground group-hover:text-primary transition-colors">
                      {sim.title}
                    </h3>
                    <p className="text-sm text-muted-foreground leading-relaxed line-clamp-2">
                      <InlineTexText text={sim.shortDesc} />
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-border/50 text-xs font-semibold">
                  <span className="text-muted-foreground">{sim.subject} · {sim.difficulty}</span>
                  <span className="inline-flex items-center gap-1 text-primary group-hover:translate-x-0.5 transition-transform">
                    Open <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>

      {filtered.length === 0 && (
        <div className="lab-neu text-center py-12 text-sm text-muted-foreground">
          No matching tools found.
        </div>
      )}
    </div>
  );
}
