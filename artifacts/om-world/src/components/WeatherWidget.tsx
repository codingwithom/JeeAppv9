import { useCallback, useEffect, useState } from "react";
import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  Droplets,
  MapPin,
  RefreshCw,
  Sun,
  Wind,
} from "lucide-react";

interface WeatherData {
  temperature: number;
  windspeed: number;
  humidity?: number;
  weathercode: number;
  locationLabel: string;
  updatedAt: string;
  cached?: boolean;
}

const WEATHER_CACHE_KEY = "om_world_weather_cache";

function describeWeather(code: number): { label: string; icon: typeof Sun } {
  if (code === 0) return { label: "Clear sky", icon: Sun };
  if (code <= 3) return { label: "Partly cloudy", icon: Cloud };
  if (code <= 48) return { label: "Foggy", icon: CloudFog };
  if (code <= 67 || (code >= 80 && code <= 82)) return { label: "Rain", icon: CloudRain };
  if (code <= 77 || (code >= 85 && code <= 86)) return { label: "Snow", icon: CloudSnow };
  if (code >= 95) return { label: "Thunderstorm", icon: CloudLightning };
  return { label: "Cloudy", icon: Cloud };
}

function loadCachedWeather(): WeatherData | null {
  try {
    const raw = localStorage.getItem(WEATHER_CACHE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as WeatherData;
  } catch {
    return null;
  }
}

export default function WeatherWidget({ isOnline }: { isOnline: boolean }) {
  const [weather, setWeather] = useState<WeatherData | null>(() => loadCachedWeather());
  const [loading, setLoading] = useState(false);

  const fetchWeather = useCallback(async () => {
    if (!navigator.onLine) {
      const cached = loadCachedWeather();
      if (cached) setWeather({ ...cached, cached: true });
      return;
    }

    setLoading(true);
    const getCoords = (): Promise<{ lat: number; lon: number; label: string }> =>
      new Promise((resolve) => {
        if (!navigator.geolocation) {
          resolve({ lat: 28.6139, lon: 77.209, label: "New Delhi, IN" });
          return;
        }
        navigator.geolocation.getCurrentPosition(
          (pos) =>
            resolve({
              lat: pos.coords.latitude,
              lon: pos.coords.longitude,
              label: "Current Location",
            }),
          () => resolve({ lat: 28.6139, lon: 77.209, label: "New Delhi, IN" }),
          { timeout: 4000, maximumAge: 600000 }
        );
      });

    try {
      const { lat, lon, label } = await getCoords();
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m`;
      const res = await fetch(url);
      if (!res.ok) throw new Error("Weather unavailable");
      const json = await res.json();
      const current = json.current || {};
      const next: WeatherData = {
        temperature: Math.round(current.temperature_2m ?? 0),
        windspeed: Math.round(current.wind_speed_10m ?? 0),
        humidity: current.relative_humidity_2m,
        weathercode: current.weather_code ?? 0,
        locationLabel: label,
        updatedAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        cached: false,
      };
      setWeather(next);
      try {
        localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
    } catch {
      const cached = loadCachedWeather();
      if (cached) setWeather({ ...cached, cached: true });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchWeather();
  }, [fetchWeather, isOnline]);

  const info = describeWeather(weather?.weathercode ?? 0);
  const WeatherIcon = info.icon;

  return (
    <div className="flex flex-col justify-between h-full">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#94A3B8]">
            Weather
          </p>
          <div className="flex items-center gap-1.5 text-xs font-medium text-[#475569] mt-1">
            <MapPin className="h-3.5 w-3.5 text-[#3B82F6]" />
            <span>{weather?.locationLabel || "Locating..."}</span>
          </div>
        </div>
        <button
          onClick={fetchWeather}
          disabled={loading}
          title="Refresh weather"
          className="p-2 rounded-full frost-inset text-[#475569] hover:text-[#0F172A] tactile cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      {weather ? (
        <div className="mt-5 flex items-end justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-[#3B82F6] to-[#6366F1] flex items-center justify-center text-white shadow-lg shadow-blue-500/25">
              <WeatherIcon className="h-6 w-6" />
            </div>
            <div>
              <div className="text-3xl font-extrabold font-clock tracking-tight leading-none text-[#0F172A]">
                {weather.temperature}°C
              </div>
              <div className="text-xs font-medium text-[#475569] mt-1">{info.label}</div>
            </div>
          </div>

          <div className="flex flex-col items-end gap-1 text-[11px] font-medium text-[#475569]">
            <span className="inline-flex items-center gap-1 font-clock">
              <Wind className="h-3 w-3 text-[#6366F1]" /> {weather.windspeed} km/h
            </span>
            {weather.humidity !== undefined && (
              <span className="inline-flex items-center gap-1 font-clock">
                <Droplets className="h-3 w-3 text-[#3B82F6]" /> {weather.humidity}%
              </span>
            )}
            <span className="text-[10px] text-[#94A3B8]">
              {weather.cached ? "Cached • " : "Updated "}
              {weather.updatedAt}
            </span>
          </div>
        </div>
      ) : (
        <div className="mt-6 text-xs text-[#475569]">
          {isOnline ? "Loading live forecast..." : "Connect once to cache your local forecast."}
        </div>
      )}
    </div>
  );
}
