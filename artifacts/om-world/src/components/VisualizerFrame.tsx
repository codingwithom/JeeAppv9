import { useEffect, useRef, useState } from "react";
import { Code2, Eye, Maximize2, Minimize2 } from "lucide-react";

interface VisualizerFrameProps {
  interactiveHtml: string;
  isStreaming: boolean;
}

export default function VisualizerFrame({
  interactiveHtml,
  isStreaming,
}: VisualizerFrameProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showCode, setShowCode] = useState(false);

  const toggleFullscreen = async () => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      await el.requestFullscreen?.();
      setIsFullscreen(true);
    } else {
      await document.exitFullscreen?.();
      setIsFullscreen(false);
    }
  };

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full min-h-[420px] rounded-2xl overflow-hidden border border-white/10 bg-[#0A0A0A] flex flex-col"
    >
      {/* Top Preview Bar */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/10 bg-white/[0.03] shrink-0">
        <div className="flex items-center gap-2 font-mono text-[11px]">
          <span
            className={`h-2 w-2 rounded-full ${
              isStreaming ? "bg-[#00FF41] animate-pulse" : "bg-[#00FF41]"
            }`}
          />
          <span className="text-white/80">
            {isStreaming ? "Streaming live visual…" : "Live Visual Sandbox"}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowCode((v) => !v)}
            className="px-2.5 py-1 rounded-lg bg-white/[0.05] border border-white/10 hover:border-[#00FF41]/40 text-[11px] font-mono inline-flex items-center gap-1 text-white/80 cursor-pointer"
          >
            {showCode ? <Eye className="h-3 w-3 text-[#00FF41]" /> : <Code2 className="h-3 w-3 text-[#00FF41]" />}
            {showCode ? "Preview" : "Code"}
          </button>
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            title={isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
            className="h-7 w-7 rounded-lg bg-white/[0.05] border border-white/10 hover:border-[#00FF41]/40 flex items-center justify-center text-[#00FF41] cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Sandboxed Iframe or Live Code View */}
      <div className="flex-1 relative min-h-0">
        {showCode ? (
          <pre className="w-full h-full overflow-auto p-4 text-[11px] font-mono text-[#00FF41]/90 bg-[#0A0A0A] whitespace-pre-wrap">
            {interactiveHtml}
          </pre>
        ) : (
          <iframe
            title="Realtime Visual Output"
            sandbox="allow-scripts"
            srcDoc={interactiveHtml}
            className="w-full h-full border-0 block bg-[#0A0A0A]"
          />
        )}
      </div>
    </div>
  );
}
