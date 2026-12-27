import { useState, useEffect, useRef } from "react";
import {
  Play,
  Square,
  RefreshCw,
  Maximize2,
  Minimize2,
  Code2,
  Eye,
  Download,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Wrench,
  Loader2,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  type ArtifactData,
  repairArtifactWithAI,
} from "@/utils/artifactEngine";

interface ArtifactPreviewProps {
  artifact: ArtifactData;
  onUpdateArtifact?: (updated: ArtifactData) => void;
}

export function ArtifactPreview({ artifact, onUpdateArtifact }: ArtifactPreviewProps) {
  const [selectedVersion, setSelectedVersion] = useState<number>(artifact.currentVersion);
  const [viewMode, setViewMode] = useState<"preview" | "code">("preview");
  const [isRunning, setIsRunning] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(true);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [runtimeErrors, setRuntimeErrors] = useState<string[]>([]);
  const [isRepairing, setIsRepairing] = useState(false);
  const autoRepairAttemptsRef = useRef(0);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    setSelectedVersion(artifact.currentVersion);
    setRuntimeErrors([]);
  }, [artifact.currentVersion, artifact.id]);

  const activeVersion =
    artifact.versions.find((v) => v.version === selectedVersion) ||
    artifact.versions[artifact.versions.length - 1];

  useEffect(() => {
    const handleMessage = (ev: MessageEvent) => {
      if (
        !ev.data ||
        ev.data.source !== "jee-artifact-runtime" ||
        !iframeRef.current ||
        ev.source !== iframeRef.current.contentWindow
      ) {
        return;
      }
      const msg = String(ev.data.message || "Runtime error");
      setRuntimeErrors((prev) => (prev.includes(msg) ? prev : [...prev, msg]));
    };
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, []);

  // Bounded automatic repair on first runtime error (max 2 attempts)
  useEffect(() => {
    if (
      runtimeErrors.length > 0 &&
      !isRepairing &&
      autoRepairAttemptsRef.current < 2 &&
      onUpdateArtifact
    ) {
      autoRepairAttemptsRef.current += 1;
      handleRepair(runtimeErrors.join("\n"));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runtimeErrors]);

  const handleRepair = async (errSummary?: string) => {
    if (isRepairing) return;
    setIsRepairing(true);
    try {
      const repaired = await repairArtifactWithAI({
        artifact,
        runtimeError: errSummary || runtimeErrors.join("\n") || "Unknown runtime error",
      });
      setRuntimeErrors([]);
      setReloadNonce((n) => n + 1);
      onUpdateArtifact?.(repaired);
    } catch (e: any) {
      setRuntimeErrors((prev) => [...prev, `Auto-repair failed: ${e?.message || "Unknown error"}`]);
    } finally {
      setIsRepairing(false);
    }
  };

  const handleDownloadHtml = () => {
    if (!activeVersion) return;
    const blob = new Blob([activeVersion.compiledHtml], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${artifact.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "artifact"}-v${activeVersion.version}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  if (!activeVersion) return null;

  return (
    <div
      className={cn(
        "my-3 rounded-2xl border border-border bg-card shadow-lg overflow-hidden transition-all",
        isFullscreen && "fixed inset-3 z-[2000] my-0 flex flex-col shadow-2xl"
      )}
    >
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-muted/50 border-b border-border">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="h-4 w-4 text-primary shrink-0" />
          <span className="text-xs font-bold text-foreground truncate">{artifact.title}</span>
          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-primary/10 text-primary border border-primary/20 shrink-0">
            {artifact.category}
          </span>
          {artifact.versions.length > 1 && (
            <select
              value={activeVersion.version}
              onChange={(e) => {
                setSelectedVersion(Number(e.target.value));
                setRuntimeErrors([]);
              }}
              className="text-[11px] bg-background border border-border rounded-md px-1.5 py-0.5 text-foreground"
              title="Artifact version history"
            >
              {artifact.versions.map((v) => (
                <option key={v.version} value={v.version}>
                  v{v.version}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center gap-1">
          <div className="flex items-center bg-background rounded-lg p-0.5 border border-border mr-1">
            <button
              type="button"
              onClick={() => setViewMode("preview")}
              className={cn(
                "px-2 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 transition-colors",
                viewMode === "preview" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Eye className="h-3 w-3" /> Preview
            </button>
            <button
              type="button"
              onClick={() => setViewMode("code")}
              className={cn(
                "px-2 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 transition-colors",
                viewMode === "code" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Code2 className="h-3 w-3" /> Code
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setRuntimeErrors([]);
              setIsRunning(true);
              setReloadNonce((n) => n + 1);
            }}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            title="Reload / Restart"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setIsRunning((r) => !r)}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            title={isRunning ? "Stop execution" : "Start execution"}
          >
            {isRunning ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={handleDownloadHtml}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            title="Download standalone HTML"
          >
            <Download className="h-3.5 w-3.5" />
          </button>

          {!isFullscreen && (
            <button
              type="button"
              onClick={() => setIsExpanded((e) => !e)}
              className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              title={isExpanded ? "Collapse" : "Expand"}
            >
              {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsFullscreen((f) => !f)}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            title={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Runtime Error & Auto-Repair Banner */}
      {(runtimeErrors.length > 0 || isRepairing) && (
        <div className="px-3.5 py-2 bg-destructive/10 border-b border-destructive/20 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-destructive min-w-0">
            {isRepairing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
            ) : (
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            )}
            <span className="truncate font-medium">
              {isRepairing
                ? "Auto-repairing runtime error with AI..."
                : `Runtime error: ${runtimeErrors[0]}`}
            </span>
          </div>
          {!isRepairing && onUpdateArtifact && (
            <button
              type="button"
              onClick={() => handleRepair()}
              className="px-2 py-1 rounded-md bg-destructive text-destructive-foreground text-[11px] font-semibold flex items-center gap-1 shrink-0 hover:opacity-90"
            >
              <Wrench className="h-3 w-3" /> Repair
            </button>
          )}
        </div>
      )}

      {/* Body */}
      {(isExpanded || isFullscreen) && (
        <div className={cn("w-full bg-background", isFullscreen ? "flex-1 min-h-0" : "h-[460px] md:h-[520px]")}>
          {viewMode === "preview" ? (
            isRunning ? (
              <iframe
                ref={iframeRef}
                key={`${artifact.id}-v${activeVersion.version}-${reloadNonce}`}
                title={artifact.title}
                srcDoc={activeVersion.compiledHtml}
                sandbox="allow-scripts allow-forms"
                className="w-full h-full border-0 bg-white dark:bg-zinc-950"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-muted-foreground text-xs">
                <Square className="h-6 w-6 opacity-50" />
                <span>Execution stopped</span>
                <button
                  type="button"
                  onClick={() => setIsRunning(true)}
                  className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground font-semibold"
                >
                  Restart Preview
                </button>
              </div>
            )
          ) : (
            <div className="w-full h-full overflow-auto p-4 font-mono text-xs bg-muted/30 space-y-4">
              <div>
                <div className="text-[11px] font-bold text-muted-foreground mb-1">index.html</div>
                <pre className="p-3 rounded-lg bg-background border border-border overflow-x-auto whitespace-pre-wrap">
                  {activeVersion.files["index.html"]}
                </pre>
              </div>
              {activeVersion.files["styles.css"] && (
                <div>
                  <div className="text-[11px] font-bold text-muted-foreground mb-1">styles.css</div>
                  <pre className="p-3 rounded-lg bg-background border border-border overflow-x-auto whitespace-pre-wrap">
                    {activeVersion.files["styles.css"]}
                  </pre>
                </div>
              )}
              {activeVersion.files["app.js"] && (
                <div>
                  <div className="text-[11px] font-bold text-muted-foreground mb-1">app.js</div>
                  <pre className="p-3 rounded-lg bg-background border border-border overflow-x-auto whitespace-pre-wrap">
                    {activeVersion.files["app.js"]}
                  </pre>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
