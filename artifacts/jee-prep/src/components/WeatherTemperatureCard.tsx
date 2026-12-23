import React, { useMemo } from "react";
import { motion } from "framer-motion";
import { Cloud, CloudRain, CloudLightning, Snowflake, Sun, Leaf, RefreshCw } from "lucide-react";
import { useSeasonContext } from "@/context/SeasonContext";
import { useAppContext } from "@/context/AppContext";

type WeatherVisualMode = "storm" | "rain" | "hot" | "cold" | "normal";

export function WeatherTemperatureCard() {
  const { weather, activeSeason, requestLocationWeather, weatherStatus } = useSeasonContext();
  const { theme } = useAppContext();
  const isDark = theme === "dark";

  // Derive temperature & weather state (falls back cleanly to season estimate if live weather isn't fetched yet)
  const effectiveTemp = useMemo(() => {
    if (weather && Number.isFinite(weather.tempC)) return Math.round(weather.tempC);
    switch (activeSeason) {
      case "summer": return 35;
      case "winter": return 9;
      case "rainy": return 24;
      case "autumn": return 21;
      case "spring":
      default: return 25;
    }
  }, [weather, activeSeason]);

  const code = weather?.code ?? 0;

  const mode: WeatherVisualMode = useMemo(() => {
    if (code >= 95) return "storm";
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || (!weather && activeSeason === "rainy")) {
      return "rain";
    }
    if ((code >= 71 && code <= 77) || effectiveTemp <= 12) return "cold";
    if (effectiveTemp >= 32) return "hot";
    return "normal";
  }, [code, weather, activeSeason, effectiveTemp]);

  // Freeze intensity (0 = mild chill, 1 = deep freeze) for the temperature number
  const freezeIntensity = useMemo(() => {
    if (mode !== "cold") return 0;
    return Math.min(1, Math.max(0.2, (14 - effectiveTemp) / 16));
  }, [mode, effectiveTemp]);

  const modeMeta = {
    storm: {
      label: "Thunderstorm",
      icon: CloudLightning,
      tint: isDark
        ? "from-indigo-950/60 via-slate-900/80 to-purple-950/50"
        : "from-slate-200/90 via-indigo-100/70 to-slate-100/90",
      accent: isDark ? "text-indigo-300" : "text-indigo-700",
    },
    rain: {
      label: "Rainy",
      icon: CloudRain,
      tint: isDark
        ? "from-sky-950/60 via-slate-900/80 to-blue-950/50"
        : "from-sky-100/90 via-blue-50/90 to-slate-100/90",
      accent: isDark ? "text-sky-300" : "text-sky-700",
    },
    hot: {
      label: "High Heat",
      icon: Sun,
      tint: isDark
        ? "from-amber-950/55 via-orange-950/40 to-slate-900/85"
        : "from-amber-100/95 via-orange-50/90 to-yellow-50/95",
      accent: isDark ? "text-amber-300" : "text-amber-700",
    },
    cold: {
      label: effectiveTemp <= 2 ? "Freezing" : "Cold & Frosty",
      icon: Snowflake,
      tint: isDark
        ? "from-cyan-950/65 via-sky-950/55 to-slate-900/85"
        : "from-cyan-100/95 via-sky-50/95 to-blue-100/80",
      accent: isDark ? "text-cyan-200" : "text-cyan-700",
    },
    normal: {
      label: "Mild Daylight",
      icon: Leaf,
      tint: isDark
        ? "from-emerald-950/45 via-slate-900/80 to-sky-950/45"
        : "from-emerald-50/95 via-sky-50/85 to-amber-50/75",
      accent: isDark ? "text-emerald-300" : "text-emerald-700",
    },
  }[mode];

  const StatusIcon = modeMeta.icon;

  // Deterministic particle arrays so renders stay silky smooth
  const rainDrops = useMemo(
    () => Array.from({ length: 18 }, (_, i) => ({ left: 6 + ((i * 19) % 88), delay: (i * 0.14) % 1.4, dur: 0.75 + (i % 4) * 0.12 })),
    []
  );
  const leaves = useMemo(
    () => Array.from({ length: 9 }, (_, i) => ({ top: 14 + ((i * 23) % 70), delay: i * 0.85, dur: 5.5 + (i % 3) * 1.4, rot: 120 + i * 35 })),
    []
  );
  const snowflakes = useMemo(
    () => Array.from({ length: 14 }, (_, i) => ({ left: 5 + ((i * 17) % 90), delay: (i * 0.35) % 3, dur: 3.4 + (i % 4) * 0.7, size: 4 + (i % 3) * 2 })),
    []
  );

  return (
    <div
      className={`relative overflow-hidden rounded-[28px] bg-gradient-to-br ${modeMeta.tint} border transition-all duration-500 p-6 flex flex-col items-center justify-between text-center gap-4 h-full ${
        isDark
          ? "border-white/10 shadow-[12px_12px_28px_rgba(0,0,0,0.45),-8px_-8px_22px_rgba(255,255,255,0.03),inset_0_1px_0_rgba(255,255,255,0.08)]"
          : "border-white/80 shadow-[14px_14px_30px_rgba(148,163,184,0.28),-10px_-10px_24px_rgba(255,255,255,0.95),inset_0_1px_1px_rgba(255,255,255,0.9)]"
      }`}
    >
      {/* ── WEATHER-DRIVEN BACKGROUND ANIMATIONS ────────────────────────── */}

      {/* HOT: Radiant rotating sun & warm light beams */}
      {mode === "hot" && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <motion.div
            animate={{ rotate: 360 }}
            transition={{ repeat: Infinity, duration: 28, ease: "linear" }}
            className="absolute -right-10 -top-12 w-56 h-56 rounded-full"
            style={{
              background:
                "conic-gradient(from 0deg, rgba(251,191,36,0.34), transparent 14%, rgba(251,146,60,0.28) 28%, transparent 42%, rgba(250,204,21,0.32) 58%, transparent 72%, rgba(251,191,36,0.3) 86%, transparent)",
              filter: "blur(6px)",
            }}
          />
          <motion.div
            animate={{ scale: [1, 1.09, 1], opacity: [0.85, 1, 0.85] }}
            transition={{ repeat: Infinity, duration: 3.2, ease: "easeInOut" }}
            className="absolute right-8 top-6 w-20 h-20 rounded-full bg-gradient-to-br from-yellow-200 via-amber-400 to-orange-500 shadow-[0_0_55px_rgba(251,191,36,0.85)]"
          />
        </div>
      )}

      {/* RAIN: Floating clouds + falling raindrops */}
      {mode === "rain" && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <motion.div
            animate={{ x: [-10, 14, -10] }}
            transition={{ repeat: Infinity, duration: 7, ease: "easeInOut" }}
            className="absolute top-2 left-1/4 opacity-70"
          >
            <Cloud className={`w-24 h-24 ${isDark ? "text-slate-600 fill-slate-700/80" : "text-slate-300 fill-slate-200"}`} />
          </motion.div>
          <motion.div
            animate={{ x: [12, -12, 12] }}
            transition={{ repeat: Infinity, duration: 8.5, ease: "easeInOut" }}
            className="absolute top-1 right-16 opacity-60"
          >
            <Cloud className={`w-28 h-28 ${isDark ? "text-slate-700 fill-slate-800/85" : "text-slate-400/70 fill-slate-300/80"}`} />
          </motion.div>

          {rainDrops.map((drop, i) => (
            <motion.span
              key={i}
              initial={{ y: -20, opacity: 0 }}
              animate={{ y: 190, opacity: [0, 0.85, 0.2] }}
              transition={{ repeat: Infinity, duration: drop.dur, delay: drop.delay, ease: "linear" }}
              style={{ left: `${drop.left}%` }}
              className={`absolute top-0 w-[2px] h-5 rounded-full ${isDark ? "bg-sky-300/80" : "bg-sky-500/70"}`}
            />
          ))}
        </div>
      )}

      {/* THUNDERSTORM: Dark clouds + lightning strike flash onto temperature number */}
      {mode === "storm" && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <motion.div
            animate={{ opacity: [0, 0, 0.35, 0, 0.22, 0, 0, 0] }}
            transition={{ repeat: Infinity, duration: 4.2, times: [0, 0.55, 0.58, 0.62, 0.66, 0.72, 0.9, 1] }}
            className="absolute inset-0 bg-indigo-200/70 dark:bg-sky-200/40"
          />
          <motion.div
            animate={{ x: [-8, 12, -8] }}
            transition={{ repeat: Infinity, duration: 6, ease: "easeInOut" }}
            className="absolute -top-4 left-8 opacity-90"
          >
            <Cloud className="w-28 h-28 text-slate-700 fill-slate-800" />
          </motion.div>
          <motion.svg
            viewBox="0 0 60 110"
            className="absolute top-0 left-24 w-16 h-32 drop-shadow-[0_0_16px_rgba(250,204,21,0.95)]"
            animate={{ opacity: [0, 0, 1, 0, 0.9, 0, 0] }}
            transition={{ repeat: Infinity, duration: 4.2, times: [0, 0.55, 0.57, 0.62, 0.65, 0.71, 1] }}
          >
            <polygon points="34,0 10,54 29,54 18,110 52,44 33,44" fill="#fde047" />
          </motion.svg>
          {rainDrops.slice(0, 10).map((drop, i) => (
            <motion.span
              key={i}
              initial={{ y: -15, opacity: 0 }}
              animate={{ y: 185, opacity: [0, 0.75, 0] }}
              transition={{ repeat: Infinity, duration: 0.68, delay: drop.delay, ease: "linear" }}
              style={{ left: `${drop.left}%` }}
              className="absolute top-0 w-[2px] h-6 rounded-full bg-indigo-300/70 rotate-[12deg]"
            />
          ))}
        </div>
      )}

      {/* NORMAL DAYLIGHT: Soft sun halo + gently blowing leaves around temperature */}
      {mode === "normal" && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute -top-10 right-6 w-44 h-44 rounded-full bg-amber-200/30 dark:bg-amber-400/10 blur-2xl" />
          {leaves.map((leaf, i) => (
            <motion.div
              key={i}
              initial={{ x: -30, y: 0, rotate: 0, opacity: 0 }}
              animate={{
                x: [0, 320, 680],
                y: [0, i % 2 === 0 ? -18 : 18, i % 2 === 0 ? 12 : -14],
                rotate: [0, leaf.rot, leaf.rot * 2],
                opacity: [0, 0.85, 0.85, 0],
              }}
              transition={{ repeat: Infinity, duration: leaf.dur, delay: leaf.delay, ease: "easeInOut" }}
              style={{ top: `${leaf.top}%` }}
              className="absolute left-0"
            >
              <Leaf
                className={`w-4 h-4 ${
                  i % 3 === 0
                    ? "text-emerald-500/80 fill-emerald-400/40"
                    : i % 3 === 1
                    ? "text-lime-500/80 fill-lime-400/35"
                    : "text-amber-500/70 fill-amber-400/30"
                }`}
              />
            </motion.div>
          ))}
        </div>
      )}

      {/* COLD / FREEZING: Snowflakes & creeping icy shimmer */}
      {mode === "cold" && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div
            className="absolute inset-0"
            style={{
              boxShadow: `inset 0 0 ${Math.round(35 + freezeIntensity * 45)}px rgba(125,211,252,${0.2 + freezeIntensity * 0.35})`,
            }}
          />
          {snowflakes.map((flake, i) => (
            <motion.span
              key={i}
              initial={{ y: -15, x: 0, opacity: 0 }}
              animate={{ y: 185, x: [0, i % 2 === 0 ? 16 : -16, 0], opacity: [0, 0.9, 0.3] }}
              transition={{ repeat: Infinity, duration: flake.dur, delay: flake.delay, ease: "linear" }}
              style={{ left: `${flake.left}%`, width: flake.size, height: flake.size }}
              className="absolute top-0 rounded-full bg-white shadow-[0_0_8px_rgba(186,230,253,0.9)]"
            />
          ))}
        </div>
      )}

      {/* ── MAIN TEMPERATURE READOUT (NO CITY NAME) ─────────────────────── */}
      <div className="relative z-10 flex flex-col items-center gap-3 my-auto">
        <div
          className={`w-14 h-14 sm:w-16 sm:h-16 rounded-2xl flex items-center justify-center shrink-0 border ${
            isDark
              ? "bg-white/8 border-white/15 shadow-[inset_2px_2px_6px_rgba(0,0,0,0.45)]"
              : "bg-white/75 border-white shadow-[6px_6px_14px_rgba(148,163,184,0.22),-4px_-4px_10px_rgba(255,255,255,0.9)]"
          }`}
        >
          <StatusIcon className={`w-7 h-7 sm:w-8 sm:h-8 ${modeMeta.accent}`} />
        </div>

        <div className="relative select-none">
          <div className="flex items-start leading-none relative">
            <motion.span
              className={`text-5xl sm:text-6xl font-black tracking-tight tabular-nums relative ${
                mode === "cold"
                  ? "text-transparent bg-clip-text bg-gradient-to-b from-white via-cyan-200 to-sky-500 drop-shadow-[0_0_16px_rgba(56,189,248,0.65)]"
                  : mode === "hot"
                  ? "text-transparent bg-clip-text bg-gradient-to-b from-amber-400 via-orange-500 to-rose-500"
                  : isDark
                  ? "text-white"
                  : "text-slate-900"
              }`}
              animate={
                mode === "storm"
                  ? {
                      textShadow: [
                        "0 0 0px rgba(253,224,71,0)",
                        "0 0 28px rgba(253,224,71,0.95)",
                        "0 0 0px rgba(253,224,71,0)",
                      ],
                      x: [0, -2, 2, 0],
                    }
                  : undefined
              }
              transition={
                mode === "storm"
                  ? { repeat: Infinity, duration: 4.2, times: [0.55, 0.58, 0.66, 0.7] }
                  : undefined
              }
            >
              {effectiveTemp}°
            </motion.span>
            <span className={`text-xl font-bold mt-1.5 ml-0.5 ${isDark ? "text-slate-300" : "text-slate-600"}`}>
              C
            </span>

            {/* Electric Crack Fracture SVG over temperature number during Thunderstorm */}
            {mode === "storm" && (
              <motion.svg
                viewBox="0 0 120 70"
                className="pointer-events-none absolute -inset-1 w-full h-full"
                animate={{ opacity: [0, 0, 1, 0.6, 0, 0] }}
                transition={{ repeat: Infinity, duration: 4.2, times: [0, 0.55, 0.58, 0.64, 0.72, 1] }}
              >
                <path
                  d="M28 4 L44 26 L36 34 L58 58 M44 26 L62 18 M36 34 L18 46"
                  fill="none"
                  stroke="#fef08a"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </motion.svg>
            )}
          </div>

          <div className="flex items-center justify-center gap-2 mt-1.5">
            <span className={`text-xs font-bold uppercase tracking-wider ${modeMeta.accent}`}>
              {modeMeta.label}
            </span>
            {activeSeason && (
              <span className={`text-[11px] font-medium capitalize ${isDark ? "text-slate-400" : "text-slate-500"}`}>
                · {activeSeason}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Minimal Right Sync Action (No city name shown) */}
      <div className="relative z-10 flex items-center gap-3">
        <button
          type="button"
          onClick={requestLocationWeather}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-bold border transition-all cursor-pointer hover:scale-[1.03] active:scale-95 ${
            isDark
              ? "bg-white/8 hover:bg-white/14 border-white/12 text-slate-200"
              : "bg-white/80 hover:bg-white border-white text-slate-700 shadow-[5px_5px_12px_rgba(148,163,184,0.22),-4px_-4px_10px_rgba(255,255,255,0.9)]"
          }`}
          title="Sync live local temperature"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${weatherStatus === "loading" ? "animate-spin" : ""}`} />
          <span>{weatherStatus === "loading" ? "Syncing..." : weather ? "Synced" : "Sync Temp"}</span>
        </button>
      </div>
    </div>
  );
}
