import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

export type ReminderUnit = "minutes" | "hours";

interface WaterSettings {
  targetLiters: number; // daily goal in liters
  servingMl: number; // amount added per verified drink
  reminderValue: number; // interval number
  reminderUnit: ReminderUnit; // "minutes" | "hours"
  enabled: boolean; // whether periodic reminder lock is active
}

interface WaterDayState {
  date: string; // local YYYY-MM-DD
  consumedLiters: number;
  lastDrinkAt: number;
  drinksCount: number;
}

interface WaterContextType {
  settings: WaterSettings;
  updateSettings: (patch: Partial<WaterSettings>) => void;
  consumedLiters: number;
  drinksCount: number;
  percentage: number;
  isReminderDue: boolean;
  isBlocked: boolean; // true when reminder fires and percentage < 50%
  isCameraOpen: boolean;
  openCamera: () => void;
  closeCamera: () => void;
  isSplashing: boolean;
  splashCountdown: number;
  triggerSplash: () => void;
  confirmDrink: () => void;
  resetToday: () => void;
  nextReminderInSec: number;
}

const SETTINGS_KEY = "jee_water_settings_v1";
const DAY_KEY = "jee_water_day_v1";

const DEFAULT_SETTINGS: WaterSettings = {
  targetLiters: 3.0,
  servingMl: 250,
  reminderValue: 45,
  reminderUnit: "minutes",
  enabled: true,
};

function getLocalDateStr(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function loadSettings(): WaterSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        targetLiters: Math.max(0.25, Math.min(15, Number(parsed.targetLiters) || 3.0)),
        servingMl: Math.max(50, Math.min(2000, Number(parsed.servingMl) || 250)),
        reminderValue: Math.max(1, Math.min(240, Number(parsed.reminderValue) || 45)),
        reminderUnit: parsed.reminderUnit === "hours" ? "hours" : "minutes",
        enabled: parsed.enabled !== false,
      };
    }
  } catch {}
  return DEFAULT_SETTINGS;
}

function loadDayState(): WaterDayState {
  const today = getLocalDateStr();
  try {
    const raw = localStorage.getItem(DAY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as WaterDayState;
      if (parsed.date === today) {
        return {
          date: today,
          consumedLiters: Math.max(0, Number(parsed.consumedLiters) || 0),
          lastDrinkAt: Number(parsed.lastDrinkAt) || Date.now(),
          drinksCount: Math.max(0, Number(parsed.drinksCount) || 0),
        };
      }
    }
  } catch {}
  return {
    date: today,
    consumedLiters: 0,
    lastDrinkAt: Date.now(),
    drinksCount: 0,
  };
}

const WaterContext = createContext<WaterContextType | undefined>(undefined);

export function WaterProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<WaterSettings>(loadSettings);
  const [day, setDay] = useState<WaterDayState>(loadDayState);
  const [now, setNow] = useState(() => Date.now());
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isSplashing, setIsSplashing] = useState(false);
  const [splashCountdown, setSplashCountdown] = useState(0);

  // Persist settings
  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {}
  }, [settings]);

  // Persist daily progress
  useEffect(() => {
    try {
      localStorage.setItem(DAY_KEY, JSON.stringify(day));
    } catch {}
  }, [day]);

  // Live sync when external tools (e.g. AI agent) update water state/settings
  useEffect(() => {
    const onAppDataChanged = (e: Event) => {
      const key = (e as CustomEvent<{ key?: string }>).detail?.key;
      if (key === SETTINGS_KEY) setSettings(loadSettings());
      if (key === DAY_KEY) setDay(loadDayState());
    };
    window.addEventListener("jee-app-data-changed", onAppDataChanged);
    return () => window.removeEventListener("jee-app-data-changed", onAppDataChanged);
  }, []);

  // Tick every second to check day rollover & reminder countdown
  useEffect(() => {
    const t = setInterval(() => {
      const currentNow = Date.now();
      setNow(currentNow);
      const today = getLocalDateStr();
      setDay((prev) => {
        if (prev.date !== today) {
          return { date: today, consumedLiters: 0, lastDrinkAt: currentNow, drinksCount: 0 };
        }
        return prev;
      });
    }, 1000);
    return () => clearInterval(t);
  }, []);

  // Splash countdown timer (12s blur overlay when drinking at 100% full!)
  useEffect(() => {
    if (!isSplashing) return;
    if (splashCountdown <= 0) {
      setIsSplashing(false);
      return;
    }
    const t = setTimeout(() => setSplashCountdown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [isSplashing, splashCountdown]);

  const intervalMs = useMemo(() => {
    return settings.reminderUnit === "hours"
      ? settings.reminderValue * 3600 * 1000
      : settings.reminderValue * 60 * 1000;
  }, [settings.reminderValue, settings.reminderUnit]);

  const percentage = useMemo(() => {
    if (settings.targetLiters <= 0) return 0;
    return Math.min(100, Math.round((day.consumedLiters / settings.targetLiters) * 100));
  }, [day.consumedLiters, settings.targetLiters]);

  const elapsedMs = Math.max(0, now - day.lastDrinkAt);
  const nextReminderInSec = Math.max(0, Math.ceil((intervalMs - elapsedMs) / 1000));
  const isReminderDue = settings.enabled && percentage < 100 && elapsedMs >= intervalMs;
  const isBlocked = settings.enabled && percentage < 50 && isReminderDue;

  const updateSettings = useCallback((patch: Partial<WaterSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const triggerSplash = useCallback(() => {
    setIsSplashing(true);
    setSplashCountdown(6); // 6 seconds (inside requested 5–6s range)
  }, []);

  const confirmDrink = useCallback(() => {
    setIsCameraOpen(false);
    const currentPct =
      settings.targetLiters > 0 ? Math.min(100, Math.round((day.consumedLiters / settings.targetLiters) * 100)) : 0;

    if (currentPct >= 100) {
      // Glass is already 100% full -> trigger full-screen water splash + blur!
      setDay((prev) => ({ ...prev, lastDrinkAt: Date.now(), drinksCount: prev.drinksCount + 1 }));
      triggerSplash();
      return;
    }

    const addLiters = settings.servingMl / 1000;
    setDay((prev) => ({
      ...prev,
      consumedLiters: Math.min(settings.targetLiters * 1.5, Number((prev.consumedLiters + addLiters).toFixed(3))),
      lastDrinkAt: Date.now(),
      drinksCount: prev.drinksCount + 1,
    }));
  }, [day.consumedLiters, settings.servingMl, settings.targetLiters, triggerSplash]);

  const resetToday = useCallback(() => {
    setDay({
      date: getLocalDateStr(),
      consumedLiters: 0,
      lastDrinkAt: Date.now(),
      drinksCount: 0,
    });
  }, []);

  const value = useMemo<WaterContextType>(
    () => ({
      settings,
      updateSettings,
      consumedLiters: day.consumedLiters,
      drinksCount: day.drinksCount,
      percentage,
      isReminderDue,
      isBlocked,
      isCameraOpen,
      openCamera: () => setIsCameraOpen(true),
      closeCamera: () => setIsCameraOpen(false),
      isSplashing,
      splashCountdown,
      triggerSplash,
      confirmDrink,
      resetToday,
      nextReminderInSec,
    }),
    [
      settings,
      updateSettings,
      day.consumedLiters,
      day.drinksCount,
      percentage,
      isReminderDue,
      isBlocked,
      isCameraOpen,
      isSplashing,
      splashCountdown,
      triggerSplash,
      confirmDrink,
      resetToday,
      nextReminderInSec,
    ]
  );

  return <WaterContext.Provider value={value}>{children}</WaterContext.Provider>;
}

export function useWaterContext() {
  const ctx = useContext(WaterContext);
  if (!ctx) throw new Error("useWaterContext must be used inside WaterProvider");
  return ctx;
}
