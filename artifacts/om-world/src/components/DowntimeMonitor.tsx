import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  ExternalLink,
  Globe,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  WifiOff,
  X,
  XCircle,
} from "lucide-react";

type ServiceState = "checking" | "up" | "slow" | "down" | "offline";

export interface MonitoredService {
  id: string;
  name: string;
  url: string;
  category: string;
  addedAt: string;
  downdetectorSlug?: string;
  keywords?: string[];
}

interface HistoryEntry {
  ts: number;
  time: string;
  state: Exclude<ServiceState, "checking">;
  latencyMs: number | null;
  note?: string;
}

interface ServiceCheckResult {
  state: ServiceState;
  latencyMs: number | null;
  checkedAt: string;
  note?: string;
}

interface DowntimeMonitorProps {
  isOnline: boolean;
  refreshTick?: number;
}

const STORAGE_KEY = "om_world_downtime_services_v1";
const HISTORY_KEY = "om_world_downtime_history_v1";
const POLL_INTERVAL_MS = 30_000;
const SLOW_THRESHOLD_MS = 1200;
const REQUEST_TIMEOUT_MS = 6500;
const MAX_HISTORY_POINTS = 60;

interface CatalogItem {
  name: string;
  url: string;
  category: string;
  downdetectorSlug?: string;
  keywords?: string[];
}

const SERVICE_CATALOG: CatalogItem[] = [
  // India Payments & UPI
  { name: "UPI (NPCI)", url: "https://www.npci.org.in", category: "UPI", downdetectorSlug: "upi", keywords: ["upi", "npci", "bhim", "payment", "india"] },
  { name: "PhonePe", url: "https://www.phonepe.com", category: "UPI", downdetectorSlug: "phonepe", keywords: ["upi", "phonepe", "payment"] },
  { name: "Google Pay", url: "https://pay.google.com", category: "UPI", downdetectorSlug: "google-pay", keywords: ["upi", "gpay", "google pay", "payment"] },
  { name: "Paytm", url: "https://paytm.com", category: "UPI", downdetectorSlug: "paytm", keywords: ["upi", "paytm", "wallet", "payment"] },
  { name: "BHIM UPI", url: "https://www.bhimupi.org.in", category: "UPI", downdetectorSlug: "bhim", keywords: ["upi", "bhim", "npci"] },
  // Indian Banks
  { name: "SBI", url: "https://www.onlinesbi.sbi", category: "Bank", downdetectorSlug: "state-bank-of-india", keywords: ["sbi", "bank", "yono", "upi"] },
  { name: "HDFC Bank", url: "https://www.hdfcbank.com", category: "Bank", downdetectorSlug: "hdfc-bank", keywords: ["hdfc", "bank", "netbanking"] },
  { name: "ICICI Bank", url: "https://www.icicibank.com", category: "Bank", downdetectorSlug: "icici-bank", keywords: ["icici", "bank", "imobile"] },
  { name: "Axis Bank", url: "https://www.axisbank.com", category: "Bank", downdetectorSlug: "axis-bank", keywords: ["axis", "bank"] },
  // Telecom India
  { name: "Jio", url: "https://www.jio.com", category: "Telecom", downdetectorSlug: "jio", keywords: ["jio", "reliance", "sim", "fiber", "5g"] },
  { name: "Airtel", url: "https://www.airtel.in", category: "Telecom", downdetectorSlug: "airtel", keywords: ["airtel", "sim", "xstream", "5g"] },
  { name: "Vi (Vodafone Idea)", url: "https://www.myvi.in", category: "Telecom", downdetectorSlug: "vodafone-idea", keywords: ["vi", "vodafone", "idea", "sim"] },
  { name: "BSNL", url: "https://www.bsnl.co.in", category: "Telecom", downdetectorSlug: "bsnl", keywords: ["bsnl", "broadband", "sim"] },
  // Social & Messaging
  { name: "WhatsApp", url: "https://web.whatsapp.com", category: "Social", downdetectorSlug: "whatsapp", keywords: ["whatsapp", "meta", "chat"] },
  { name: "Instagram", url: "https://www.instagram.com", category: "Social", downdetectorSlug: "instagram", keywords: ["insta", "instagram", "meta"] },
  { name: "YouTube", url: "https://www.youtube.com", category: "Media", downdetectorSlug: "youtube", keywords: ["youtube", "yt", "video", "google"] },
  { name: "X (Twitter)", url: "https://x.com", category: "Social", downdetectorSlug: "twitter", keywords: ["x", "twitter"] },
  { name: "Discord", url: "https://discord.com", category: "Chat", downdetectorSlug: "discord", keywords: ["discord", "chat", "voice"] },
  { name: "Telegram", url: "https://web.telegram.org", category: "Chat", downdetectorSlug: "telegram", keywords: ["telegram", "tg", "chat"] },
  { name: "Reddit", url: "https://www.reddit.com", category: "Social", downdetectorSlug: "reddit", keywords: ["reddit"] },
  // Shopping, Travel & Food India
  { name: "Amazon India", url: "https://www.amazon.in", category: "Shopping", downdetectorSlug: "amazon", keywords: ["amazon", "shopping", "prime"] },
  { name: "Flipkart", url: "https://www.flipkart.com", category: "Shopping", downdetectorSlug: "flipkart", keywords: ["flipkart", "shopping"] },
  { name: "Zomato", url: "https://www.zomato.com", category: "Food", downdetectorSlug: "zomato", keywords: ["zomato", "food", "delivery"] },
  { name: "Swiggy", url: "https://www.swiggy.com", category: "Food", downdetectorSlug: "swiggy", keywords: ["swiggy", "instamart", "food"] },
  { name: "IRCTC", url: "https://www.irctc.co.in", category: "Travel", downdetectorSlug: "irctc", keywords: ["irctc", "train", "railway"] },
  // Dev, Cloud & AI
  { name: "Google", url: "https://www.google.com", category: "Core", downdetectorSlug: "google", keywords: ["google", "search", "gmail"] },
  { name: "GitHub", url: "https://github.com", category: "Dev", downdetectorSlug: "github", keywords: ["github", "git", "code"] },
  { name: "Cloudflare", url: "https://www.cloudflare.com", category: "Network", downdetectorSlug: "cloudflare", keywords: ["cloudflare", "dns", "cdn"] },
  { name: "OpenAI", url: "https://openai.com", category: "AI", downdetectorSlug: "openai", keywords: ["openai", "chatgpt", "ai"] },
  { name: "Vercel", url: "https://vercel.com", category: "Cloud", downdetectorSlug: "vercel", keywords: ["vercel", "deploy", "hosting"] },
  { name: "AWS", url: "https://aws.amazon.com", category: "Cloud", downdetectorSlug: "aws-amazon-web-services", keywords: ["aws", "amazon", "cloud"] },
  { name: "NPM", url: "https://www.npmjs.com", category: "Dev", downdetectorSlug: "npm", keywords: ["npm", "node", "packages"] },
  { name: "Hugging Face", url: "https://huggingface.co", category: "AI", keywords: ["hf", "huggingface", "models", "ai"] },
  { name: "jsDelivr CDN", url: "https://cdn.jsdelivr.net", category: "CDN", keywords: ["jsdelivr", "cdn"] },
  // Gaming & Streaming
  { name: "Netflix", url: "https://www.netflix.com", category: "Media", downdetectorSlug: "netflix", keywords: ["netflix", "ott", "stream"] },
  { name: "Spotify", url: "https://open.spotify.com", category: "Media", downdetectorSlug: "spotify", keywords: ["spotify", "music"] },
  { name: "Steam", url: "https://store.steampowered.com", category: "Gaming", downdetectorSlug: "steam", keywords: ["steam", "games"] },
  { name: "OM World Local", url: "http://127.0.0.1:4000", category: "Local", keywords: ["local", "om world", "localhost"] },
];

const DEFAULT_SERVICES: MonitoredService[] = [
  { id: "svc-google", name: "Google", url: "https://www.google.com", category: "Core", addedAt: "Default", downdetectorSlug: "google" },
  { id: "svc-github", name: "GitHub", url: "https://github.com", category: "Dev", addedAt: "Default", downdetectorSlug: "github" },
  { id: "svc-cloudflare", name: "Cloudflare", url: "https://www.cloudflare.com", category: "Network", addedAt: "Default", downdetectorSlug: "cloudflare" },
  { id: "svc-youtube", name: "YouTube", url: "https://www.youtube.com", category: "Media", addedAt: "Default", downdetectorSlug: "youtube" },
];

function getDownDetectorUrl(svc: Pick<MonitoredService, "downdetectorSlug" | "name">): string {
  if (svc.downdetectorSlug) {
    return `https://downdetector.in/status/${svc.downdetectorSlug}/`;
  }
  return `https://downdetector.in/en/search/?q=${encodeURIComponent(svc.name)}`;
}

function normalizeUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      return new URL(trimmed).toString().replace(/\/$/, "");
    } catch {
      return null;
    }
  }
  if (trimmed.includes(".") || trimmed.startsWith("localhost") || /^\d+\.\d+\.\d+\.\d+/.test(trimmed)) {
    const scheme = trimmed.startsWith("localhost") || trimmed.startsWith("127.") ? "http://" : "https://";
    try {
      return new URL(scheme + trimmed).toString().replace(/\/$/, "");
    } catch {
      return null;
    }
  }
  return null;
}

function loadServices(): MonitoredService[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SERVICES;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch {
    // ignore storage errors
  }
  return DEFAULT_SERVICES;
}

function saveServices(list: MonitoredService[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}

function loadHistory(): Record<string, HistoryEntry[]> {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") return parsed;
  } catch {
    // ignore storage errors
  }
  return {};
}

function saveHistory(data: Record<string, HistoryEntry[]>) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(data));
  } catch {
    // ignore storage errors
  }
}

async function pingService(url: string, isOnline: boolean): Promise<HistoryEntry> {
  const ts = Date.now();
  const time = new Date(ts).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  if (!isOnline && !url.includes("127.0.0.1") && !url.includes("localhost")) {
    return { ts, time, state: "offline", latencyMs: null, note: "No internet" };
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const start = performance.now();

  try {
    const cacheBust = `${url}${url.includes("?") ? "&" : "?"}_ping=${ts}`;
    await fetch(cacheBust, {
      method: "GET",
      mode: "no-cors",
      cache: "no-store",
      signal: controller.signal,
    });
    const latencyMs = Math.max(1, Math.round(performance.now() - start));
    window.clearTimeout(timeout);
    if (latencyMs >= SLOW_THRESHOLD_MS) {
      return { ts, time, state: "slow", latencyMs, note: "High latency" };
    }
    return { ts, time, state: "up", latencyMs, note: "Reachable" };
  } catch (err: any) {
    window.clearTimeout(timeout);
    const timedOut = err?.name === "AbortError";
    return {
      ts,
      time,
      state: "down",
      latencyMs: null,
      note: timedOut ? "Timed out" : "Unreachable",
    };
  }
}

function LatencyAreaChart({ entries }: { entries: HistoryEntry[] }) {
  const valid = entries.map((e, i) => ({ ...e, i })).filter((e) => e.latencyMs !== null);
  const w = 600;
  const h = 180;
  const padX = 36;
  const padY = 20;
  const innerW = w - padX * 2;
  const innerH = h - padY * 2;

  if (valid.length < 2) {
    return (
      <div className="h-[180px] rounded-2xl bg-[#F3F5F2] border border-black/[0.04] flex items-center justify-center text-[12px] text-[#7D8480]">
        Collecting real latency points… ({entries.length} check{entries.length === 1 ? "" : "s"} recorded so far)
      </div>
    );
  }

  const maxLat = Math.max(100, ...valid.map((v) => v.latencyMs!));
  const minLat = Math.min(...valid.map((v) => v.latencyMs!));
  const range = Math.max(50, maxLat - Math.min(0, minLat));
  const denomX = Math.max(1, entries.length - 1);

  const pts = valid.map((v) => ({
    x: padX + (v.i / denomX) * innerW,
    y: padY + innerH - (v.latencyMs! / range) * innerH,
    entry: v,
  }));

  const lineD = pts.map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const areaD = `${lineD} L${pts[pts.length - 1].x.toFixed(1)},${(padY + innerH).toFixed(1)} L${pts[0].x.toFixed(1)},${(padY + innerH).toFixed(1)} Z`;

  return (
    <div className="rounded-2xl bg-[#F7F9F7] border border-black/[0.05] p-3">
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-[180px] overflow-visible">
        <defs>
          <linearGradient id="dmLatGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#16A34A" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#16A34A" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {/* Horizontal grid lines */}
        {[0, 0.5, 1].map((t) => {
          const y = padY + innerH * (1 - t);
          const val = Math.round(range * t);
          return (
            <g key={t}>
              <line x1={padX} x2={w - padX} y1={y} y2={y} stroke="rgba(17,19,21,0.08)" strokeDasharray="3 4" />
              <text x={padX - 6} y={y + 3} textAnchor="end" fontSize="10" fill="#7D8480">
                {val}
              </text>
            </g>
          );
        })}
        {/* Area & Line */}
        <path d={areaD} fill="url(#dmLatGrad)" />
        <path d={lineD} fill="none" stroke="#15803D" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        {/* Data points */}
        {pts.map((p, idx) => (
          <circle
            key={idx}
            cx={p.x}
            cy={p.y}
            r="3.2"
            fill={p.entry.state === "slow" ? "#F08519" : "#15803D"}
            stroke="#fff"
            strokeWidth="1.5"
          >
            <title>{`${p.entry.time}: ${p.entry.latencyMs} ms (${p.entry.state.toUpperCase()})`}</title>
          </circle>
        ))}
        {/* X-axis start/end labels */}
        <text x={padX} y={h - 2} fontSize="10" fill="#9CA39F">
          {entries[0]?.time}
        </text>
        <text x={w - padX} y={h - 2} textAnchor="end" fontSize="10" fill="#9CA39F">
          {entries[entries.length - 1]?.time}
        </text>
      </svg>
    </div>
  );
}

export default function DowntimeMonitor({ isOnline, refreshTick = 0 }: DowntimeMonitorProps) {
  const [services, setServices] = useState<MonitoredService[]>(() => loadServices());
  const [results, setResults] = useState<Record<string, ServiceCheckResult>>({});
  const [history, setHistory] = useState<Record<string, HistoryEntry[]>>(() => loadHistory());
  const [query, setQuery] = useState("");
  const [newName, setNewName] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const [newCategory, setNewCategory] = useState("Web");
  const [showAddForm, setShowAddForm] = useState(false);
  const [autoPoll, setAutoPoll] = useState(true);
  const [isCheckingAll, setIsCheckingAll] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [lastSweep, setLastSweep] = useState<string>("—");
  const [selectedServiceId, setSelectedServiceId] = useState<string | null>(null);

  const servicesRef = useRef(services);
  servicesRef.current = services;

  const selectedService = useMemo(
    () => services.find((s) => s.id === selectedServiceId) ?? null,
    [services, selectedServiceId]
  );

  const checkOne = useCallback(
    async (svc: MonitoredService) => {
      setResults((prev) => ({
        ...prev,
        [svc.id]: {
          state: "checking",
          latencyMs: prev[svc.id]?.latencyMs ?? null,
          checkedAt: prev[svc.id]?.checkedAt ?? "—",
        },
      }));
      const entry = await pingService(svc.url, isOnline);
      setResults((prev) => ({
        ...prev,
        [svc.id]: {
          state: entry.state,
          latencyMs: entry.latencyMs,
          checkedAt: entry.time,
          note: entry.note,
        },
      }));
      setHistory((prev) => {
        const nextArr = [...(prev[svc.id] ?? []), entry].slice(-MAX_HISTORY_POINTS);
        const next = { ...prev, [svc.id]: nextArr };
        saveHistory(next);
        return next;
      });
    },
    [isOnline]
  );

  const checkAll = useCallback(async () => {
    const list = servicesRef.current;
    if (!list.length) return;
    setIsCheckingAll(true);
    await Promise.all(list.map((svc) => checkOne(svc)));
    setLastSweep(
      new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    );
    setIsCheckingAll(false);
  }, [checkOne]);

  useEffect(() => {
    void checkAll();
  }, [checkAll, refreshTick, isOnline]);

  useEffect(() => {
    if (!autoPoll) return;
    const id = window.setInterval(() => {
      void checkAll();
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [autoPoll, checkAll]);

  const addService = (
    nameRaw: string,
    urlRaw: string,
    categoryRaw = "Web",
    downdetectorSlug?: string
  ) => {
    const normalized = normalizeUrl(urlRaw);
    if (!normalized) {
      setFormError("Enter a valid domain or URL (e.g. discord.com or https://api.example.com)");
      return false;
    }
    const duplicate = services.some((s) => s.url.toLowerCase() === normalized.toLowerCase());
    if (duplicate) {
      setFormError("This service is already in your monitor list.");
      return false;
    }

    let derivedName = nameRaw.trim();
    if (!derivedName) {
      try {
        derivedName = new URL(normalized).hostname.replace(/^www\./, "");
      } catch {
        derivedName = normalized;
      }
    }

    const svc: MonitoredService = {
      id: `svc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: derivedName,
      url: normalized,
      category: categoryRaw || "Web",
      addedAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      downdetectorSlug,
    };

    const next = [svc, ...services];
    setServices(next);
    saveServices(next);
    setFormError(null);
    setNewName("");
    setNewUrl("");
    setShowAddForm(false);
    void checkOne(svc);
    return true;
  };

  const removeService = (id: string) => {
    const next = services.filter((s) => s.id !== id);
    setServices(next);
    saveServices(next);
    if (selectedServiceId === id) setSelectedServiceId(null);
  };

  const filteredServices = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return services;
    return services.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.url.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        (s.downdetectorSlug ?? "").toLowerCase().includes(q)
    );
  }, [services, query]);

  const matchingCatalog = useMemo(() => {
    const existingUrls = new Set(services.map((s) => s.url.toLowerCase()));
    const q = query.trim().toLowerCase();
    return SERVICE_CATALOG.filter((p) => {
      if (existingUrls.has(p.url.toLowerCase())) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.url.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        (p.downdetectorSlug ?? "").toLowerCase().includes(q) ||
        (p.keywords ?? []).some((k) => k.toLowerCase().includes(q))
      );
    }).slice(0, q ? 8 : 6);
  }, [services, query]);

  const counts = useMemo(() => {
    let up = 0;
    let slow = 0;
    let down = 0;
    for (const s of services) {
      const st = results[s.id]?.state;
      if (st === "up") up++;
      else if (st === "slow") slow++;
      else if (st === "down" || st === "offline") down++;
    }
    return { up, slow, down };
  }, [services, results]);

  const renderBadge = (state: ServiceState) => {
    switch (state) {
      case "up":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D] text-[10px] font-semibold">
            <span className="h-1.5 w-1.5 rounded-full bg-[#16A34A]" />
            UP
          </span>
        );
      case "slow":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#FEF3C7] text-[#B45309] text-[10px] font-semibold">
            <AlertTriangle className="h-3 w-3" />
            SLOW
          </span>
        );
      case "down":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#FEE2E2] text-[#DC2626] text-[10px] font-semibold">
            <XCircle className="h-3 w-3" />
            DOWN
          </span>
        );
      case "offline":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#F1F3F2] text-[#5C6360] text-[10px] font-semibold">
            <WifiOff className="h-3 w-3" />
            OFFLINE
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#ECF0EC] text-[#5C6360] text-[10px] font-semibold">
            <RefreshCw className="h-2.5 w-2.5 animate-spin" />
            CHECK
          </span>
        );
    }
  };

  const barColor = (st: ServiceState) => {
    if (st === "up") return "bg-[#16A34A]";
    if (st === "slow") return "bg-[#F08519]";
    if (st === "down") return "bg-[#EF4444]";
    if (st === "offline") return "bg-[#9CA39F]";
    return "bg-[#D5DCD8]";
  };

  const selectedStats = useMemo(() => {
    if (!selectedService) return null;
    const entries = history[selectedService.id] ?? [];
    const total = entries.length;
    const upCount = entries.filter((e) => e.state === "up" || e.state === "slow").length;
    const downCount = entries.filter((e) => e.state === "down").length;
    const lats = entries.map((e) => e.latencyMs).filter((x): x is number => x !== null);
    const avg = lats.length ? Math.round(lats.reduce((a, b) => a + b, 0) / lats.length) : null;
    const min = lats.length ? Math.min(...lats) : null;
    const max = lats.length ? Math.max(...lats) : null;
    const uptimePct = total ? Math.round((upCount / total) * 100) : null;
    return { entries, total, upCount, downCount, avg, min, max, uptimePct };
  }, [selectedService, history]);

  return (
    <section className="bx-panel p-5 space-y-4 bx-enter" style={{ animationDelay: "160ms" }}>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-2xl bg-[#222426] text-white flex items-center justify-center shrink-0">
            <Activity className="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 className="text-[16px] font-semibold tracking-tight text-[#111315] leading-snug">
              Realtime Downtime Status
            </h2>
            <p className="text-[11px] text-[#7D8480]">
              Live browser checks + history • Double-click any card for graph • Auto-refresh {autoPoll ? "30s" : "paused"} • Sweep: {lastSweep}
            </p>
          </div>
        </div>

        {/* Summary pills + Controls */}
        <div className="flex items-center gap-2 flex-wrap">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#DCFCE7] text-[#15803D] text-[11px] font-semibold tabular">
            <CheckCircle2 className="h-3 w-3" /> {counts.up} Up
          </span>
          {counts.slow > 0 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#FEF3C7] text-[#B45309] text-[11px] font-semibold tabular">
              {counts.slow} Slow
            </span>
          )}
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#FEE2E2] text-[#DC2626] text-[11px] font-semibold tabular">
            {counts.down} Down
          </span>

          <button
            type="button"
            onClick={() => setAutoPoll((v) => !v)}
            title={autoPoll ? "Pause auto-check" : "Resume auto-check"}
            className="bx-btn-light rounded-xl px-2.5 py-1.5 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
          >
            {autoPoll ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            {autoPoll ? "Live" : "Paused"}
          </button>

          <button
            type="button"
            onClick={() => void checkAll()}
            disabled={isCheckingAll}
            className="bx-btn-light rounded-xl px-2.5 py-1.5 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`h-3 w-3 ${isCheckingAll ? "animate-spin" : ""}`} />
            Check All
          </button>

          <button
            type="button"
            onClick={() => {
              setShowAddForm((v) => !v);
              setFormError(null);
            }}
            className="bx-btn-dark rounded-xl px-3 py-1.5 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Service
          </button>
        </div>
      </div>

      {/* Search + Quick Add Bar */}
      <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
        <div className="relative flex-1">
          <Search className="h-3.5 w-3.5 text-[#7D8480] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && query.trim()) {
                if (normalizeUrl(query)) {
                  if (addService("", query)) setQuery("");
                } else if (matchingCatalog.length > 0) {
                  const top = matchingCatalog[0];
                  addService(top.name, top.url, top.category, top.downdetectorSlug);
                  setQuery("");
                }
              }
            }}
            placeholder="Search UPI, PhonePe, Jio, SBI, WhatsApp, Discord — or paste any URL…"
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-white/85 border border-black/[0.06] text-[12px] text-[#111315] placeholder:text-[#9CA39F] focus:outline-none focus:ring-2 focus:ring-[#222426]/15"
          />
        </div>
        {query.trim() && normalizeUrl(query) && (
          <button
            type="button"
            onClick={() => {
              if (addService("", query)) setQuery("");
            }}
            className="bx-btn-dark rounded-xl px-3.5 py-2 text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" /> Monitor “{query.trim()}”
          </button>
        )}
      </div>

      {/* Honest Data Source Note */}
      <div className="flex items-center justify-between gap-2 flex-wrap px-3 py-2 rounded-xl bg-[#F3F5F2] border border-black/[0.04] text-[11px] text-[#5C6360]">
        <span>
          <strong className="text-[#111315]">Data source:</strong> Live UP/DOWN &amp; latency graphs are measured directly from your browser. DownDetector.in blocks direct browser fetching (<code className="text-[10px]">403</code>), so each service links straight to its official DownDetector India page for crowdsourced reports.
        </span>
        <a
          href="https://downdetector.in/en/"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 font-semibold text-[#111315] hover:underline shrink-0"
        >
          Open downdetector.in <ExternalLink className="h-3 w-3" />
        </a>
      </div>

      {/* Collapsible Custom Service Form */}
      {showAddForm && (
        <div className="bx-subcard p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Service name (e.g. My API)"
              className="sm:col-span-4 px-3 py-2 rounded-xl bg-[#F3F5F2] border border-black/[0.06] text-[12px] text-[#111315] placeholder:text-[#9CA39F] focus:outline-none"
            />
            <input
              type="text"
              value={newUrl}
              onChange={(e) => {
                setNewUrl(e.target.value);
                setFormError(null);
              }}
              placeholder="URL or domain (e.g. https://example.com)"
              className="sm:col-span-5 px-3 py-2 rounded-xl bg-[#F3F5F2] border border-black/[0.06] text-[12px] text-[#111315] placeholder:text-[#9CA39F] focus:outline-none"
            />
            <select
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              className="sm:col-span-2 px-3 py-2 rounded-xl bg-[#F3F5F2] border border-black/[0.06] text-[12px] text-[#111315] focus:outline-none"
            >
              <option value="UPI">UPI</option>
              <option value="Bank">Bank</option>
              <option value="Telecom">Telecom</option>
              <option value="Web">Web</option>
              <option value="API">API</option>
              <option value="Cloud">Cloud</option>
              <option value="Dev">Dev</option>
              <option value="AI">AI</option>
              <option value="Media">Media</option>
              <option value="Local">Local</option>
            </select>
            <button
              type="button"
              onClick={() => addService(newName, newUrl, newCategory)}
              className="sm:col-span-1 bx-btn-dark rounded-xl px-3 py-2 text-[12px] font-semibold cursor-pointer"
            >
              Add
            </button>
          </div>
          {formError && <p className="text-[11px] text-[#DC2626] font-medium">{formError}</p>}
        </div>
      )}

      {/* Searchable Catalog Quick-Add Results */}
      {matchingCatalog.length > 0 && (
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-[#9CA39F] mr-1">
            {query.trim() ? "Add match:" : "Quick add:"}
          </span>
          {matchingCatalog.map((item) => (
            <button
              key={item.url}
              type="button"
              onClick={() => addService(item.name, item.url, item.category, item.downdetectorSlug)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/85 hover:bg-white border border-black/[0.06] text-[11px] font-medium text-[#111315] transition cursor-pointer"
            >
              <Plus className="h-2.5 w-2.5" />
              <span>{item.name}</span>
              <span className="text-[9px] text-[#9CA39F]">({item.category})</span>
            </button>
          ))}
        </div>
      )}

      {/* Monitored Services Grid */}
      {filteredServices.length === 0 ? (
        <div className="bx-subcard p-6 text-center text-[12px] text-[#7D8480]">
          No monitored services match “{query}”. Click an <strong>Add match</strong> pill above or paste a URL to start tracking.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          {filteredServices.map((svc) => {
            const res = results[svc.id] ?? {
              state: "checking" as ServiceState,
              latencyMs: null,
              checkedAt: "—",
            };
            const ticks = history[svc.id] ?? [];
            return (
              <div
                key={svc.id}
                onDoubleClick={() => setSelectedServiceId(svc.id)}
                title="Double-click to view full history & latency graph"
                className="bx-subcard p-3.5 flex flex-col gap-2.5 cursor-pointer select-none"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="h-8 w-8 rounded-full bg-[#ECF0EC] flex items-center justify-center shrink-0">
                      <Globe className="h-3.5 w-3.5 text-[#111315]" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold text-[#111315] truncate">
                        {svc.name}
                      </div>
                      <div className="text-[10px] text-[#7D8480] truncate">{svc.url}</div>
                    </div>
                  </div>
                  {renderBadge(res.state)}
                </div>

                {/* Mini 12-tick uptime strip */}
                <div className="flex items-center gap-1 h-4">
                  {Array.from({ length: 12 }).map((_, idx) => {
                    const offset = 12 - ticks.length;
                    const entry = idx >= offset ? ticks[idx - offset] : null;
                    return (
                      <div
                        key={idx}
                        className={`flex-1 h-full rounded-[3px] transition-colors ${
                          entry ? barColor(entry.state) : "bg-[#E9EDE9]"
                        }`}
                        title={
                          entry
                            ? `${entry.time} • ${entry.state.toUpperCase()}${entry.latencyMs !== null ? ` (${entry.latencyMs} ms)` : ""}`
                            : "No check yet"
                        }
                      />
                    );
                  })}
                </div>

                {/* Footer metrics & actions */}
                <div className="flex items-center justify-between gap-2 pt-0.5 text-[10px] text-[#5C6360]">
                  <div className="flex items-center gap-2 tabular">
                    <span className="font-semibold text-[#111315]">
                      {res.latencyMs !== null ? `${res.latencyMs} ms` : res.note ?? "—"}
                    </span>
                    <span className="text-[#9CA39F]">{res.checkedAt}</span>
                  </div>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedServiceId(svc.id);
                      }}
                      title={`View ${svc.name} history graph`}
                      className="p-1 rounded-lg hover:bg-[#ECF0EC] text-[#5C6360] hover:text-[#111315] cursor-pointer"
                    >
                      <BarChart3 className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void checkOne(svc);
                      }}
                      title={`Re-check ${svc.name}`}
                      className="p-1 rounded-lg hover:bg-[#ECF0EC] text-[#5C6360] hover:text-[#111315] cursor-pointer"
                    >
                      <RefreshCw className="h-3 w-3" />
                    </button>
                    <a
                      href={getDownDetectorUrl(svc)}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      title={`Open ${svc.name} on DownDetector.in`}
                      className="p-1 rounded-lg hover:bg-[#ECF0EC] text-[#5C6360] hover:text-[#111315]"
                    >
                      <ExternalLink className="h-3 w-3" />
                    </a>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeService(svc.id);
                      }}
                      title={`Remove ${svc.name}`}
                      className="p-1 rounded-lg hover:bg-[#FEE2E2] text-[#7D8480] hover:text-[#DC2626] cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Double-Click History Graph Modal */}
      {selectedService && selectedStats && (
        <div
          onClick={() => setSelectedServiceId(null)}
          className="fixed inset-0 z-50 bg-black/30 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bx-shell rounded-[24px] w-full max-w-2xl p-5 sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            {/* Modal header */}
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-[19px] font-semibold tracking-tight text-[#111315]">
                    {selectedService.name}
                  </h3>
                  {renderBadge(results[selectedService.id]?.state ?? "checking")}
                  <span className="px-2 py-0.5 rounded-full bg-[#ECF0EC] text-[10px] font-semibold text-[#5C6360]">
                    {selectedService.category}
                  </span>
                </div>
                <p className="text-[11px] text-[#7D8480] mt-0.5">{selectedService.url}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedServiceId(null)}
                className="h-8 w-8 rounded-full bx-btn-light flex items-center justify-center cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* KPI row */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {[
                { label: "Uptime", value: selectedStats.uptimePct !== null ? `${selectedStats.uptimePct}%` : "—" },
                { label: "Avg Latency", value: selectedStats.avg !== null ? `${selectedStats.avg} ms` : "—" },
                { label: "Min / Max", value: selectedStats.min !== null ? `${selectedStats.min}/${selectedStats.max} ms` : "—" },
                { label: "Checks / Down", value: `${selectedStats.total} / ${selectedStats.downCount}` },
              ].map((s) => (
                <div key={s.label} className="bx-subcard p-3">
                  <div className="text-[10px] text-[#7D8480] font-medium">{s.label}</div>
                  <div className="text-[16px] font-semibold text-[#111315] tabular mt-0.5">
                    {s.value}
                  </div>
                </div>
              ))}
            </div>

            {/* Latency Area Graph */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-[#5C6360]">
                <span className="font-semibold text-[#111315] inline-flex items-center gap-1.5">
                  <BarChart3 className="h-3.5 w-3.5" /> Past Latency &amp; Status Graph (last {selectedStats.entries.length} checks)
                </span>
                <span>ms</span>
              </div>
              <LatencyAreaChart entries={selectedStats.entries} />
            </div>

            {/* Actions */}
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => void checkOne(selectedService)}
                className="bx-btn-dark rounded-xl px-3.5 py-2 text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="h-3 w-3" /> Check Now
              </button>
              <a
                href={getDownDetectorUrl(selectedService)}
                target="_blank"
                rel="noreferrer"
                className="bx-btn-light rounded-xl px-3.5 py-2 text-[11px] font-semibold inline-flex items-center gap-1.5"
              >
                <ExternalLink className="h-3 w-3" /> View on DownDetector.in
              </a>
              <button
                type="button"
                onClick={() => {
                  setHistory((prev) => {
                    const next = { ...prev, [selectedService.id]: [] };
                    saveHistory(next);
                    return next;
                  });
                }}
                className="bx-btn-light rounded-xl px-3 py-2 text-[11px] font-medium text-[#7D8480] hover:text-[#DC2626] cursor-pointer"
              >
                Clear History
              </button>
            </div>

            {/* Recent Check Log */}
            <div className="bx-subcard p-3 space-y-2">
              <div className="text-[11px] font-semibold text-[#111315] inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-[#5C6360]" /> Recent Check Log
              </div>
              <div className="max-h-48 overflow-y-auto divide-y divide-black/[0.04]">
                {[...selectedStats.entries].reverse().map((entry) => (
                  <div key={entry.ts} className="py-1.5 flex items-center justify-between text-[11px] tabular">
                    <div className="flex items-center gap-2">
                      {renderBadge(entry.state)}
                      <span className="text-[#5C6360]">{entry.time}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[#111315]">
                        {entry.latencyMs !== null ? `${entry.latencyMs} ms` : "—"}
                      </span>
                      <span className="text-[#9CA39F] text-[10px]">{entry.note ?? ""}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
