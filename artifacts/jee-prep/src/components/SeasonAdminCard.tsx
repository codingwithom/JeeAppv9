import React, { useState } from "react";
import {
  Snowflake, Leaf, CloudRain, Sun, Flower2, Power, MapPin, Loader2, Sparkles, RotateCcw, Search, X
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import {
  FESTIVALS,
  useSeasonContext,
  type CitySearchResult,
  type FestivalSetting,
  type PerfMode,
  type SeasonSetting,
} from "@/context/SeasonContext";
import { cn } from "@/lib/utils";

const SEASON_OPTIONS: Array<{ id: SeasonSetting; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "auto", label: "Auto (Date / Weather)", icon: Sparkles },
  { id: "off", label: "Off (Normal)", icon: Power },
  { id: "winter", label: "Winter (Snow)", icon: Snowflake },
  { id: "autumn", label: "Autumn (Leaves + Mint)", icon: Leaf },
  { id: "rainy", label: "Rainy (Rain Drops)", icon: CloudRain },
  { id: "spring", label: "Spring (Petals)", icon: Flower2 },
  { id: "summer", label: "Summer (Warm)", icon: Sun },
];

export function SeasonAdminCard() {
  const {
    setting, setSetting, activeSeason,
    festivalSetting, setFestivalSetting, activeFestival,
    weather, weatherEnabled, weatherStatus,
    manualCity, searchCities, selectManualCity, clearManualCity,
    requestLocationWeather, disableWeather,
    particleSize, setParticleSize,
    particleSpeed, setParticleSpeed,
    particleCount, setParticleCount,
    resetParticlePrefs,
    perfMode, setPerfMode, effectivePerfTier, measuredFps,
  } = useSeasonContext();

  const [cityQuery, setCityQuery] = useState("");
  const [cityResults, setCityResults] = useState<CitySearchResult[]>([]);
  const [searchingCity, setSearchingCity] = useState(false);

  const handleCitySearch = async () => {
    if (cityQuery.trim().length < 2) return;
    setSearchingCity(true);
    try {
      const res = await searchCities(cityQuery);
      setCityResults(res);
    } finally {
      setSearchingCity(false);
    }
  };

  return (
    <div className="bg-card border border-border rounded-2xl p-5 md:p-6 space-y-6">
      {/* Header + Current Weather */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-foreground">Season, Location &amp; Weather</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Season: <strong className="text-foreground capitalize">{activeSeason ?? "Off (Normal)"}</strong>
            {" · "}
            Festival: <strong className="text-foreground capitalize">{activeFestival ?? "Off"}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {weather && (
            <span className="px-3 py-1 rounded-full text-xs font-semibold bg-primary/10 text-primary border border-primary/25">
              {weather.tempC}°C · {weather.label}{weather.city ? ` · ${weather.city}` : ""}
            </span>
          )}
          {weatherEnabled ? (
            <>
              <Button size="sm" variant="outline" onClick={requestLocationWeather} className="h-8 text-xs rounded-xl gap-1.5">
                {weatherStatus === "loading" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MapPin className="h-3.5 w-3.5" />}
                Refresh
              </Button>
              <Button size="sm" variant="ghost" onClick={disableWeather} className="h-8 text-xs rounded-xl text-muted-foreground">
                Disable
              </Button>
            </>
          ) : (
            <Button size="sm" onClick={requestLocationWeather} className="h-8 text-xs rounded-xl gap-1.5 font-semibold">
              {weatherStatus === "loading" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MapPin className="h-3.5 w-3.5" />}
              Use GPS Location
            </Button>
          )}
        </div>
      </div>

      {/* Exact City Search Override */}
      <div className="space-y-2.5 p-3.5 rounded-xl bg-muted/30 border border-border/70">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
            <Search className="h-3.5 w-3.5 text-primary" /> Choose Exact City (overrides wrong GPS/IP)
          </span>
          {manualCity && (
            <button
              onClick={clearManualCity}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X className="h-3 w-3" /> Clear ({manualCity.name})
            </button>
          )}
        </div>
        <div className="flex gap-2">
          <Input
            value={cityQuery}
            onChange={(e) => setCityQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleCitySearch()}
            placeholder="Search city (e.g. Kota, Delhi, Patna, Mumbai)..."
            className="h-9 text-xs bg-background"
          />
          <Button size="sm" onClick={handleCitySearch} disabled={searchingCity} className="h-9 px-4 text-xs font-semibold rounded-xl shrink-0">
            {searchingCity ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Search"}
          </Button>
        </div>
        {cityResults.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
            {cityResults.map((c, idx) => (
              <button
                key={`${c.name}-${idx}`}
                type="button"
                onClick={async () => {
                  await selectManualCity(c);
                  setCityResults([]);
                  setCityQuery("");
                }}
                className="text-left px-3 py-2 rounded-lg border border-border/70 bg-card hover:border-primary/50 text-xs transition-colors cursor-pointer"
              >
                <span className="font-bold text-foreground">{c.name}</span>
                <span className="text-muted-foreground">
                  {[c.admin1, c.country].filter(Boolean).length ? `, ${[c.admin1, c.country].filter(Boolean).join(", ")}` : ""}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Season Selector */}
      <div className="space-y-2">
        <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Season Theme</span>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          {SEASON_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = setting === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSetting(opt.id)}
                className={cn(
                  "flex flex-col items-center justify-center gap-1.5 px-2.5 py-3 rounded-xl border text-xs font-semibold transition-all cursor-pointer text-center",
                  active ? "bg-primary/12 border-primary text-primary shadow-sm" : "bg-muted/40 border-border/70 text-foreground hover:border-primary/40"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="leading-tight">{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Festival Effects Selector (Auto / Off / Preview any Indian Festival + Christmas) */}
      <div className="pt-4 border-t border-border/60 space-y-2.5">
        <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground block">
          Festival Effects &amp; Click Animations
        </span>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: "auto", label: "Auto (By Date)" },
              { id: "off", label: "Off" },
              ...FESTIVALS.map((f) => ({ id: f.id, label: f.label })),
            ] as Array<{ id: FestivalSetting; label: string }>
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFestivalSetting(f.id)}
              className={cn(
                "px-3 py-1.5 rounded-full text-xs font-semibold border transition-all cursor-pointer",
                festivalSetting === f.id
                  ? "bg-primary text-primary-foreground border-primary shadow-sm"
                  : "bg-muted/40 border-border/70 text-foreground hover:border-primary/40"
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Size, Speed & Particle Count Controls */}
      <div className="pt-4 border-t border-border/60 space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Particle Controls</span>
          <Button size="sm" variant="ghost" onClick={resetParticlePrefs} className="h-7 text-xs gap-1 text-muted-foreground">
            <RotateCcw className="h-3 w-3" /> Reset
          </Button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="space-y-2">
            <div className="flex justify-between text-xs font-medium">
              <span className="text-foreground">Size</span>
              <span className="font-mono text-primary">{particleSize.toFixed(1)}×</span>
            </div>
            <Slider value={[particleSize]} min={0.5} max={2.5} step={0.1} onValueChange={([v]) => setParticleSize(v)} />
          </div>
          <div className="space-y-2">
            <div className="flex justify-between text-xs font-medium">
              <span className="text-foreground">Speed</span>
              <span className="font-mono text-primary">{particleSpeed.toFixed(1)}×</span>
            </div>
            <Slider value={[particleSpeed]} min={0.3} max={2.5} step={0.1} onValueChange={([v]) => setParticleSpeed(v)} />
          </div>
          <div className="space-y-2">
            <div className="flex justify-between text-xs font-medium">
              <span className="text-foreground">Particles</span>
              <span className="font-mono text-primary">{particleCount}</span>
            </div>
            <Slider value={[particleCount]} min={20} max={300} step={10} onValueChange={([v]) => setParticleCount(v)} />
          </div>
        </div>
      </div>

      {/* Auto-Optimize Performance Mode */}
      <div className="pt-4 border-t border-border/60 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground block">
              Animation Performance (Auto-Optimize)
            </span>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Active tier: <strong className="text-foreground capitalize">{effectivePerfTier}</strong>
              {perfMode === "auto" ? ` · ~${measuredFps} FPS` : ""}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: "auto", label: "Auto (Smart FPS)" },
              { id: "high", label: "High Quality" },
              { id: "balanced", label: "Balanced" },
              { id: "eco", label: "Eco (Ultra Light)" },
            ] as Array<{ id: PerfMode; label: string }>
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setPerfMode(m.id)}
              className={cn(
                "px-3 py-1.5 rounded-full text-xs font-semibold border transition-all cursor-pointer",
                perfMode === m.id
                  ? "bg-primary text-primary-foreground border-primary shadow-sm"
                  : "bg-muted/40 border-border/70 text-foreground hover:border-primary/40"
              )}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
