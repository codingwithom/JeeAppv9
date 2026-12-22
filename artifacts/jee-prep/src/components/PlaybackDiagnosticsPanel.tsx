import { useEffect, useState } from "react";
import { defaultPlaybackManager, type DiagnosticSnapshot } from "@/lib/playback";
import { Activity, Check, Copy, RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Developer-only Playback Diagnostics Dashboard.
 * Toggle anytime with Ctrl+Shift+D (or window.__togglePlaybackDiagnostics()).
 * Strictly redacted: never exposes API keys, tokens, cookies, or private credentials.
 */
export function PlaybackDiagnosticsPanel() {
  const [open, setOpen] = useState(false);
  const [snapshot, setSnapshot] = useState<DiagnosticSnapshot | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && (e.key === "D" || e.key === "d")) {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    (window as any).__togglePlaybackDiagnostics = () => setOpen((prev) => !prev);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      delete (window as any).__togglePlaybackDiagnostics;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    setSnapshot(defaultPlaybackManager.getDiagnosticSnapshot());
    const unsub = defaultPlaybackManager.onDiagnosticChange((snap) => {
      setSnapshot(snap);
    });
    return unsub;
  }, [open]);

  if (!open || !snapshot) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(snapshot, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  return (
    <div className="fixed bottom-4 right-4 z-[99999] w-[min(94vw,480px)] max-h-[75vh] flex flex-col rounded-2xl border border-border bg-card/95 backdrop-blur-xl shadow-2xl text-xs overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-border bg-muted/40">
        <div className="flex items-center gap-2 font-bold text-foreground">
          <Activity className="h-4 w-4 text-primary" />
          <span>Playback Diagnostics (Dev)</span>
        </div>
        <div className="flex items-center gap-1">
          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7"
            onClick={() => setSnapshot(defaultPlaybackManager.getDiagnosticSnapshot())}
            title="Refresh"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-[11px] gap-1 px-2"
            onClick={handleCopy}
          >
            {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
            {copied ? "Copied" : "Copy JSON"}
          </Button>
          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setOpen(false)}>
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      <div className="p-3.5 space-y-3 overflow-y-auto">
        {/* Active Session */}
        <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-muted/30 border border-border/60">
          <div>
            <span className="text-[10px] uppercase text-muted-foreground font-semibold">Mode</span>
            <p className="font-mono font-semibold text-foreground">{snapshot.activeMode ?? "none"}</p>
          </div>
          <div>
            <span className="text-[10px] uppercase text-muted-foreground font-semibold">State</span>
            <p className="font-mono font-semibold text-primary">{snapshot.playbackState}</p>
          </div>
          <div>
            <span className="text-[10px] uppercase text-muted-foreground font-semibold">Video / Item ID</span>
            <p className="font-mono truncate">{snapshot.currentVideoId || snapshot.currentItemId || "—"}</p>
          </div>
          <div>
            <span className="text-[10px] uppercase text-muted-foreground font-semibold">Provider</span>
            <p className="font-mono truncate">{snapshot.currentProviderId || "—"}</p>
          </div>
          <div>
            <span className="text-[10px] uppercase text-muted-foreground font-semibold">Init Time</span>
            <p className="font-mono">{snapshot.initTimeMs !== null ? `${snapshot.initTimeMs} ms` : "—"}</p>
          </div>
          <div>
            <span className="text-[10px] uppercase text-muted-foreground font-semibold">Retries</span>
            <p className="font-mono">{snapshot.retryCount}</p>
          </div>
        </div>

        {/* Last Error */}
        {snapshot.lastError && (
          <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 space-y-0.5">
            <p className="font-bold">
              {snapshot.lastError.category} ({snapshot.lastError.code})
            </p>
            <p className="text-[11px] opacity-90">{snapshot.lastError.message}</p>
            {snapshot.lastError.suggestedAction && (
              <p className="text-[10px] opacity-75">Action: {snapshot.lastError.suggestedAction}</p>
            )}
          </div>
        )}

        {/* Provider Health */}
        <div>
          <p className="text-[10px] uppercase font-bold text-muted-foreground mb-1.5">
            Providers ({snapshot.providers.length})
          </p>
          <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
            {snapshot.providers.map((p) => (
              <div
                key={p.providerId}
                className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-muted/30 border border-border/50 text-[11px]"
              >
                <div className="min-w-0">
                  <span className="font-mono font-semibold text-foreground">{p.providerId}</span>
                  <span className="text-[10px] text-muted-foreground ml-1.5">
                    {p.available ? "ready" : "unavailable"}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0 tabular-nums font-mono text-[10px]">
                  <span className="text-emerald-500">{p.successes}✓</span>
                  <span className="text-red-400">{p.failures}✗</span>
                  <span className="text-primary font-bold">score {p.reliabilityScore}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Failover History */}
        {snapshot.failoverHistory.length > 0 && (
          <div>
            <p className="text-[10px] uppercase font-bold text-muted-foreground mb-1.5">
              Failover History ({snapshot.failoverHistory.length})
            </p>
            <div className="space-y-1 max-h-28 overflow-y-auto pr-1 font-mono text-[10px]">
              {snapshot.failoverHistory.slice(0, 10).map((f, i) => (
                <div key={i} className="px-2 py-1 rounded bg-muted/20 border border-border/40">
                  <span className="text-amber-400">{f.fromProviderId}</span>
                  {f.toProviderId && <span className="text-muted-foreground"> → {f.toProviderId}</span>}
                  <span className="text-red-400 ml-1.5">[{f.reason}:{f.code}]</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Browser Compatibility */}
        <div className="p-2.5 rounded-xl bg-muted/20 border border-border/50 text-[10px] space-y-1">
          <p className="uppercase font-bold text-muted-foreground">Browser Compatibility</p>
          <div className="flex flex-wrap gap-1.5 font-mono">
            <span>MSE: {snapshot.browserCompat.mediaSource ? "✓" : "✗"}</span>
            <span>NativeHLS: {snapshot.browserCompat.nativeHls ? "✓" : "✗"}</span>
            <span>PiP: {snapshot.browserCompat.pictureInPicture ? "✓" : "✗"}</span>
            <span>Fullscreen: {snapshot.browserCompat.fullscreen ? "✓" : "✗"}</span>
            <span>WebAudio: {snapshot.browserCompat.webAudio ? "✓" : "✗"}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
