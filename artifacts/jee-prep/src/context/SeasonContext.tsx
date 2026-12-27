import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

export type SeasonId = "winter" | "autumn" | "rainy" | "spring" | "summer";
export type SeasonSetting = "auto" | "off" | SeasonId;

export type FestivalId =
  | "diwali"
  | "holi"
  | "navratri"
  | "shivaratri"
  | "janmashtami"
  | "ganesh"
  | "ramnavami"
  | "sankranti"
  | "chhath"
  | "christmas";
export type FestivalSetting = "auto" | "off" | FestivalId;
export type PerfMode = "auto" | "high" | "balanced" | "eco";
export type PerfTier = "high" | "balanced" | "eco";

export interface FestivalMeta {
  id: FestivalId;
  label: string;
  month: number; // 1..12 (approximate recurring window for lunar festivals; fixed for Dec 25 & Jan 14)
  day: number;
  windowBefore: number;
  windowAfter: number;
  colors: string[];
  accentHex: string;
}

export const FESTIVALS: FestivalMeta[] = [
  { id: "sankranti", label: "Makar Sankranti", month: 1, day: 14, windowBefore: 3, windowAfter: 1, colors: ["#f59e0b", "#38bdf8", "#fb7185", "#fde047"], accentHex: "#f59e0b" },
  { id: "shivaratri", label: "Maha Shivaratri", month: 2, day: 26, windowBefore: 3, windowAfter: 1, colors: ["#67e8f9", "#a5b4fc", "#e2e8f0", "#38bdf8"], accentHex: "#818cf8" },
  { id: "holi", label: "Holi", month: 3, day: 14, windowBefore: 4, windowAfter: 1, colors: ["#ec4899", "#facc15", "#22c55e", "#38bdf8", "#a855f7", "#fb923c"], accentHex: "#ec4899" },
  { id: "ramnavami", label: "Ram Navami", month: 4, day: 6, windowBefore: 3, windowAfter: 1, colors: ["#fb923c", "#facc15", "#fde68a", "#ef4444"], accentHex: "#f97316" },
  { id: "janmashtami", label: "Janmashtami", month: 8, day: 16, windowBefore: 3, windowAfter: 1, colors: ["#06b6d4", "#22c55e", "#facc15", "#6366f1"], accentHex: "#06b6d4" },
  { id: "ganesh", label: "Ganesh Chaturthi", month: 8, day: 27, windowBefore: 4, windowAfter: 5, colors: ["#f97316", "#ef4444", "#facc15", "#fb7185"], accentHex: "#f97316" },
  { id: "navratri", label: "Navratri / Dussehra", month: 10, day: 2, windowBefore: 5, windowAfter: 2, colors: ["#f59e0b", "#ec4899", "#ef4444", "#fde047"], accentHex: "#f59e0b" },
  { id: "diwali", label: "Diwali", month: 10, day: 20, windowBefore: 5, windowAfter: 2, colors: ["#fbbf24", "#fb923c", "#f43f5e", "#fde047", "#38bdf8"], accentHex: "#fbbf24" },
  { id: "chhath", label: "Chhath Puja", month: 10, day: 27, windowBefore: 3, windowAfter: 1, colors: ["#fb923c", "#fde047", "#f59e0b", "#fda4af"], accentHex: "#fb923c" },
  { id: "christmas", label: "Christmas", month: 12, day: 25, windowBefore: 10, windowAfter: 2, colors: ["#ffffff", "#bae6fd", "#ef4444", "#22c55e", "#fde047"], accentHex: "#38bdf8" },
];

export function detectActiveFestival(now = new Date()): FestivalId | null {
  const year = now.getFullYear();
  const msDay = 86400000;
  for (const f of FESTIVALS) {
    const festDate = new Date(year, f.month - 1, f.day);
    const diffDays = (now.getTime() - festDate.getTime()) / msDay;
    if (diffDays >= -f.windowBefore && diffDays <= f.windowAfter) {
      return f.id;
    }
  }
  return null;
}

export interface CitySearchResult {
  name: string;
  admin1?: string;
  country?: string;
  latitude: number;
  longitude: number;
}

export interface WeatherSnapshot {
  tempC: number;
  windKmh: number;
  code: number;
  label: string;
  city?: string;
  updatedAt: number;
}

interface SeasonContextType {
  setting: SeasonSetting;
  setSetting: (s: SeasonSetting) => void;
  activeSeason: SeasonId | null;
  festivalSetting: FestivalSetting;
  setFestivalSetting: (f: FestivalSetting) => void;
  activeFestival: FestivalId | null;
  weather: WeatherSnapshot | null;
  weatherEnabled: boolean;
  weatherStatus: "idle" | "loading" | "ok" | "denied" | "error";
  manualCity: CitySearchResult | null;
  searchCities: (query: string) => Promise<CitySearchResult[]>;
  selectManualCity: (city: CitySearchResult) => Promise<void>;
  clearManualCity: () => void;
  requestLocationWeather: () => void;
  disableWeather: () => void;
  particleSize: number;
  setParticleSize: (v: number) => void;
  particleSpeed: number;
  setParticleSpeed: (v: number) => void;
  particleCount: number;
  setParticleCount: (v: number) => void;
  resetParticlePrefs: () => void;
  perfMode: PerfMode;
  setPerfMode: (m: PerfMode) => void;
  effectivePerfTier: PerfTier;
  measuredFps: number;
}

const SEASON_KEY = "jee_season_setting_v1";
const FESTIVAL_KEY = "jee_festival_setting_v1";
const WEATHER_ENABLED_KEY = "jee_weather_enabled_v1";
const WEATHER_CACHE_KEY = "jee_weather_cache_v1";
const MANUAL_CITY_KEY = "jee_manual_city_v1";
const PARTICLE_PREFS_KEY = "jee_season_particles_v1";
const PERF_MODE_KEY = "jee_perf_mode_v1";

function detectHardwareBaselineTier(): PerfTier {
  try {
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      return "eco";
    }
    const nav = typeof navigator !== "undefined" ? (navigator as any) : null;
    const mem = typeof nav?.deviceMemory === "number" ? nav.deviceMemory : 8;
    const cores = typeof nav?.hardwareConcurrency === "number" ? nav.hardwareConcurrency : 8;
    if (mem <= 2 || cores <= 2) return "eco";
    if (mem <= 4 || cores <= 4) return "balanced";
  } catch {}
  return "high";
}

function detectCalendarSeason(): SeasonId {
  const m = new Date().getMonth();
  if (m === 10 || m === 11 || m === 0 || m === 1) return "winter";
  if (m >= 2 && m <= 3) return "spring";
  if (m >= 4 && m <= 5) return "summer";
  if (m >= 6 && m <= 8) return "rainy";
  return "autumn";
}

function describeWeatherCode(code: number): string {
  if (code === 0) return "Clear";
  if (code <= 3) return "Cloudy";
  if (code >= 45 && code <= 48) return "Foggy";
  if (code >= 51 && code <= 67) return "Rain";
  if (code >= 71 && code <= 77) return "Snow";
  if (code >= 80 && code <= 82) return "Showers";
  if (code >= 95) return "Storm";
  return "Mild";
}

function seasonFromWeather(w: WeatherSnapshot): SeasonId {
  if ((w.code >= 51 && w.code <= 67) || (w.code >= 80 && w.code <= 82) || w.code >= 95) return "rainy";
  if ((w.code >= 71 && w.code <= 77) || w.tempC <= 14) return "winter";
  return detectCalendarSeason();
}

async function reverseGeocodeCity(lat: number, lon: number): Promise<string | undefined> {
  try {
    const r = await fetch(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&localityLanguage=en`
    );
    if (r.ok) {
      const d = await r.json();
      const city = d.city || d.locality || d.principalSubdivision;
      if (city && typeof city === "string") return city;
    }
  } catch {}
  try {
    const r = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`
    );
    if (r.ok) {
      const d = await r.json();
      const a = d.address;
      const city = a?.city || a?.town || a?.village || a?.suburb || a?.county || a?.state_district;
      if (city && typeof city === "string") return city;
    }
  } catch {}
  return undefined;
}

async function fetchOpenMeteo(lat: number, lon: number, city?: string): Promise<WeatherSnapshot> {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&current=temperature_2m,weather_code,wind_speed_10m&current_weather=true`;
  const [res, resolvedCity] = await Promise.all([
    fetch(url),
    city ? Promise.resolve(city) : reverseGeocodeCity(lat, lon),
  ]);
  if (!res.ok) throw new Error("Open-Meteo request failed");
  const json = await res.json();
  const cur = json?.current;
  const cw = json?.current_weather;
  const temp = cur?.temperature_2m ?? cw?.temperature;
  const code = cur?.weather_code ?? cw?.weathercode ?? 0;
  const wind = cur?.wind_speed_10m ?? cw?.windspeed ?? 0;
  if (typeof temp !== "number" || !Number.isFinite(temp)) {
    throw new Error("Invalid temperature from Open-Meteo");
  }
  return {
    tempC: Math.round(temp * 10) / 10,
    windKmh: Math.round(Number(wind) || 0),
    code: Number(code) || 0,
    label: describeWeatherCode(Number(code) || 0),
    city: resolvedCity,
    updatedAt: Date.now(),
  };
}

async function fetchWttrFallback(): Promise<WeatherSnapshot> {
  const res = await fetch("https://wttr.in/?format=j1");
  if (!res.ok) throw new Error("wttr fallback failed");
  const json = await res.json();
  const cur = json?.current_condition?.[0];
  const area = json?.nearest_area?.[0]?.areaName?.[0]?.value;
  if (!cur) throw new Error("Missing wttr current_condition");
  return {
    tempC: Math.round(Number(cur.temp_C) * 10) / 10,
    windKmh: Math.round(Number(cur.windspeedKmph) || 0),
    code: 0,
    label: cur.weatherDesc?.[0]?.value || "Live",
    city: area || undefined,
    updatedAt: Date.now(),
  };
}

const SeasonContext = createContext<SeasonContextType | undefined>(undefined);

export function SeasonProvider({ children }: { children: React.ReactNode }) {
  const [setting, setSettingState] = useState<SeasonSetting>(() => {
    try {
      const saved = localStorage.getItem(SEASON_KEY) as SeasonSetting | null;
      if (saved && ["auto", "off", "winter", "autumn", "rainy", "spring", "summer"].includes(saved)) return saved;
    } catch {}
    return "auto";
  });

  const [festivalSetting, setFestivalSettingState] = useState<FestivalSetting>(() => {
    try {
      const saved = localStorage.getItem(FESTIVAL_KEY) as FestivalSetting | null;
      if (saved) return saved;
    } catch {}
    return "auto";
  });

  const [manualCity, setManualCity] = useState<CitySearchResult | null>(() => {
    try {
      const raw = localStorage.getItem(MANUAL_CITY_KEY);
      if (raw) return JSON.parse(raw) as CitySearchResult;
    } catch {}
    return null;
  });

  const [weatherEnabled, setWeatherEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem(WEATHER_ENABLED_KEY) === "true";
    } catch {
      return false;
    }
  });

  const [weather, setWeather] = useState<WeatherSnapshot | null>(() => {
    try {
      const raw = localStorage.getItem(WEATHER_CACHE_KEY);
      if (raw) return JSON.parse(raw) as WeatherSnapshot;
    } catch {}
    return null;
  });

  const [weatherStatus, setWeatherStatus] = useState<"idle" | "loading" | "ok" | "denied" | "error">("idle");

  const [particleSize, setParticleSizeState] = useState<number>(() => {
    try {
      const p = JSON.parse(localStorage.getItem(PARTICLE_PREFS_KEY) || "{}");
      return typeof p.size === "number" ? p.size : 1.0;
    } catch { return 1.0; }
  });
  const [particleSpeed, setParticleSpeedState] = useState<number>(() => {
    try {
      const p = JSON.parse(localStorage.getItem(PARTICLE_PREFS_KEY) || "{}");
      return typeof p.speed === "number" ? p.speed : 1.0;
    } catch { return 1.0; }
  });
  const [particleCount, setParticleCountState] = useState<number>(() => {
    try {
      const p = JSON.parse(localStorage.getItem(PARTICLE_PREFS_KEY) || "{}");
      return typeof p.count === "number" ? p.count : 120;
    } catch { return 120; }
  });

  const [perfMode, setPerfModeState] = useState<PerfMode>(() => {
    try {
      const saved = localStorage.getItem(PERF_MODE_KEY) as PerfMode | null;
      if (saved && ["auto", "high", "balanced", "eco"].includes(saved)) return saved;
    } catch {}
    return "auto";
  });

  const [autoTier, setAutoTier] = useState<PerfTier>(() => detectHardwareBaselineTier());
  const [measuredFps, setMeasuredFps] = useState<number>(60);

  const setPerfMode = useCallback((next: PerfMode) => {
    setPerfModeState(next);
    try { localStorage.setItem(PERF_MODE_KEY, next); } catch {}
    if (next === "auto") {
      setAutoTier(detectHardwareBaselineTier());
    }
  }, []);

  // Lightweight live FPS auto-optimizer: steps down automatically on lag spikes
  // and recovers smoothly when the tab runs cleanly again.
  useEffect(() => {
    if (perfMode !== "auto") return;
    let raf = 0;
    let frames = 0;
    let windowStart = performance.now();
    let smoothWindows = 0;
    let paused = document.visibilityState === "hidden";

    const onVis = () => {
      paused = document.visibilityState === "hidden";
      frames = 0;
      windowStart = performance.now();
    };
    document.addEventListener("visibilitychange", onVis);

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (paused) return;
      frames++;
      const elapsed = now - windowStart;
      if (elapsed < 1800) return;

      const fps = Math.round((frames * 1000) / elapsed);
      setMeasuredFps(fps);
      frames = 0;
      windowStart = now;

      if (fps < 24) {
        smoothWindows = 0;
        setAutoTier("eco");
      } else if (fps < 38) {
        smoothWindows = 0;
        setAutoTier((prev) => (prev === "high" ? "balanced" : prev));
      } else if (fps >= 54) {
        smoothWindows++;
        if (smoothWindows >= 3) {
          smoothWindows = 0;
          setAutoTier((prev) => {
            const baseline = detectHardwareBaselineTier();
            if (baseline === "eco") return "eco";
            if (prev === "eco") return "balanced";
            if (prev === "balanced" && baseline === "high") return "high";
            return prev;
          });
        }
      } else {
        smoothWindows = 0;
      }
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [perfMode]);

  const effectivePerfTier: PerfTier = perfMode === "auto" ? autoTier : perfMode;

  const saveParticlePrefs = useCallback((size: number, speed: number, count: number) => {
    try {
      localStorage.setItem(PARTICLE_PREFS_KEY, JSON.stringify({ size, speed, count }));
    } catch {}
  }, []);

  const setParticleSize = useCallback((v: number) => { setParticleSizeState(v); saveParticlePrefs(v, particleSpeed, particleCount); }, [particleSpeed, particleCount, saveParticlePrefs]);
  const setParticleSpeed = useCallback((v: number) => { setParticleSpeedState(v); saveParticlePrefs(particleSize, v, particleCount); }, [particleSize, particleCount, saveParticlePrefs]);
  const setParticleCount = useCallback((v: number) => { setParticleCountState(v); saveParticlePrefs(particleSize, particleSpeed, v); }, [particleSize, particleSpeed, saveParticlePrefs]);
  const resetParticlePrefs = useCallback(() => { setParticleSizeState(1.0); setParticleSpeedState(1.0); setParticleCountState(120); saveParticlePrefs(1.0, 1.0, 120); }, [saveParticlePrefs]);

  const setSetting = useCallback((next: SeasonSetting) => {
    setSettingState(next);
    try { localStorage.setItem(SEASON_KEY, next); } catch {}
  }, []);

  const setFestivalSetting = useCallback((next: FestivalSetting) => {
    setFestivalSettingState(next);
    try { localStorage.setItem(FESTIVAL_KEY, next); } catch {}
  }, []);

  const persistWeather = useCallback((snap: WeatherSnapshot) => {
    setWeather(snap);
    setWeatherEnabled(true);
    setWeatherStatus("ok");
    try {
      localStorage.setItem(WEATHER_ENABLED_KEY, "true");
      localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(snap));
    } catch {}
  }, []);

  const searchCities = useCallback(async (query: string): Promise<CitySearchResult[]> => {
    const q = query.trim();
    if (q.length < 2) return [];
    const res = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=en&format=json`
    );
    if (!res.ok) return [];
    const json = await res.json();
    const list = json?.results || [];
    return list.map((r: any) => ({
      name: r.name,
      admin1: r.admin1,
      country: r.country,
      latitude: r.latitude,
      longitude: r.longitude,
    }));
  }, []);

  const selectManualCity = useCallback(async (city: CitySearchResult) => {
    setManualCity(city);
    setWeatherStatus("loading");
    try {
      localStorage.setItem(MANUAL_CITY_KEY, JSON.stringify(city));
      const snap = await fetchOpenMeteo(city.latitude, city.longitude, city.name);
      persistWeather(snap);
    } catch {
      setWeatherStatus("error");
    }
  }, [persistWeather]);

  const clearManualCity = useCallback(() => {
    setManualCity(null);
    try { localStorage.removeItem(MANUAL_CITY_KEY); } catch {}
  }, []);

  const fallbackIpWeather = useCallback(async () => {
    try {
      const ipRes = await fetch("https://ipwho.is/");
      if (ipRes.ok) {
        const ip = await ipRes.json();
        if (typeof ip?.latitude === "number" && typeof ip?.longitude === "number") {
          const snap = await fetchOpenMeteo(ip.latitude, ip.longitude, ip.city || undefined);
          persistWeather(snap);
          return true;
        }
      }
    } catch {}
    try {
      const snap = await fetchWttrFallback();
      persistWeather(snap);
      return true;
    } catch {}
    return false;
  }, [persistWeather]);

  const requestLocationWeather = useCallback(() => {
    setWeatherStatus("loading");
    // Respect manually chosen city if user explicitly picked one!
    if (manualCity) {
      fetchOpenMeteo(manualCity.latitude, manualCity.longitude, manualCity.name)
        .then(persistWeather)
        .catch(() => setWeatherStatus("error"));
      return;
    }

    const runFallback = async (denied: boolean) => {
      const ok = await fallbackIpWeather();
      if (!ok) setWeatherStatus(denied ? "denied" : "error");
    };

    if (typeof navigator === "undefined" || !navigator.geolocation) {
      void runFallback(false);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const snap = await fetchOpenMeteo(pos.coords.latitude, pos.coords.longitude);
          persistWeather(snap);
        } catch {
          void runFallback(false);
        }
      },
      () => { void runFallback(true); },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
    );
  }, [manualCity, fallbackIpWeather, persistWeather]);

  const disableWeather = useCallback(() => {
    setWeatherEnabled(false);
    setWeather(null);
    setManualCity(null);
    setWeatherStatus("idle");
    try {
      localStorage.removeItem(WEATHER_ENABLED_KEY);
      localStorage.removeItem(WEATHER_CACHE_KEY);
      localStorage.removeItem(MANUAL_CITY_KEY);
    } catch {}
  }, []);

  // Listen for AI season/weather/location/performance control commands
  useEffect(() => {
    const onSeasonControl = async (e: Event) => {
      const d = (e as CustomEvent<Record<string, any>>).detail;
      if (!d) return;
      if (d.cityQuery) {
        const results = await searchCities(String(d.cityQuery));
        if (results.length > 0) {
          await selectManualCity(results[0]);
        }
      }
      if (d.clearManualCity) clearManualCity();
      if (d.weatherEnabled === true) requestLocationWeather();
      if (d.weatherEnabled === false) disableWeather();
      if (d.season) setSetting(d.season);
      if (d.festival) setFestivalSetting(d.festival);
      if (d.perfMode) setPerfMode(d.perfMode);
    };
    window.addEventListener("jee-season-control", onSeasonControl);
    return () => window.removeEventListener("jee-season-control", onSeasonControl);
  }, [searchCities, selectManualCity, clearManualCity, requestLocationWeather, disableWeather, setSetting, setFestivalSetting, setPerfMode]);

  useEffect(() => {
    if (!weatherEnabled) return;
    if (weather && Date.now() - weather.updatedAt < 15 * 60 * 1000) {
      setWeatherStatus("ok");
      return;
    }
    requestLocationWeather();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weatherEnabled]);

  const activeSeason: SeasonId | null = useMemo(() => {
    if (setting === "off") return null;
    if (setting !== "auto") return setting;
    if (weather) return seasonFromWeather(weather);
    return detectCalendarSeason();
  }, [setting, weather]);

  const activeFestival: FestivalId | null = useMemo(() => {
    if (festivalSetting === "off") return null;
    if (festivalSetting !== "auto") return festivalSetting;
    return detectActiveFestival();
  }, [festivalSetting]);

  const value = useMemo(
    () => ({
      setting, setSetting, activeSeason,
      festivalSetting, setFestivalSetting, activeFestival,
      weather, weatherEnabled, weatherStatus,
      manualCity, searchCities, selectManualCity, clearManualCity,
      requestLocationWeather, disableWeather,
      particleSize, setParticleSize, particleSpeed, setParticleSpeed, particleCount, setParticleCount, resetParticlePrefs,
      perfMode, setPerfMode, effectivePerfTier, measuredFps,
    }),
    [
      setting, setSetting, activeSeason,
      festivalSetting, setFestivalSetting, activeFestival,
      weather, weatherEnabled, weatherStatus,
      manualCity, searchCities, selectManualCity, clearManualCity,
      requestLocationWeather, disableWeather,
      particleSize, setParticleSize, particleSpeed, setParticleSpeed, particleCount, setParticleCount, resetParticlePrefs,
      perfMode, setPerfMode, effectivePerfTier, measuredFps,
    ]
  );

  return <SeasonContext.Provider value={value}>{children}</SeasonContext.Provider>;
}

export function useSeasonContext() {
  const ctx = useContext(SeasonContext);
  if (!ctx) throw new Error("useSeasonContext must be used within SeasonProvider");
  return ctx;
}
