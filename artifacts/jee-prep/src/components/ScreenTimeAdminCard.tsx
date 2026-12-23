import React from "react";
import { ShieldAlert, Timer, RotateCcw, Clock } from "lucide-react";
import { useScreenTimeContext, type ScreenLimitUnit } from "@/context/ScreenTimeContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

function formatHMS(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

/** Realtime active website timer card for Admin Panel → Overview */
export function RealtimeActiveTimerBanner() {
  const { todaySeconds, totalSeconds, settings, remainingSeconds, progressPct, resetToday } =
    useScreenTimeContext();

  return (
    <div className="mb-4 rounded-2xl border border-primary/25 bg-gradient-to-r from-primary/10 via-card to-orange-500/10 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="flex items-center gap-3.5 min-w-0">
        <div className="w-11 h-11 rounded-2xl bg-primary/15 border border-primary/30 text-primary flex items-center justify-center shrink-0">
          <Timer className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Realtime Active Time (Today)
            </span>
          </div>
          <div className="text-2xl sm:text-3xl font-black font-mono tabular-nums text-foreground tracking-tight">
            {formatHMS(todaySeconds)}
          </div>
          <p className="text-[11px] text-muted-foreground tabular-nums">
            Lifetime saved: <strong>{formatHMS(totalSeconds)}</strong>
            {settings.limitEnabled && (
              <>
                {" "}· Limit remaining: <strong className="text-orange-500">{formatHMS(remainingSeconds)}</strong>
              </>
            )}
          </p>
        </div>
      </div>

      <div className="flex flex-col sm:items-end gap-2 min-w-[180px]">
        {settings.limitEnabled && (
          <div className="w-full space-y-1">
            <div className="flex justify-between text-[10px] font-bold text-muted-foreground">
              <span>Screen Time Limit</span>
              <span>{progressPct}%</span>
            </div>
            <div className="h-2 rounded-full bg-muted overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-amber-400 to-red-500 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}
        <Button variant="outline" size="sm" onClick={resetToday} className="rounded-xl gap-1.5 text-xs">
          <RotateCcw className="w-3.5 h-3.5" /> Reset Today
        </Button>
      </div>
    </div>
  );
}

/** Screen Time Restriction & TVA Lockdown Settings for Admin Panel → Settings */
export function ScreenTimeAdminCard() {
  const { settings, updateSettings, todaySeconds, triggerTestLock, resetToday } = useScreenTimeContext();

  return (
    <div className="rounded-2xl border border-orange-500/30 bg-card/70 p-4 sm:p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-orange-500/15 text-orange-500 flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-foreground">Screen Time Restriction (TVA Lock)</h4>
            <p className="text-xs text-muted-foreground">
              Active today: <strong className="font-mono">{formatHMS(todaySeconds)}</strong>
            </p>
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer px-3 py-1.5 rounded-full border border-border bg-muted/50">
          <input
            type="checkbox"
            checked={settings.limitEnabled}
            onChange={(e) => updateSettings({ limitEnabled: e.target.checked })}
            className="accent-orange-500"
          />
          <span>{settings.limitEnabled ? "Restriction Active" : "Restriction Off"}</span>
        </label>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-muted-foreground">Daily Time Limit</label>
          <div className="flex gap-2">
            <Input
              type="number"
              min={1}
              max={720}
              value={settings.limitValue}
              onChange={(e) =>
                updateSettings({ limitValue: Math.max(1, Math.min(720, parseInt(e.target.value, 10) || 1)) })
              }
              className="rounded-xl flex-1"
            />
            <select
              value={settings.limitUnit}
              onChange={(e) => updateSettings({ limitUnit: e.target.value as ScreenLimitUnit })}
              className="rounded-xl border border-input bg-background px-3 text-xs font-semibold cursor-pointer"
            >
              <option value="minutes">min</option>
              <option value="hours">hr</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          <Button
            variant="outline"
            size="sm"
            onClick={triggerTestLock}
            className="rounded-xl gap-1.5 text-xs border-orange-500/40 text-orange-600 dark:text-orange-400 hover:bg-orange-500/10"
          >
            <ShieldAlert className="w-3.5 h-3.5" /> Preview TVA Lock
          </Button>
          <Button variant="outline" size="sm" onClick={resetToday} className="rounded-xl gap-1.5 text-xs">
            <RotateCcw className="w-3.5 h-3.5" /> Reset Timer
          </Button>
        </div>
      </div>

      <p className="text-[11px] text-muted-foreground border-t border-border/60 pt-2.5">
        When your active website time reaches the configured limit, the TVA blast walls slam shut from top and bottom with red/orange alarm lights and warning horn.
      </p>
    </div>
  );
}
