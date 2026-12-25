import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  Bell,
  BookOpen,
  Calculator,
  CheckCircle2,
  CheckSquare,
  ChevronUp,
  Cloud,
  CloudSun,
  Code2,
  Download,
  Eraser,
  FileText,
  Filter,
  Fingerprint,
  FolderOpen,
  Image as ImageIcon,
  KeyRound,
  LayoutGrid,
  LogOut,
  Mic,
  Palette,
  Play,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  ScanFace,
  Server,
  Settings,
  Share2,
  ShieldCheck,
  Smartphone,
  Terminal,
  Timer,
  Trash2,
  Video,
  X,
} from "lucide-react";
import {
  loadBiometricPrefs,
  saveBiometricPrefs,
  type AuthSession,
  type BiometricMethod,
  type BiometricPrefs,
} from "@/lib/auth";
import {
  INITIAL_MODULES,
  loadHiddenModules,
  saveHiddenModules,
  type ToolCategory,
  type ToolModule,
} from "@/lib/modules";
import {
  BotrixActivityChart,
  BotrixArcGauge,
  BotrixSparkline,
  BotrixToggle,
} from "@/components/BotrixWidgets";
import QuickToolModal from "@/components/QuickToolModal";
import BgRemoverStudio from "@/components/BgRemoverStudio";

interface DashboardPageProps {
  session: AuthSession;
  onLogout: () => void;
  isOnline: boolean;
}

type NavTab = "dashboard" | "tools" | "apps" | "notes" | "activity" | "settings" | "bg-remover";
type FeedFilter = "All" | "Success" | "Failed" | "Paused";

const ICON_MAP: Record<ToolModule["icon"], typeof Cloud> = {
  eraser: Eraser,
  image: ImageIcon,
  video: Video,
  folder: FolderOpen,
  cloud: Cloud,
  book: BookOpen,
  weather: CloudSun,
  notes: FileText,
  todo: CheckSquare,
  key: KeyRound,
  palette: Palette,
  calculator: Calculator,
  timer: Timer,
  pdf: FileText,
  mic: Mic,
  qr: QrCode,
};

interface WeatherMini {
  temp: number;
  label: string;
  location: string;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const NOTES_KEY = "om_world_quick_notes";
const SERVICES_KEY = "om_world_service_toggles";

const FEED_ITEMS: Array<{
  id: string;
  title: string;
  subtitle: string;
  time: string;
  status: Exclude<FeedFilter, "All">;
}> = [
  {
    id: "1",
    title: "StudE Study Hub Sync",
    subtitle: "Offline cache verified • React PWA",
    time: "08:42 PM",
    status: "Success",
  },
  {
    id: "2",
    title: "CloudUpload Drive Bridge",
    subtitle: "LocalSend v2 ready • PHP Cloud",
    time: "08:30 PM",
    status: "Success",
  },
  {
    id: "3",
    title: "Biometric Face ID Check",
    subtitle: "Paused for laptop camera session",
    time: "08:15 PM",
    status: "Paused",
  },
  {
    id: "4",
    title: "Background Remover AI",
    subtitle: "Queued for next build phase",
    time: "07:50 PM",
    status: "Paused",
  },
];

export default function DashboardPage({ session, onLogout, isOnline }: DashboardPageProps) {
  const [tab, setTab] = useState<NavTab>("dashboard");
  const [feedFilter, setFeedFilter] = useState<FeedFilter>("All");
  const [category, setCategory] = useState<ToolCategory>("all");
  const [activeTool, setActiveTool] = useState<ToolModule | null>(null);
  const [hiddenIds, setHiddenIds] = useState<string[]>(() => loadHiddenModules());
  const [biometricPrefs, setBiometricPrefs] = useState<BiometricPrefs>(() => loadBiometricPrefs());
  const [quickNotes, setQuickNotes] = useState(() => localStorage.getItem(NOTES_KEY) || "");
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [weather, setWeather] = useState<WeatherMini>(() => {
    try {
      const raw = localStorage.getItem("om_world_weather_cache");
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          temp: parsed.temperature ?? 24,
          label: "Local Weather",
          location: parsed.locationLabel || "Cached",
        };
      }
    } catch {
      // Ignore
    }
    return { temp: 24, label: "Local Weather", location: "Offline" };
  });
  const [serviceToggles, setServiceToggles] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(SERVICES_KEY);
      if (raw) return JSON.parse(raw);
    } catch {
      // Ignore
    }
    return { stude: true, cloudupload: true, weather: true, offline: true };
  });
  const [deviceCaps, setDeviceCaps] = useState({ mic: false, camera: false, webauthn: false });

  useEffect(() => {
    try {
      localStorage.setItem(SERVICES_KEY, JSON.stringify(serviceToggles));
    } catch {
      // Ignore
    }
  }, [serviceToggles]);

  useEffect(() => {
    try {
      localStorage.setItem(NOTES_KEY, quickNotes);
    } catch {
      // Ignore
    }
  }, [quickNotes]);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  useEffect(() => {
    setDeviceCaps({
      mic: Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia),
      camera: Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia),
      webauthn: typeof window.PublicKeyCredential !== "undefined",
    });
  }, []);

  // Fetch live weather via Open-Meteo (no API key)
  useEffect(() => {
    if (!navigator.onLine) return;
    const fetchW = async () => {
      try {
        const url =
          "https://api.open-meteo.com/v1/forecast?latitude=28.6139&longitude=77.209&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m";
        const res = await fetch(url);
        if (!res.ok) return;
        const json = await res.json();
        const t = Math.round(json?.current?.temperature_2m ?? 24);
        setWeather({ temp: t, label: "New Delhi • Live", location: "New Delhi" });
        localStorage.setItem(
          "om_world_weather_cache",
          JSON.stringify({
            temperature: t,
            windspeed: Math.round(json?.current?.wind_speed_10m ?? 0),
            humidity: json?.current?.relative_humidity_2m,
            weathercode: json?.current?.weather_code ?? 0,
            locationLabel: "New Delhi, IN",
            updatedAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          })
        );
      } catch {
        // Keep cached weather
      }
    };
    fetchW();
  }, [refreshTick, isOnline]);

  const toggleModuleVisibility = (id: string) => {
    setHiddenIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      saveHiddenModules(next);
      return next;
    });
  };

  const updateBiometric = (patch: Partial<BiometricPrefs>) => {
    setBiometricPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveBiometricPrefs(next);
      return next;
    });
  };

  const toggleMethod = (method: BiometricMethod) => {
    updateBiometric({
      enabledMethods: {
        ...biometricPrefs.enabledMethods,
        [method]: !biometricPrefs.enabledMethods[method],
      },
    });
  };

  const enabledModules = INITIAL_MODULES.filter((m) => !hiddenIds.includes(m.id));
  const liveCount = enabledModules.filter((m) => m.status === "live").length;
  const offlineReadyPct = Math.round(
    (enabledModules.filter((m) => m.offlineReady).length / Math.max(enabledModules.length, 1)) * 100
  );

  const filteredTools = useMemo(() => {
    return INITIAL_MODULES.filter((m) => {
      if (hiddenIds.includes(m.id)) return false;
      if (tab === "apps") return m.category === "connected";
      if (category !== "all" && m.category !== category) return false;
      return true;
    });
  }, [hiddenIds, tab, category]);

  const filteredFeed = FEED_ITEMS.filter((f) => feedFilter === "All" || f.status === feedFilter);

  const navItems: { id: NavTab; label: string; icon: typeof LayoutGrid }[] = [
    { id: "dashboard", label: "DASHBOARD", icon: LayoutGrid },
    { id: "tools", label: "TOOLS", icon: Code2 },
    { id: "apps", label: "APPS", icon: Share2 },
    { id: "notes", label: "NOTES", icon: Server },
    { id: "activity", label: "ACTIVITY", icon: Activity },
  ];

  const categories: { id: ToolCategory; label: string }[] = [
    { id: "all", label: "All" },
    { id: "media", label: "Media" },
    { id: "files", label: "Files" },
    { id: "productivity", label: "Productivity" },
    { id: "utilities", label: "Utilities" },
    { id: "connected", label: "Connected" },
  ];

  return (
    <div className="min-h-screen w-full p-2.5 sm:p-5 lg:p-7 flex justify-center">
      <div className="bx-shell rounded-[28px] w-full max-w-[1380px] p-4 sm:p-6 lg:p-7 space-y-6">
        {/* TOP HEADER (Botrix exact structure) */}
        <header className="flex flex-wrap items-center justify-between gap-4">
          {/* Brand */}
          <button
            type="button"
            onClick={() => setTab("dashboard")}
            className="flex items-center gap-3 cursor-pointer shrink-0"
          >
            <div className="h-11 w-11 rounded-full bg-white flex items-center justify-center shadow-sm border border-black/[0.04]">
              <span className="font-display font-extrabold text-[15px] tracking-tight text-[#111315]">
                OM
              </span>
            </div>
            <span className="text-[18px] font-semibold tracking-tight text-[#111315]">
              OM World
            </span>
          </button>

          {/* Center Nav Pill Group */}
          <nav className="bx-nav-pill flex items-center gap-1 overflow-x-auto max-w-full order-3 lg:order-2 w-full lg:w-auto justify-start sm:justify-center">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 rounded-[10px] text-[11px] sm:text-[12px] font-medium tracking-[0.02em] whitespace-nowrap transition cursor-pointer ${
                    active
                      ? "bg-[#222426] text-white shadow-sm"
                      : "text-[#4A504D] hover:text-[#111315] hover:bg-white/60"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Right Controls */}
          <div className="flex items-center gap-2.5 order-2 lg:order-3 shrink-0">
            {installEvent && (
              <button
                type="button"
                onClick={async () => {
                  await installEvent.prompt();
                  setInstallEvent(null);
                }}
                title="Install PWA"
                className="h-10 px-3 rounded-full bx-btn-light text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Install</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setTab("settings")}
              title="Settings & Security"
              className={`h-10 w-10 rounded-full flex items-center justify-center cursor-pointer transition ${
                tab === "settings" ? "bg-[#222426] text-white" : "bx-btn-light text-[#111315]"
              }`}
            >
              <Settings className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setTab("activity")}
              title="Activity"
              className="relative h-10 w-10 rounded-full bx-btn-light flex items-center justify-center cursor-pointer text-[#111315]"
            >
              <Bell className="h-4 w-4" />
              <span className="absolute top-1.5 right-1.5 h-3.5 min-w-[14px] px-0.5 rounded-full bg-[#EF4444] text-white text-[9px] font-bold flex items-center justify-center">
                3
              </span>
            </button>
            <button
              type="button"
              onClick={onLogout}
              title={`Sign out (${session.email})`}
              className="h-10 w-10 rounded-xl bg-[#222426] text-white font-semibold text-[12px] flex items-center justify-center hover:bg-[#32363A] transition cursor-pointer shadow-sm group relative"
            >
              <span className="group-hover:hidden">OM</span>
              <LogOut className="h-4 w-4 hidden group-hover:block" />
            </button>
          </div>
        </header>

        {/* PAGE HEADER ROW */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
          <h1 className="text-[28px] sm:text-[32px] font-medium tracking-tight text-[#111315]">
            {tab === "dashboard" && `Welcome "${session.name}"`}
            {tab === "tools" && "All-in-One Tools"}
            {tab === "apps" && "Connected Apps"}
            {tab === "notes" && "Notes Vault"}
            {tab === "activity" && "System Activity"}
            {tab === "settings" && "Settings & Security"}
            {tab === "bg-remover" && "Background Remover"}
          </h1>

          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={() => setRefreshTick((t) => t + 1)}
              className="bx-btn-light rounded-xl px-4 py-2 text-[12px] font-medium inline-flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5 text-[#4A504D]" />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => setTab(tab === "tools" ? "dashboard" : "tools")}
              className="bx-btn-light rounded-xl px-4 py-2 text-[12px] font-medium inline-flex items-center gap-2 cursor-pointer"
            >
              <Filter className="h-3.5 w-3.5 text-[#4A504D]" />
              Filter
            </button>
            <button
              type="button"
              onClick={() => setTab("bg-remover")}
              className="bx-btn-dark rounded-xl px-4 py-2 text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              BG Remover
            </button>
          </div>
        </div>

        {/* DASHBOARD VIEW (EXACT BOTRIX LAYOUT) */}
        {tab === "dashboard" && (
          <>
            {/* 4-Column KPI Strip with Vertical Hairlines & Barcode Sparklines */}
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-black/[0.06] py-2 bx-enter">
              {[
                {
                  val: String(liveCount).padStart(2, "0"),
                  label: "Tools Ready Offline",
                  icon: Settings,
                  start: 11,
                  end: 21,
                },
                {
                  val: "02",
                  label: "Apps Connected",
                  icon: Share2,
                  start: 10,
                  end: 20,
                },
                {
                  val: `${weather.temp}°C`,
                  label: weather.label,
                  icon: CloudSun,
                  start: 9,
                  end: 20,
                },
                {
                  val: `${offlineReadyPct}%`,
                  label: "PWA Offline Ready",
                  icon: CheckCircle2,
                  start: 11,
                  end: 22,
                },
              ].map((kpi, idx) => {
                const Icon = kpi.icon;
                return (
                  <div
                    key={kpi.label}
                    className={`px-0 sm:px-6 py-4 sm:py-2 ${idx === 0 ? "sm:pl-1" : ""} ${idx === 3 ? "sm:pr-1" : ""}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-[40px] sm:text-[42px] font-medium tabular leading-none tracking-tight text-[#111315]">
                          {kpi.val}
                        </div>
                        <div className="text-[13px] text-[#5C6360] mt-2">{kpi.label}</div>
                      </div>
                      <div className="h-9 w-9 rounded-full bg-white/90 border border-black/[0.05] shadow-xs flex items-center justify-center shrink-0 mt-1">
                        <Icon className="h-4 w-4 text-[#111315]" />
                      </div>
                    </div>
                    <BotrixSparkline activeStart={kpi.start} activeEnd={kpi.end} total={38} />
                  </div>
                );
              })}
            </section>

            {/* Main 12-Col Bento Area */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              {/* LEFT 8 COLUMNS */}
              <div className="lg:col-span-8 flex flex-col gap-5">
                {/* Activity Spline Chart */}
                <div className="bx-enter" style={{ animationDelay: "80ms" }}>
                  <BotrixActivityChart />
                </div>

                {/* Bottom Split: Live Activity Feed + Connected tools and services */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {/* Live Activity Feed */}
                  <div className="bx-panel p-5 bx-enter" style={{ animationDelay: "140ms" }}>
                    <h2 className="text-[16px] font-semibold tracking-tight text-[#111315] mb-3.5">
                      Live Activity Feed
                    </h2>
                    <div className="flex items-center gap-1.5 mb-4 flex-wrap">
                      {(["All", "Success", "Failed", "Paused"] as FeedFilter[]).map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setFeedFilter(f)}
                          className={`px-3.5 py-1 rounded-full text-[11px] font-medium transition cursor-pointer ${
                            feedFilter === f
                              ? "bg-[#222426] text-white"
                              : "bg-white/75 text-[#5C6360] hover:text-[#111315]"
                          }`}
                        >
                          {f}
                        </button>
                      ))}
                    </div>

                    <div className="space-y-2.5">
                      {filteredFeed.slice(0, 2).map((item) => (
                        <div key={item.id} className="bx-subcard p-3.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-3">
                              <div className="h-9 w-9 rounded-full bg-[#222426] text-white flex items-center justify-center shrink-0">
                                <Activity className="h-4 w-4" />
                              </div>
                              <div>
                                <div className="text-[13px] font-semibold text-[#111315] leading-snug">
                                  {item.title}
                                </div>
                                <div className="text-[11px] text-[#5C6360] mt-0.5">
                                  {item.subtitle}
                                </div>
                                <div className="text-[11px] font-medium text-[#111315] tabular mt-1.5">
                                  {item.time}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${
                                  item.status === "Success"
                                    ? "bg-[#DCFCE7] text-[#15803D]"
                                    : item.status === "Failed"
                                    ? "bg-[#FEE2E2] text-[#DC2626]"
                                    : "bg-[#F1F3F2] text-[#5C6360]"
                                }`}
                              >
                                {item.status}
                              </span>
                              <ChevronUp className="h-3.5 w-3.5 text-[#7D8480]" />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Connected tools and services */}
                  <div className="bx-panel p-5 bx-enter" style={{ animationDelay: "180ms" }}>
                    <h2 className="text-[16px] font-semibold tracking-tight text-[#111315] mb-3.5">
                      Connected tools and services
                    </h2>

                    <div className="space-y-3">
                      {[
                        {
                          key: "stude",
                          name: "StudE Prep Hub",
                          desc: "Lectures, AI quizzes & PYQ engine",
                          icon: BookOpen,
                        },
                        {
                          key: "cloudupload",
                          name: "CloudUpload Drive",
                          desc: "Cloud storage, Library & LocalSend",
                          icon: Cloud,
                        },
                        {
                          key: "weather",
                          name: "Weather Station",
                          desc: "Live Open-Meteo offline forecast",
                          icon: CloudSun,
                        },
                      ].map((svc) => {
                        const Icon = svc.icon;
                        const on = Boolean(serviceToggles[svc.key]);
                        return (
                          <div
                            key={svc.key}
                            className="flex items-center justify-between gap-3 py-2 border-b border-black/[0.04] last:border-0"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="h-9 w-9 rounded-full bg-white border border-black/[0.05] flex items-center justify-center shrink-0">
                                <Icon className="h-4 w-4 text-[#111315]" />
                              </div>
                              <div className="min-w-0">
                                <div className="text-[13px] font-semibold text-[#111315] truncate">
                                  {svc.name}
                                </div>
                                <div className="text-[11px] text-[#7D8480] truncate">
                                  {svc.desc}
                                </div>
                              </div>
                            </div>
                            <BotrixToggle
                              checked={on}
                              label={`Toggle ${svc.name}`}
                              onChange={(next) =>
                                setServiceToggles((prev) => ({ ...prev, [svc.key]: next }))
                              }
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {/* RIGHT 4 COLUMNS: Server / App Status Stack */}
              <div className="lg:col-span-4 bx-panel p-5 flex flex-col gap-3.5 bx-enter" style={{ animationDelay: "120ms" }}>
                <h2 className="text-[16px] font-semibold tracking-tight text-[#111315] px-0.5">
                  App &amp; System Status
                </h2>

                {/* Card 1: StudE with 3 Arc Gauges */}
                <div className="bx-subcard p-4 space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[14px] font-semibold text-[#111315]">
                        StudE Prep Hub
                      </div>
                      <div className="text-[11px] text-[#7D8480] mt-0.5">
                        React 19 PWA • JEE Prep Engine
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D] text-[10px] font-semibold">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#16A34A]" />
                      Running
                    </span>
                  </div>

                  {/* 3 Botrix Semi-Circular Arc Gauges */}
                  <div className="flex items-center justify-between gap-1 px-1">
                    <BotrixArcGauge
                      value={42}
                      label="Tools"
                      displayValue="42%"
                      colorFrom="#EF4444"
                      colorTo="#F97316"
                    />
                    <BotrixArcGauge
                      value={68}
                      label="Offline"
                      displayValue="68%"
                      colorFrom="#F59E0B"
                      colorTo="#FACC15"
                    />
                    <BotrixArcGauge
                      value={72}
                      label="Cache"
                      displayValue="124 MB"
                      colorFrom="#4F46E5"
                      colorTo="#8B5CF6"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTool(INITIAL_MODULES[0])}
                      className="bx-btn-light rounded-full py-1.5 text-[11px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" /> Open
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab("notes")}
                      className="bx-btn-light rounded-full py-1.5 text-[11px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Terminal className="h-3 w-3" /> Notes
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab("settings")}
                      className="bx-btn-light rounded-full py-1.5 text-[11px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Settings className="h-3 w-3" /> Manage
                    </button>
                  </div>
                </div>

                {/* Card 2: CloudUpload Drive */}
                <div className="bx-subcard p-4 space-y-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[14px] font-semibold text-[#111315]">
                        CloudUpload Drive
                      </div>
                      <div className="text-[11px] text-[#7D8480] mt-0.5">
                        PHP Drive • LocalSend v2 P2P
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#FEE2E2] text-[#DC2626] text-[10px] font-semibold">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#EF4444]" />
                      Standby
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTool(INITIAL_MODULES[1])}
                      className="bx-btn-light rounded-full py-1.5 text-[11px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Play className="h-3 w-3" /> Start
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab("settings")}
                      className="bx-btn-light rounded-full py-1.5 text-[11px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Settings className="h-3 w-3" /> Config
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTool(INITIAL_MODULES.find((m) => m.id === "file-opener") || INITIAL_MODULES[1])}
                      className="rounded-full py-1.5 text-[11px] font-medium bg-[#F9EBEA] text-[#D14343] hover:brightness-95 transition inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" /> Files
                    </button>
                  </div>
                </div>

                {/* Card 3: Quick Offline Tools */}
                <div className="bx-subcard p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[14px] font-semibold text-[#111315]">
                        Quick Utility Node
                      </div>
                      <div className="text-[11px] text-[#7D8480] mt-0.5">
                        Image Editor • File Opener • Calculator
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D] text-[10px] font-semibold">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#16A34A]" />
                      {isOnline ? "Online" : "Offline"}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {["bg-remover", "image-editor", "file-opener", "password-gen", "timer", "calculator"].map((id) => {
                      const mod = INITIAL_MODULES.find((m) => m.id === id);
                      if (!mod) return null;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() =>
                            id === "bg-remover" ? setTab("bg-remover") : setActiveTool(mod)
                          }
                          className="bx-btn-light rounded-full px-3 py-1 text-[11px] font-medium cursor-pointer"
                        >
                          {mod.name.replace("Quick ", "").replace("Universal ", "")}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </section>
          </>
        )}

        {/* TOOLS / APPS GRID VIEW */}
        {(tab === "tools" || tab === "apps") && (
          <section className="space-y-4 bx-enter">
            {tab === "tools" && (
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategory(cat.id)}
                    className={`px-3.5 py-1.5 rounded-full text-[12px] font-medium whitespace-nowrap cursor-pointer transition ${
                      category === cat.id
                        ? "bg-[#222426] text-white"
                        : "bg-white/75 text-[#5C6360] hover:text-[#111315]"
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {filteredTools.map((mod) => {
                const Icon = ICON_MAP[mod.icon];
                return (
                  <button
                    key={mod.id}
                    type="button"
                    onClick={() =>
                      mod.id === "bg-remover" ? setTab("bg-remover") : setActiveTool(mod)
                    }
                    className="bx-subcard p-5 text-left flex flex-col justify-between gap-4 cursor-pointer"
                  >
                    <div className="flex items-start justify-between w-full">
                      <div className="h-10 w-10 rounded-full bg-[#222426] text-white flex items-center justify-center">
                        <Icon className="h-4 w-4" />
                      </div>
                      <span
                        className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full ${
                          mod.status === "live"
                            ? "bg-[#DCFCE7] text-[#15803D]"
                            : mod.status === "preview"
                            ? "bg-[#EEF2FF] text-[#4F46E5]"
                            : "bg-[#F1F3F2] text-[#5C6360]"
                        }`}
                      >
                        {mod.status === "live" ? "Ready" : mod.status}
                      </span>
                    </div>
                    <div>
                      <div className="text-[14px] font-semibold text-[#111315]">{mod.name}</div>
                      <p className="text-[12px] text-[#5C6360] mt-1 leading-relaxed">
                        {mod.description}
                      </p>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[#7D8480] w-full pt-2.5 border-t border-black/[0.04]">
                      <span className="capitalize">{mod.category}</span>
                      <span>{mod.offlineReady ? "Offline" : "Online"}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* NOTES VIEW */}
        {tab === "notes" && (
          <section className="bx-panel p-6 space-y-4 bx-enter">
            <div className="flex items-center justify-between">
              <p className="text-[12px] text-[#5C6360]">Auto-saved locally in localStorage</p>
              <button
                type="button"
                onClick={() => setQuickNotes("")}
                className="rounded-full px-3.5 py-1 text-[11px] font-semibold bg-[#F9EBEA] text-[#D14343] cursor-pointer"
              >
                Clear All
              </button>
            </div>
            <textarea
              value={quickNotes}
              onChange={(e) => setQuickNotes(e.target.value)}
              placeholder="Write notes, reminders, links, or ideas..."
              className="bx-input w-full min-h-[380px] p-4 text-[14px] leading-relaxed resize-y"
            />
          </section>
        )}

        {/* ACTIVITY VIEW */}
        {tab === "activity" && (
          <section className="bx-panel p-6 space-y-4 bx-enter">
            <div className="flex gap-1.5 flex-wrap">
              {(["All", "Success", "Failed", "Paused"] as FeedFilter[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFeedFilter(f)}
                  className={`px-3.5 py-1 rounded-full text-[12px] font-medium cursor-pointer ${
                    feedFilter === f ? "bg-[#222426] text-white" : "bg-white/75 text-[#5C6360]"
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredFeed.map((item) => (
                <div key={item.id} className="bx-subcard p-4 flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[14px] font-semibold text-[#111315]">{item.title}</div>
                    <div className="text-[12px] text-[#5C6360] mt-0.5">{item.subtitle}</div>
                    <div className="text-[11px] text-[#7D8480] tabular mt-2">{item.time}</div>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${
                      item.status === "Success"
                        ? "bg-[#DCFCE7] text-[#15803D]"
                        : "bg-[#F1F3F2] text-[#5C6360]"
                    }`}
                  >
                    {item.status}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* SETTINGS & SECURITY VIEW */}
        {tab === "settings" && (
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 bx-enter">
            <div className="lg:col-span-6 bx-panel p-6 space-y-4">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="h-5 w-5 text-[#111315]" />
                <div>
                  <h2 className="text-[16px] font-semibold text-[#111315]">
                    Login &amp; Biometric Security
                  </h2>
                  <p className="text-[12px] text-[#5C6360]">
                    Email &amp; password stay mandatory. Manage optional 2FA methods.
                  </p>
                </div>
              </div>

              <div className="bx-subcard p-4 flex items-center justify-between gap-3">
                <div>
                  <div className="text-[13px] font-semibold text-[#111315]">
                    Require 2nd Factor After Password
                  </div>
                  <div className="text-[11px] text-[#7D8480]">
                    Paused for this laptop session (camera quality).
                  </div>
                </div>
                <BotrixToggle
                  checked={biometricPrefs.enforceSecondFactor}
                  label="Require second factor"
                  onChange={(v) => updateBiometric({ enforceSecondFactor: v })}
                />
              </div>

              <div className="space-y-2.5">
                {(
                  [
                    { id: "voice" as BiometricMethod, label: "Voice Recognition", desc: "Spoken passphrase", icon: Mic, supported: deviceCaps.mic },
                    { id: "face" as BiometricMethod, label: "Face ID", desc: "Camera verification", icon: ScanFace, supported: deviceCaps.camera },
                    { id: "fingerprint" as BiometricMethod, label: "Fingerprint / Passkey", desc: "WebAuthn sensor", icon: Fingerprint, supported: deviceCaps.webauthn },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.id} className="bx-subcard p-3.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="h-9 w-9 rounded-full bg-[#F3F5F2] flex items-center justify-center">
                          <Icon className="h-4 w-4 text-[#111315]" />
                        </div>
                        <div>
                          <div className="text-[13px] font-semibold text-[#111315]">{item.label}</div>
                          <div className="text-[11px] text-[#7D8480]">
                            {item.desc} • {item.supported ? "API available" : "Not detected"}
                          </div>
                        </div>
                      </div>
                      <BotrixToggle
                        checked={biometricPrefs.enabledMethods[item.id]}
                        label={`Toggle ${item.label}`}
                        onChange={() => toggleMethod(item.id)}
                      />
                    </div>
                  );
                })}
              </div>

              <div className="bx-subcard p-4 text-[12px] flex items-start gap-3">
                <Smartphone className="h-4 w-4 text-[#111315] mt-0.5 shrink-0" />
                <p className="text-[#5C6360] leading-relaxed">
                  Already PWA-ready for offline install. Ready to wrap into{" "}
                  <strong className="text-[#111315]">Tauri / Electron</strong> (Windows) and{" "}
                  <strong className="text-[#111315]">Capacitor</strong> (Mobile).
                </p>
              </div>
            </div>

            <div className="lg:col-span-6 bx-panel p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-[16px] font-semibold text-[#111315]">
                    Customize Modules
                  </h2>
                  <p className="text-[12px] text-[#5C6360]">
                    Toggle tools on/off to keep only what you use.
                  </p>
                </div>
                {hiddenIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setHiddenIds([]);
                      saveHiddenModules([]);
                    }}
                    className="text-[12px] font-semibold text-[#111315] underline cursor-pointer"
                  >
                    Show all
                  </button>
                )}
              </div>

              <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                {INITIAL_MODULES.map((m) => {
                  const enabled = !hiddenIds.includes(m.id);
                  return (
                    <div key={m.id} className="bx-subcard px-3.5 py-2.5 flex items-center justify-between gap-3">
                      <div>
                        <div className="text-[13px] font-semibold text-[#111315]">{m.name}</div>
                        <div className="text-[10px] text-[#7D8480] capitalize">
                          {m.category} • {m.status}
                        </div>
                      </div>
                      <BotrixToggle
                        checked={enabled}
                        label={`Toggle ${m.name}`}
                        onChange={() => toggleModuleVisibility(m.id)}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        )}
        {tab === "bg-remover" && <BgRemoverStudio onBack={() => setTab("dashboard")} />}
      </div>

      <QuickToolModal tool={activeTool} onClose={() => setActiveTool(null)} />
    </div>
  );
}
