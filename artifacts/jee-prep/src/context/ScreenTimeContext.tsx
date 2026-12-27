import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

export type ScreenLimitUnit = "minutes" | "hours";

interface ScreenTimeSettings {
  limitEnabled: boolean;
  limitValue: number;
  limitUnit: ScreenLimitUnit;
}

interface ScreenTimeDayData {
  date: string; // local YYYY-MM-DD
  todaySeconds: number;
  totalSeconds: number;
}

interface ScreenTimeContextType {
  todaySeconds: number;
  totalSeconds: number;
  settings: ScreenTimeSettings;
  updateSettings: (patch: Partial<ScreenTimeSettings>) => void;
  limitSeconds: number;
  remainingSeconds: number;
  progressPct: number;
  isLocked: boolean;
  isTestLock: boolean;
  triggerTestLock: () => void;
  dismissLockReset: () => void;
  resetToday: () => void;
}

const SETTINGS_KEY = "jee_screentime_settings_v1";
const DATA_KEY = "jee_screentime_data_v1";

function getLocalDateStr(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function loadSettings(): ScreenTimeSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      return {
        limitEnabled: Boolean(p.limitEnabled),
        limitValue: Math.max(1, Math.min(720, Number(p.limitValue) || 120)),
        limitUnit: p.limitUnit === "hours" ? "hours" : "minutes",
      };
    }
  } catch {}
  return { limitEnabled: false, limitValue: 2, limitUnit: "hours" };
}

function loadData(): ScreenTimeDayData {
  const today = getLocalDateStr();
  try {
    const raw = localStorage.getItem(DATA_KEY);
    if (raw) {
      const p = JSON.parse(raw) as ScreenTimeDayData;
      return {
        date: today,
        todaySeconds: p.date === today ? Math.max(0, Number(p.todaySeconds) || 0) : 0,
        totalSeconds: Math.max(0, Number(p.totalSeconds) || 0),
      };
    }
  } catch {}
  return { date: today, todaySeconds: 0, totalSeconds: 0 };
}

const ScreenTimeContext = createContext<ScreenTimeContextType | undefined>(undefined);

export function ScreenTimeProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<ScreenTimeSettings>(loadSettings);
  const [data, setData] = useState<ScreenTimeDayData>(loadData);
  const [isTestLock, setIsTestLock] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {}
  }, [settings]);

  // Live sync when external tools (e.g. AI agent) update screen time settings/data
  useEffect(() => {
    const onAppDataChanged = (e: Event) => {
      const key = (e as CustomEvent<{ key?: string }>).detail?.key;
      if (key === SETTINGS_KEY) setSettings(loadSettings());
      if (key === DATA_KEY) setData(loadData());
    };
    window.addEventListener("jee-app-data-changed", onAppDataChanged);
    return () => window.removeEventListener("jee-app-data-changed", onAppDataChanged);
  }, []);

  // Persist every 5 seconds & on unload so we stay snappy and accurate
  useEffect(() => {
    const save = () => {
      try {
        localStorage.setItem(DATA_KEY, JSON.stringify(data));
      } catch {}
    };
    const t = setTimeout(save, 1000);
    window.addEventListener("beforeunload", save);
    return () => {
      clearTimeout(t);
      window.removeEventListener("beforeunload", save);
    };
  }, [data]);

  const limitSeconds = useMemo(() => {
    return settings.limitUnit === "hours"
      ? settings.limitValue * 3600
      : settings.limitValue * 60;
  }, [settings.limitValue, settings.limitUnit]);

  const isLimitExceeded = settings.limitEnabled && data.todaySeconds >= limitSeconds;
  const isLocked = isTestLock || isLimitExceeded;

  // Realtime automatic active-time counter (counts while tab is visible & not locked)
  useEffect(() => {
    const interval = setInterval(() => {
      if (document.visibilityState !== "visible" || isLocked) return;
      const today = getLocalDateStr();
      setData((prev) => {
        if (prev.date !== today) {
          return { date: today, todaySeconds: 1, totalSeconds: prev.totalSeconds + 1 };
        }
        return {
          date: today,
          todaySeconds: prev.todaySeconds + 1,
          totalSeconds: prev.totalSeconds + 1,
        };
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [isLocked]);

  const updateSettings = useCallback((patch: Partial<ScreenTimeSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const resetToday = useCallback(() => {
    setIsTestLock(false);
    setData((prev) => {
      const next = { date: getLocalDateStr(), todaySeconds: 0, totalSeconds: prev.totalSeconds };
      try {
        localStorage.setItem(DATA_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  const dismissLockReset = useCallback(() => {
    if (isTestLock) {
      setIsTestLock(false);
      return;
    }
    resetToday();
  }, [isTestLock, resetToday]);

  const remainingSeconds = Math.max(0, limitSeconds - data.todaySeconds);
  const progressPct = limitSeconds > 0 ? Math.min(100, Math.round((data.todaySeconds / limitSeconds) * 100)) : 0;

  const value = useMemo<ScreenTimeContextType>(
    () => ({
      todaySeconds: data.todaySeconds,
      totalSeconds: data.totalSeconds,
      settings,
      updateSettings,
      limitSeconds,
      remainingSeconds,
      progressPct,
      isLocked,
      isTestLock,
      triggerTestLock: () => setIsTestLock(true),
      dismissLockReset,
      resetToday,
    }),
    [
      data.todaySeconds,
      data.totalSeconds,
      settings,
      updateSettings,
      limitSeconds,
      remainingSeconds,
      progressPct,
      isLocked,
      isTestLock,
      dismissLockReset,
      resetToday,
    ]
  );

  return <ScreenTimeContext.Provider value={value}>{children}</ScreenTimeContext.Provider>;
}

export function useScreenTimeContext() {
  const ctx = useContext(ScreenTimeContext);
  if (!ctx) throw new Error("useScreenTimeContext must be used inside ScreenTimeProvider");
  return ctx;
}
