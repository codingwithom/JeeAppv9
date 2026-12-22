import React, { useRef, useState } from "react";
import {
  ArrowLeft,
  RotateCcw,
  Maximize2,
  Minimize2,
  Star,
  Trophy,
  CheckCircle2,
  Camera,
  AlertTriangle,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { SimulatorMeta } from "./simulatorRegistry";
import { LabMath } from "./LabMath";

interface SimulatorWorkspaceProps {
  meta: SimulatorMeta;
  isFavourite: boolean;
  onToggleFavourite: () => void;
  onBack: () => void;
  onReset: () => void;
  onExport?: () => void;
  completedChallenges: string[];
  onCompleteChallenge: (challengeId: string) => void;
  controlsPanel?: React.ReactNode;
  bottomExtra?: React.ReactNode;
  fullWidthCanvas?: boolean;
  children: React.ReactNode;
}

/**
 * Clean, minimal, subtle-neumorphic lab workspace.
 * Shows only high-yield JEE Main & Advanced formulas (rendered in crisp KaTeX LaTeX) and key points.
 */
export function SimulatorWorkspace({
  meta,
  isFavourite,
  onToggleFavourite,
  onBack,
  onReset,
  onExport,
  completedChallenges,
  onCompleteChallenge,
  controlsPanel,
  bottomExtra,
  fullWidthCanvas = false,
  children,
}: SimulatorWorkspaceProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showChallenges, setShowChallenges] = useState(false);
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && rootRef.current) {
        await rootRef.current.requestFullscreen();
        setIsFullscreen(true);
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      setIsFullscreen((v) => !v);
    }
  };

  return (
    <div
      ref={rootRef}
      className={cn(
        "p-4 sm:p-6 space-y-5 max-w-[1640px] mx-auto animate-in fade-in duration-200",
        isFullscreen && "bg-background overflow-y-auto h-screen p-5 sm:p-7"
      )}
    >
      {/* Minimal Top Bar */}
      <div className="lab-neu px-4 py-3.5 sm:px-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Button
            variant="ghost"
            size="sm"
            onClick={onBack}
            className="rounded-xl shrink-0 gap-1.5 text-sm font-semibold hover:bg-muted"
          >
            <ArrowLeft className="w-4 h-4" />
            Labs
          </Button>
          <div className="h-6 w-px bg-border/70 hidden sm:block" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-lg sm:text-xl font-bold tracking-tight text-foreground truncate">
                {meta.title}
              </h1>
              <span
                className="px-2.5 py-0.5 rounded-full text-xs font-semibold border"
                style={{
                  backgroundColor: `${meta.accentColor}1a`,
                  borderColor: `${meta.accentColor}45`,
                  color: meta.accentColor,
                }}
              >
                {meta.difficulty}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {meta.challenges.length > 0 && (
            <Button
              variant={showChallenges ? "default" : "outline"}
              size="sm"
              onClick={() => setShowChallenges((v) => !v)}
              className="rounded-xl text-xs font-semibold gap-1.5 h-9"
            >
              <Trophy className="w-4 h-4" />
              Challenge ({completedChallenges.length}/{meta.challenges.length})
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={onReset} className="rounded-xl text-xs font-semibold gap-1.5 h-9">
            <RotateCcw className="w-3.5 h-3.5" /> Reset
          </Button>
          {onExport && (
            <Button variant="outline" size="sm" onClick={onExport} className="rounded-xl text-xs font-semibold gap-1.5 h-9">
              <Camera className="w-3.5 h-3.5" /> Export
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={onToggleFavourite}
            className={cn("rounded-xl h-9 w-9 p-0", isFavourite && "text-amber-500 border-amber-500/40 bg-amber-500/10")}
            title={isFavourite ? "Unfavourite" : "Favourite"}
          >
            <Star className={cn("w-4 h-4", isFavourite && "fill-amber-500")} />
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={toggleFullscreen}
            className="rounded-xl h-9 w-9 p-0"
            title="Fullscreen"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </Button>
        </div>
      </div>

      {/* Optional Compact Challenge Drawer */}
      {showChallenges && (
        <div className="lab-neu p-4 grid grid-cols-1 md:grid-cols-2 gap-3">
          {meta.challenges.map((ch) => {
            const done = completedChallenges.includes(ch.id);
            return (
              <div key={ch.id} className="lab-neu-inset p-3.5 space-y-2.5">
                <p className="text-sm font-medium text-foreground leading-relaxed">
                  <InlineTexText text={ch.prompt} />
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="outline" size="sm" className="h-8 text-xs rounded-lg" onClick={() => setRevealed((p) => ({ ...p, [ch.id]: !p[ch.id] }))}>
                    {revealed[ch.id] ? "Hide Answer" : "Show Answer"}
                  </Button>
                  <Button
                    size="sm"
                    variant={done ? "secondary" : "default"}
                    className="h-8 text-xs rounded-lg gap-1.5 ml-auto"
                    onClick={() => onCompleteChallenge(ch.id)}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> {done ? "Done" : "Mark Done"}
                  </Button>
                </div>
                {revealed[ch.id] && (
                  <p className="text-xs text-emerald-600 dark:text-emerald-300 bg-emerald-500/10 rounded-lg px-3 py-2 leading-relaxed">
                    <InlineTexText text={ch.solutionNote} />
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Main Layout */}
      {fullWidthCanvas || !controlsPanel ? (
        <div className="space-y-5">{children}</div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          <div className="xl:col-span-8 space-y-4 min-w-0">{children}</div>
          <div className="xl:col-span-4 lab-neu p-5 space-y-4 text-sm xl:sticky xl:top-4 max-h-[84vh] overflow-y-auto">
            {controlsPanel}
          </div>
        </div>
      )}

      {bottomExtra && <div>{bottomExtra}</div>}

      {/* Minimal High-Yield JEE Main & Advanced Card (KaTeX LaTeX) */}
      <div className="lab-neu p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-primary" />
          <h2 className="text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">
            JEE Main &amp; Advanced — Key Formulas &amp; Points
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {meta.edu.formulas.map((f, i) => (
            <div key={i} className="lab-neu-inset px-4 py-3.5 flex flex-col gap-1.5 overflow-x-auto">
              <span className="text-xs font-semibold text-muted-foreground">{f.label}</span>
              <LabMath tex={f.expr} className="text-sm sm:text-[15px] text-foreground" />
            </div>
          ))}
        </div>

        {(meta.edu.examNotes.length > 0 || meta.edu.mistakes.length > 0) && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
            {meta.edu.examNotes.length > 0 && (
              <div className="rounded-xl bg-primary/5 border border-primary/20 p-4 space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-primary flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4" /> High-Yield JEE Points
                </div>
                <ul className="space-y-1.5 text-sm text-foreground/90 leading-relaxed list-disc list-inside">
                  {meta.edu.examNotes.map((n, i) => (
                    <li key={i}><InlineTexText text={n} /></li>
                  ))}
                </ul>
              </div>
            )}
            {meta.edu.mistakes.length > 0 && (
              <div className="rounded-xl bg-amber-500/5 border border-amber-500/20 p-4 space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4" /> Common Traps
                </div>
                <ul className="space-y-1.5 text-sm text-foreground/90 leading-relaxed list-disc list-inside">
                  {meta.edu.mistakes.map((m, i) => (
                    <li key={i}><InlineTexText text={m} /></li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** Renders mixed prose + inline `$...$` LaTeX via KaTeX cleanly */
export function InlineTexText({ text }: { text: string }) {
  const parts = text.split(/(\$[^$]+\$)/g);
  return (
    <>
      {parts.map((part, i) => {
        if (part.startsWith("$") && part.endsWith("$") && part.length > 2) {
          return <LabMath key={i} tex={part.slice(1, -1)} />;
        }
        return <React.Fragment key={i}>{part}</React.Fragment>;
      })}
    </>
  );
}
