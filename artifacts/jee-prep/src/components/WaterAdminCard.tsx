import React from "react";
import { Droplets, RotateCcw, Sparkles } from "lucide-react";
import { useWaterContext, type ReminderUnit } from "@/context/WaterContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function WaterAdminCard() {
  const { settings, updateSettings, consumedLiters, percentage, resetToday, triggerSplash } = useWaterContext();

  return (
    <div className="rounded-2xl border border-border bg-card/70 p-4 sm:p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-500/15 text-sky-500 flex items-center justify-center">
            <Droplets className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-foreground">Water Reminder &amp; Hydration Tracker</h4>
            <p className="text-xs text-muted-foreground">
              Today: <strong>{consumedLiters.toFixed(2)} / {settings.targetLiters.toFixed(1)} L</strong> ({percentage}%)
            </p>
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer px-3 py-1.5 rounded-full border border-border bg-muted/50">
          <input
            type="checkbox"
            checked={settings.enabled}
            onChange={(e) => updateSettings({ enabled: e.target.checked })}
            className="accent-sky-500"
          />
          <span>{settings.enabled ? "Reminders Active" : "Reminders Paused"}</span>
        </label>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Daily Target in Liters */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-muted-foreground">Daily Target (Liters)</label>
          <Input
            type="number"
            min={0.5}
            max={12}
            step={0.25}
            value={settings.targetLiters}
            onChange={(e) =>
              updateSettings({ targetLiters: Math.max(0.25, Math.min(12, parseFloat(e.target.value) || 3)) })
            }
            className="rounded-xl"
          />
        </div>

        {/* Serving Size in mL */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-muted-foreground">Amount per Drink (mL)</label>
          <Input
            type="number"
            min={50}
            max={2000}
            step={50}
            value={settings.servingMl}
            onChange={(e) =>
              updateSettings({ servingMl: Math.max(50, Math.min(2000, parseInt(e.target.value, 10) || 250)) })
            }
            className="rounded-xl"
          />
        </div>

        {/* Reminder Interval (Minutes or Hours) */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-muted-foreground">Remind Every</label>
          <div className="flex gap-2">
            <Input
              type="number"
              min={1}
              max={240}
              value={settings.reminderValue}
              onChange={(e) =>
                updateSettings({ reminderValue: Math.max(1, Math.min(240, parseInt(e.target.value, 10) || 1)) })
              }
              className="rounded-xl flex-1"
            />
            <select
              value={settings.reminderUnit}
              onChange={(e) => updateSettings({ reminderUnit: e.target.value as ReminderUnit })}
              className="rounded-xl border border-input bg-background px-3 text-xs font-semibold cursor-pointer"
            >
              <option value="minutes">min</option>
              <option value="hours">hr</option>
            </select>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/60">
        <p className="text-[11px] text-muted-foreground">
          If your hydration is below 50% when the reminder fires, the screen blurs across every page until you drink water.
        </p>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={triggerSplash} className="rounded-xl gap-1.5 text-xs">
            <Sparkles className="w-3.5 h-3.5 text-sky-500" /> Test Splash
          </Button>
          <Button variant="outline" size="sm" onClick={resetToday} className="rounded-xl gap-1.5 text-xs">
            <RotateCcw className="w-3.5 h-3.5" /> Reset Glass
          </Button>
        </div>
      </div>
    </div>
  );
}
