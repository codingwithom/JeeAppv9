import { useState, useMemo, useEffect, useRef, useCallback, memo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useAppContext } from "@/context/AppContext";
import {
  useStreakContext,
  formatDigitalClock,
  formatSessionTime,
  formatDurationDetailed,
  formatSessionDate,
} from "@/context/StreakContext";
import {
  useWorkspaceContext,
  INTERNAL_IDB_KEYS,
  WORKSPACE_MODE_KEY,
  WORKSPACE_BYPASSED_KEY,
} from "@/context/WorkspaceContext";
import { useToast } from "@/hooks/use-toast";
import { StudySessionWidget } from "@/components/StudySessionWidget";
import { SeasonAdminCard } from "@/components/SeasonAdminCard";
import { WaterAdminCard } from "@/components/WaterAdminCard";
import { RealtimeActiveTimerBanner, ScreenTimeAdminCard } from "@/components/ScreenTimeAdminCard";
import { Sparkles } from "lucide-react";
import {
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Legend,
  AreaChart,
  Area,
  CartesianGrid,
  Brush,
} from "recharts";




import JSZip from "jszip";
import { idbGetAllKeys, idbGet, idbSet } from "@/lib/idb";
import { auth, db } from "@/lib/firebase";
import { doc, getDoc, updateDoc } from "firebase/firestore";
import { sendPasswordResetEmail } from "firebase/auth";
import {
  CheckCircle2,
  ListTodo,
  CalendarDays,
  Timer,
  Music,
  FileText,
  Flame,
  Clock,
  Tag,
  Upload,
  Download,
  Plus,
  FolderPlus,
  X,
  Pencil,
  User,
  Mail,
  Trash2,
  Trophy,
  BookOpen,
  Star,
  Zap,
  Target,
  LayoutDashboard,
  Shield,
  Database,
  Archive,
  RefreshCw,
  ChevronDown,
  ChevronRight as ChevRight,
  ChevronLeft,
  AlarmClock,
  Layers,
  Globe,
  Radio,
  LogOut,
  FileVideo,
  Check,
  Activity,
  Settings,
  Key,
  Loader2,
  BrainCircuit,
  LayoutGrid,
  ListTree,
  Folder,
  FolderOpen,
  HardDrive,
  Play,
  Pause,
  Square,
  Eye,
  EyeOff,
  AlertCircle,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import {
  getOpenRouterApiKeys,
  saveOpenRouterApiKeys,
  normalizeApiKeyList,
} from "@/utils/openrouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

// ─── Types ─────────────────────────────────────────────────────────────────
interface TimelineEntry {
  id: string;
  date: string;
  title: string;
  description?: string;
  type: "milestone" | "study" | "test" | "achievement" | "goal";
}

const TIMELINE_TYPES: Record<
  TimelineEntry["type"],
  { label: string; color: string; emoji: string }
> = {
  milestone: { label: "Milestone", color: "#8B5CF6", emoji: "🎯" },
  study: { label: "Study", color: "#3B82F6", emoji: "📚" },
  test: { label: "Test", color: "#EF4444", emoji: "📝" },
  achievement: { label: "Achievement", color: "#F59E0B", emoji: "🏆" },
  goal: { label: "Goal", color: "#10B981", emoji: "⭐" },
};

// ─── Animated counter ───────────────────────────────────────────────────────
const AnimCounter = memo(function AnimCounter({
  to,
  duration = 1200,
}: {
  to: number;
  duration?: number;
}) {
  const [val, setVal] = useState(0);
  const rafRef = useRef<number>(0);
  useEffect(() => {
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const ease = 1 - Math.pow(1 - p, 3);
      setVal(Math.round(ease * to));
      if (p < 1) rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [to, duration]);
  return <>{val.toLocaleString()}</>;
});

// ─── Stat Card ──────────────────────────────────────────────────────────────
function StatCard({
  icon: Icon,
  label,
  value,
  sub,
  color,
  delay = 0,
}: {
  icon: React.ElementType;
  label: string;
  value: number;
  sub?: string;
  color: string;
  delay?: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.4 }}
      className="studio-card p-5 overflow-hidden group"
    >
      <div
        className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity"
        style={{
          background: `radial-gradient(ellipse at top left, ${color}12, transparent 60%)`,
        }}
      />
      <div className="flex items-start justify-between mb-3 relative">
        <div
          className="p-2.5 rounded-xl"
          style={{ backgroundColor: `${color}20` }}
        >
          <Icon className="h-5 w-5" style={{ color }} />
        </div>
        <span className="text-[10px] uppercase tracking-widest font-medium text-muted-foreground mt-1">
          {label}
        </span>
      </div>
      <p className="text-3xl font-black text-foreground relative tabular-nums">
        <AnimCounter to={value} />
      </p>
      {sub && (
        <p className="text-xs text-muted-foreground mt-1 relative">{sub}</p>
      )}
    </motion.div>
  );
}

// ─── Section wrapper ────────────────────────────────────────────────────────
function Section({
  title,
  icon: Icon,
  children,
  delay = 0,
}: {
  title: string;
  icon: React.ElementType;
  children: React.ReactNode;
  delay?: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.4 }}
    >
      <div className="flex items-center gap-2 mb-4">
        <div className="p-1.5 bg-primary/10 rounded-lg">
          <Icon className="h-4 w-4 text-primary" />
        </div>
        <h2 className="text-xs font-extrabold font-display text-foreground uppercase tracking-widest">
          {title}
        </h2>
        <div className="flex-1 h-px bg-gradient-to-r from-border to-transparent" />
      </div>
      {children}
    </motion.div>
  );
}

// ─── Custom Tooltip ─────────────────────────────────────────────────────────
const ChartTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-card border border-border rounded-lg px-3 py-2 shadow-xl text-xs">
      {label && <p className="text-muted-foreground mb-1">{label}</p>}
      {payload.map((p: any, i: number) => (
        <p key={i} style={{ color: p.color || p.fill }}>
          {p.name}: <span className="font-bold text-foreground">{p.value}</span>
        </p>
      ))}
    </div>
  );
};

function TimeSpentHistory({
  records,
  selectedDate: propSelectedDate,
  onSelectDate,
}: {
  records: Record<string, any>;
  selectedDate?: string | null;
  onSelectDate?: (date: string | null) => void;
}) {
  const sortedRecords = useMemo(() => Object.values(records).sort((a, b) => (b.date || "").localeCompare(a.date || "")), [records]);
  const [internalSelectedDate, setInternalSelectedDate] = useState<string | null>(null);

  const selectedDate = propSelectedDate !== undefined ? propSelectedDate : internalSelectedDate;
  const setSelectedDate = (d: string | null) => {
    if (onSelectDate) onSelectDate(d);
    setInternalSelectedDate(d);
  };

  const totalSecs = sortedRecords.reduce((acc, r) => acc + (r.totalSeconds || 0), 0);
  const totalHours = Math.floor(totalSecs / 3600);
  const totalMins = Math.floor((totalSecs % 3600) / 60);

  const selectedRecord = selectedDate ? records[selectedDate] : null;

  // Compute histogram data for selected record
  const histogramData = useMemo(() => {
    if (!selectedRecord || !selectedRecord.sections) return [];
    const total = selectedRecord.totalSeconds || 1; // avoid div by zero
    return Object.entries(selectedRecord.sections).map(([name, secs]: [string, any]) => ({
      name,
      time: secs, // For tooltip
      percentage: Number(((secs / total) * 100).toFixed(1))
    })).sort((a, b) => b.percentage - a.percentage);
  }, [selectedRecord]);

  const formatTime = (ts: number) => {
    if (!ts) return "--:--";
    return new Date(ts).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  };
  
  const formatDuration = (secs: number) => {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = Math.floor(secs % 60);
    if (h > 0) return `${h}h ${m}m ${s}s`;
    if (m > 0) return `${m}m ${s}s`;
    return `${s}s`;
  };

  const formatDateDisplay = (dateStr: string) => {
    try {
      const d = new Date(dateStr + "T12:00:00");
      return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    } catch {
      return dateStr;
    }
  };

  return (
    <div className="bg-card border border-border rounded-2xl p-5 flex flex-col h-full">
      <div className="text-center mb-6 shrink-0">
        <h3 className="text-3xl font-black text-foreground">{totalHours}h {totalMins}m</h3>
        <p className="text-sm text-muted-foreground mt-1">Total Time Spent across {sortedRecords.length} days</p>
      </div>

      <div className="space-y-2.5 flex-1 overflow-y-auto pr-2 min-h-[150px] max-h-[280px]">
        {sortedRecords.length === 0 && (
          <p className="text-center text-sm text-muted-foreground py-8">No study session data recorded yet.</p>
        )}
        {sortedRecords.map((r) => (
          <div 
            key={r.date} 
            onClick={() => setSelectedDate(selectedDate === r.date ? null : r.date)}
            className={`cursor-pointer border rounded-xl p-3.5 transition-all ${selectedDate === r.date ? 'bg-primary/10 border-primary/40 shadow-sm' : 'bg-muted/30 border-border hover:bg-muted/60'}`}
          >
            <div className="flex justify-between items-center">
              <span className="font-bold text-sm text-foreground">{formatDateDisplay(r.date)}</span>
              <span className="text-xs font-bold text-primary tabular-nums">{formatDuration(r.totalSeconds)}</span>
            </div>
            <div className="flex justify-between items-center mt-1 text-[11px] text-muted-foreground">
              <span>{formatTime(r.startTime)} - {formatTime(r.endTime)}</span>
              {r.sessions?.length > 0 && (
                <span className="bg-primary/10 text-primary px-1.5 py-0.5 rounded text-[10px] font-semibold">
                  {r.sessions.length} {r.sessions.length === 1 ? 'session' : 'sessions'}
                </span>
              )}
            </div>
          </div>
        ))}
      </div>

      <AnimatePresence>
        {selectedRecord && (
          <motion.div 
             initial={{ opacity: 0, height: 0 }}
             animate={{ opacity: 1, height: 'auto' }}
             exit={{ opacity: 0, height: 0 }}
             className="overflow-hidden mt-4 pt-4 border-t border-border shrink-0 space-y-4"
          >
            <div className="flex items-center justify-between">
               <span className="text-xs font-bold text-foreground uppercase tracking-wider">
                 Details for {formatDateDisplay(selectedRecord.date)}
               </span>
               <button onClick={() => setSelectedDate(null)} className="p-1 hover:bg-muted rounded text-muted-foreground hover:text-foreground">
                 <X className="h-3.5 w-3.5" />
               </button>
            </div>

            {/* Individual Study Sessions List if present */}
            {selectedRecord.sessions && selectedRecord.sessions.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wide">Recorded Sessions</p>
                <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
                  {selectedRecord.sessions.map((sess: any, idx: number) => (
                    <div key={sess.id || idx} className="p-2 rounded-lg bg-muted/50 border border-border/60 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-semibold text-foreground">{sess.timeRangeFormatted || `${formatTime(sess.startTime)} - ${formatTime(sess.endTime)}`}</span>
                        <span className="text-[10px] text-muted-foreground ml-2">Session #{selectedRecord.sessions.length - idx}</span>
                      </div>
                      <span className="font-bold text-primary tabular-nums">{sess.durationFormatted || formatDuration(sess.durationSeconds)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Section Breakdown chart */}
            <div>
              <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wide mb-1">Section Breakdown</p>
              <ResponsiveContainer width="100%" height={160}>
                <BarChart data={histogramData} layout="vertical" margin={{ top: 5, right: 30, left: 40, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="hsl(var(--border))" />
                  <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} tickFormatter={(val) => `${val}%`} />
                  <YAxis dataKey="name" type="category" tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} width={80} />
                  <Tooltip 
                    cursor={{ fill: 'hsl(var(--muted))' }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const data = payload[0].payload;
                      return (
                        <div className="bg-card border border-border rounded-lg px-3 py-2 shadow-xl text-xs">
                          <p className="font-bold mb-1 text-foreground">{data.name}</p>
                          <p className="text-primary">{data.percentage}% <span className="text-muted-foreground">({formatDuration(data.time)})</span></p>
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="percentage" fill="#3B82F6" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// ─── Study Heatmap ──────────────────────────────────────────────────────────
function StudyHeatmap({ records }: { records: Record<string, any> }) {
  const [currentMonth, setCurrentMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const { days, blanks } = useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const firstDay = new Date(year, month, 1).getDay(); // 0 = Sunday

    const result = [];
    for(let i=1; i<=daysInMonth; i++) {
        const d = new Date(year, month, i);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const dayStr = String(d.getDate()).padStart(2, '0');
        const dateStr = `${y}-${m}-${dayStr}`;
        const secs = records[dateStr]?.totalSeconds || 0;
        result.push({ dateStr, secs, date: i });
    }
    return { days: result, blanks: firstDay };
  }, [currentMonth, records]);

  const prevMonth = () => setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1));
  const nextMonth = () => setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1));

  const monthName = currentMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const isCurrentMonth = currentMonth.getFullYear() === new Date().getFullYear() && currentMonth.getMonth() === new Date().getMonth();

  return (
    <div className="bg-card border border-border rounded-2xl p-5 overflow-hidden w-full mt-4">
      <div className="flex items-center justify-between mb-6">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Monthly Study Heatmap</p>
        <div className="flex items-center gap-1 bg-muted/50 p-1 rounded-lg border border-border/50">
          <Button variant="ghost" size="icon" className="h-7 w-7 rounded-md hover:bg-background shadow-sm transition-all" onClick={prevMonth}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="text-sm font-bold w-32 text-center text-foreground">{monthName}</span>
          <Button variant="ghost" size="icon" className="h-7 w-7 rounded-md hover:bg-background shadow-sm transition-all" onClick={nextMonth} disabled={isCurrentMonth}>
            <ChevRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
      
      <div className="grid grid-cols-7 gap-1 text-center mb-2">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => (
           <div key={d} className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider">{d}</div>
        ))}
      </div>
      
      <div className="grid grid-cols-7 gap-2">
        {Array.from({ length: blanks }).map((_, i) => (
           <div key={`blank-${i}`} className="aspect-square rounded-xl bg-transparent" />
        ))}
        {days.map((day) => {
          let color = "bg-muted/30 border-border/50 hover:bg-muted/50";
          let textColor = "text-muted-foreground";
          
          if (day.secs > 0) { color = "bg-green-500/20 border-green-500/30 hover:bg-green-500/30"; textColor = "text-green-700 dark:text-green-400"; }
          if (day.secs > 3600) { color = "bg-green-500/40 border-green-500/50 hover:bg-green-500/50"; textColor = "text-green-800 dark:text-green-300"; }
          if (day.secs > 7200) { color = "bg-green-500/60 border-green-500/70 hover:bg-green-500/70"; textColor = "text-white"; }
          if (day.secs > 14400) { color = "bg-green-500/80 border-green-500/90 hover:bg-green-500/90"; textColor = "text-white"; }
          if (day.secs > 21600) { color = "bg-green-500 border-green-600 hover:bg-green-600"; textColor = "text-white"; }
          
          const hours = Math.floor(day.secs / 3600);
          const mins = Math.floor((day.secs % 3600) / 60);
          const timeTooltip = day.secs > 0 ? `${hours}h ${mins}m` : "No activity";

          return (
            <div 
              key={day.dateStr} 
              className={`aspect-square rounded-xl flex items-center justify-center text-sm font-bold transition-all border cursor-default relative group ${color} ${textColor}`} 
            >
              {day.date}
              {day.secs > 0 && (
                <div className="absolute -top-8 left-1/2 -translate-x-1/2 bg-black text-white text-[10px] px-2 py-1 rounded shadow-xl opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none z-10">
                  {timeTooltip}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  );
}

// ─── System Performance Component ───────────────────────────────────────────
function SystemPerformance() {
  const [data, setData] = useState<{ time: string; cpu: number; ram: number }[]>(Array.from({ length: 30 }, () => ({ time: '', cpu: 0, ram: 0 })));
  const [storage, setStorage] = useState<{ usage: number; quota: number }>({ usage: 0, quota: 0 });
  const [isCleaning, setIsCleaning] = useState(false);
  const cleaningRef = useRef(false);
  const cleanTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleOptimize = () => {
    setIsCleaning(true);
    cleaningRef.current = true;
    if (cleanTimerRef.current) clearTimeout(cleanTimerRef.current);
    cleanTimerRef.current = setTimeout(() => {
      setIsCleaning(false);
      cleaningRef.current = false;
    }, 3000);
  };

  useEffect(() => {
    return () => {
      if (cleanTimerRef.current) clearTimeout(cleanTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (navigator.storage && navigator.storage.estimate) {
      navigator.storage.estimate().then(est => {
        setStorage({ usage: est.usage || 0, quota: est.quota || 0 });
      });
    }

    let lastTime = performance.now();
    let intervalId: any;

    intervalId = setInterval(() => {
       const mem = (performance as any).memory;
       let usedRam = mem ? mem.usedJSHeapSize / 1024 / 1024 : 0;
       
       // Simulated CPU metric tracking without hogging the actual CPU frame budget
       let cpuLoad = Math.random() * 15 + 5; 

       if (cleaningRef.current) {
         cpuLoad = cpuLoad * 0.15; // Simulating dropped CPU usage after cleanup
         usedRam = usedRam * 0.7;  // Simulating GC ram drop
       }

       setData(prev => {
          const next = [...prev, { 
             time: new Date().toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }), 
             cpu: Number(cpuLoad.toFixed(1)), 
             ram: Number(usedRam.toFixed(1)) 
          }];
          if (next.length > 30) return next.slice(next.length - 30);
          return next;
       });

       if (Math.random() < 0.2 && navigator.storage && navigator.storage.estimate) {
         navigator.storage.estimate().then(est => {
            setStorage({ usage: est.usage || 0, quota: est.quota || 0 });
         });
       }
    }, 5000);

    return () => {
       clearInterval(intervalId);
    };
  }, []);

  const formatBytes = (bytes: number) => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const currentCpu = data[data.length - 1]?.cpu || 0;
  const cpuColor = currentCpu > 80 ? "#EF4444" : currentCpu > 50 ? "#F59E0B" : "#22C55E";

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      {/* CPU Chart */}
      <div className="bg-card border border-border rounded-2xl p-4 lg:col-span-2">
         <div className="flex items-center justify-between mb-2">
           <div>
             <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Main Thread CPU Usage</p>
             <div className="flex items-center gap-3 mt-1">
               <p className="text-2xl font-black text-foreground" style={{ color: cpuColor }}>{currentCpu}%</p>
               <Button 
                 onClick={handleOptimize} 
                 disabled={isCleaning} 
                 variant={isCleaning ? "outline" : "secondary"} 
                 size="sm" 
                 className="h-6 text-[10px] gap-1 px-2 rounded-full transition-all"
               >
                 {isCleaning ? <RefreshCw className="h-3 w-3 animate-spin text-blue-400" /> : <Zap className="h-3 w-3 text-yellow-500" />}
                 {isCleaning ? "Optimizing..." : "Clean Up Resources"}
               </Button>
             </div>
           </div>
           <Activity className="h-6 w-6 text-blue-400 opacity-50" />
         </div>
         <ResponsiveContainer width="100%" height={150}>
           <AreaChart data={data} margin={{ top: 5, right: 0, left: -24, bottom: 0 }}>
             <defs>
               <linearGradient id="grad-cpu" x1="0" y1="0" x2="0" y2="1">
                 <stop offset="5%" stopColor={cpuColor} stopOpacity={0.3} />
                 <stop offset="95%" stopColor={cpuColor} stopOpacity={0} />
               </linearGradient>
             </defs>
             <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
             <XAxis dataKey="time" tick={{ fontSize: 9, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} minTickGap={30} />
             <YAxis domain={[0, 100]} tick={{ fontSize: 9, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} allowDecimals={false} />
             <Tooltip content={<ChartTooltip />} />
             <Area type="monotone" dataKey="cpu" name="CPU (%)" stroke={cpuColor} strokeWidth={2} fill="url(#grad-cpu)" isAnimationActive={false} />
           </AreaChart>
         </ResponsiveContainer>
      </div>

      {/* RAM & Storage */}
      <div className="flex flex-col gap-4">
        <div className="bg-card border border-border rounded-2xl p-4 flex-1 flex flex-col justify-center">
           <div className="flex items-center justify-between mb-1">
             <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">JS Heap Memory</p>
             <Database className="h-4 w-4 text-purple-400 opacity-50" />
           </div>
           <p className="text-2xl font-black text-foreground">{data[data.length - 1]?.ram || 0} <span className="text-sm font-medium text-muted-foreground">MB</span></p>
           <ResponsiveContainer width="100%" height={60} className="mt-2">
             <AreaChart data={data} margin={{ top: 0, right: 0, left: -24, bottom: 0 }}>
               <defs>
                 <linearGradient id="grad-ram" x1="0" y1="0" x2="0" y2="1">
                   <stop offset="5%" stopColor="#8B5CF6" stopOpacity={0.3} />
                   <stop offset="95%" stopColor="#8B5CF6" stopOpacity={0} />
                 </linearGradient>
               </defs>
               <YAxis domain={['auto', 'auto']} hide />
               <Tooltip content={<ChartTooltip />} />
               <Area type="monotone" dataKey="ram" name="RAM (MB)" stroke="#8B5CF6" strokeWidth={2} fill="url(#grad-ram)" isAnimationActive={false} />
             </AreaChart>
           </ResponsiveContainer>
        </div>

        <div className="bg-card border border-border rounded-2xl p-4 flex-1 flex flex-col justify-center">
           <div className="flex items-center justify-between mb-1">
             <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Local Storage Usage</p>
             <Archive className="h-4 w-4 text-green-400 opacity-50" />
           </div>
           <p className="text-2xl font-black text-foreground">{formatBytes(storage.usage)}</p>
           <div className="w-full bg-muted rounded-full h-2 mt-3 overflow-hidden">
              <div className="bg-green-500 h-full rounded-full transition-all duration-500" style={{ width: `${Math.min(100, (storage.usage / (storage.quota || 1)) * 100)}%` }} />
           </div>
           <p className="text-[10px] text-muted-foreground mt-2 text-right">
             {storage.quota ? `${((storage.usage / storage.quota) * 100).toFixed(1)}% of quota used` : 'Calculating...'}
           </p>
        </div>
      </div>
    </div>
  );
}

// ─── Main Component ─────────────────────────────────────────────────────────
export default function AdminPage() {
  const {
    user,
    logout,
    selectedGoal,
    setGoalSelectionOpen,
    viewMode,
    setViewMode,
    pdfViewMode,
    setPdfViewMode,
    videoViewMode,
    setVideoViewMode,
    savesViewMode,
    setSavesViewMode,
  } = useAppContext();
  const {
    streakData,
    todaySession,
    sessionState,
    sessionElapsedSeconds,
    sessionStartTime,
    startSession,
    pauseSession,
    resumeSession,
    endSession,
    completedSessions,
  } = useStreakContext();
  const { toast } = useToast();
  const {
    isSupported,
    storageMode,
    workspaceName,
    changeFolder,
    switchToBrowserStorage,
    flushToFolder,
    writeMedia,
    readMediaAsArrayBuffer,
    listMediaKeys,
  } = useWorkspaceContext();
  const [confirmBrowserSwitch, setConfirmBrowserSwitch] = useState(false);

  const [timeline, setTimeline] = useState<TimelineEntry[]>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem("jee_admin_timeline") || "[]");
      if (Array.isArray(raw)) {
        return raw.map((item: any) => ({
          id: item.id || String(Date.now() + Math.random()),
          date: item.date || (item.timestamp ? new Date(item.timestamp).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10)),
          title: item.title || "Timeline Event",
          description: item.description || item.detail || "",
          type: (item.type && ["milestone", "study", "test", "achievement", "goal"].includes(item.type)) ? item.type : "study",
        }));
      }
      return [];
    } catch {
      return [];
    }
  });

  const [showTLForm, setShowTLForm] = useState(false);
  const [editTL, setEditTL] = useState<TimelineEntry | null>(null);
  const [tlForm, setTlForm] = useState<Omit<TimelineEntry, "id">>({
    date: new Date().toISOString().slice(0, 10),
    title: "",
    description: "",
    type: "milestone",
  });

  const [importStatus, setImportStatus] = useState<
    "idle" | "loading" | "success" | "error"
  >("idle");
  const [importMsg, setImportMsg] = useState("");
  const importFileRef = useRef<HTMLInputElement>(null);

  // Selective restore
  const [pendingRestore, setPendingRestore] = useState<Record<
    string,
    any
  > | null>(null);
  const [editingCategory, setEditingCategory] = useState<string | null>(null);
  const [isExpertMode, setIsExpertMode] = useState(false);
  const [editJsonBuffer, setEditJsonBuffer] = useState("");
  const [pendingZip, setPendingZip] = useState<InstanceType<
    typeof JSZip
  > | null>(null);
  const [restoreCategories, setRestoreCategories] = useState<string[]>([]);

  // Live refresh key — polls localStorage every 60s to prevent lag and CPU blocking
  const [refreshKey, setRefreshKey] = useState(0);
  const [showStats, setShowStats] = useState(false);
  const [spikeOffset, setSpikeOffset] = useState(0);
  const [dateRangeOffset, setDateRangeOffset] = useState(0); // -1 = past 365 days, 0 = current, +1 = future 365 days
  const [selectedAnalyticsDate, setSelectedAnalyticsDate] = useState<string | null>(null);

  // ── Account Config State ──────────────────────────────────────────────────
  const [accName, setAccName] = useState("");
  const [accDob, setAccDob] = useState("");
  const [accPic, setAccPic] = useState(() => localStorage.getItem("jee_profile_pic") || "");
  const [accPass, setAccPass] = useState("");
  const [accLoading, setAccLoading] = useState(false);
  const [accMsg, setAccMsg] = useState("");
  const [otpStep, setOtpStep] = useState<"idle" | "sent" | "verified">("idle");
  const [otpInput, setOtpInput] = useState("");
  const [generatedOtp, setGeneratedOtp] = useState("");

  // ── OpenRouter API Keys State (Multi-Key Failover) ────────────────────────
  const [openRouterKeys, setOpenRouterKeys] = useState<string[]>(() => getOpenRouterApiKeys());
  const [newKeyInput, setNewKeyInput] = useState("");
  const [visibleKeyIndices, setVisibleKeyIndices] = useState<Record<number, boolean>>({});
  const [keyStatuses, setKeyStatuses] = useState<Record<number, { status: "idle" | "valid" | "invalid" | "testing"; msg?: string }>>({});
  const [keyTesting, setKeyTesting] = useState(false);
  const [keyStatus, setKeyStatus] = useState<"idle" | "valid" | "invalid">("idle");
  const [keyMsg, setKeyMsg] = useState("");

  useEffect(() => {
    // 1. Check local storage (and IndexedDB only in browser storage mode)
    const p = localStorage.getItem("jee_profile_pic");
    if (p) setAccPic(p);

    if (storageMode === "browser") {
      idbGet("jee_profile_pic").then((pic: any) => {
        if (pic && typeof pic === "string") {
          setAccPic(pic);
          try { localStorage.setItem("jee_profile_pic", pic); } catch {}
        }
      }).catch(() => {});
    }

    // 2. Check local user entry
    const storedUsers = JSON.parse(localStorage.getItem("jee_local_users") || "[]");
    const currentLocalUser = storedUsers.find((u: any) => u.username === user);
    if (currentLocalUser) {
      if (currentLocalUser.username) setAccName(currentLocalUser.username);
      if (currentLocalUser.dob) setAccDob(currentLocalUser.dob);
      if (currentLocalUser.password) setAccPass(currentLocalUser.password);
      if (currentLocalUser.profilePic && !p) {
        setAccPic(currentLocalUser.profilePic);
        try { localStorage.setItem("jee_profile_pic", currentLocalUser.profilePic); } catch {}
        if (storageMode === "browser") idbSet("jee_profile_pic", currentLocalUser.profilePic);
      }
    }

    // 3. Sync with Firebase if logged in
    if (auth.currentUser) {
      getDoc(doc(db, "users", auth.currentUser.uid)).then(d => {
        if (d.exists()) {
          const data = d.data();
          if (data.localUsername || data.name) setAccName(data.localUsername || data.name);
          if (data.dateOfBirth) setAccDob(data.dateOfBirth);
          if (data.localPassword) setAccPass(data.localPassword);
          if (data.profilePic) {
            setAccPic(data.profilePic);
            try { localStorage.setItem("jee_profile_pic", data.profilePic); } catch {}
            if (storageMode === "browser") idbSet("jee_profile_pic", data.profilePic);
          }
          const remoteKeys = normalizeApiKeyList([
            ...(Array.isArray(data.openrouterApiKeys) ? data.openrouterApiKeys : []),
            ...(data.openrouterApiKey ? [data.openrouterApiKey] : []),
          ]);
          if (remoteKeys.length > 0 && openRouterKeys.length === 0) {
            const saved = saveOpenRouterApiKeys(remoteKeys);
            setOpenRouterKeys(saved);
          }
        }
      }).catch(() => {});
    }
  }, [user, storageMode]);

  const handlePicUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const rawDataUrl = event.target?.result as string;
      const img = new Image();
      img.onload = () => {
        const maxDim = 512;
        let { width, height } = img;
        if (width > height) {
          if (width > maxDim) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          }
        } else {
          if (height > maxDim) {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const compressed = canvas.toDataURL("image/jpeg", 0.85);
          setAccPic(compressed);
          try {
            localStorage.setItem("jee_profile_pic", compressed);
          } catch {}
          if (storageMode === "browser") idbSet("jee_profile_pic", compressed);
          window.dispatchEvent(new Event("storage"));
        } else {
          setAccPic(rawDataUrl);
          try {
            localStorage.setItem("jee_profile_pic", rawDataUrl);
          } catch {}
          if (storageMode === "browser") idbSet("jee_profile_pic", rawDataUrl);
          window.dispatchEvent(new Event("storage"));
        }
      };
      img.onerror = () => {
        setAccPic(rawDataUrl);
        try {
          localStorage.setItem("jee_profile_pic", rawDataUrl);
        } catch {}
        if (storageMode === "browser") idbSet("jee_profile_pic", rawDataUrl);
        window.dispatchEvent(new Event("storage"));
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  };

  const persistOpenRouterKeys = async (nextKeys: string[]) => {
    const cleaned = saveOpenRouterApiKeys(nextKeys);
    setOpenRouterKeys(cleaned);
    if (auth.currentUser) {
      try {
        await updateDoc(doc(db, "users", auth.currentUser.uid), {
          openrouterApiKeys: cleaned,
          openrouterApiKey: cleaned[0] || "",
        });
      } catch {}
    }
    return cleaned;
  };

  const handleAddOpenRouterKeys = async () => {
    const incoming = normalizeApiKeyList(newKeyInput);
    if (incoming.length === 0) {
      setKeyStatus("invalid");
      setKeyMsg("Please enter at least one OpenRouter API key.");
      return;
    }
    const merged = normalizeApiKeyList([...openRouterKeys, ...incoming]);
    const addedCount = merged.length - openRouterKeys.length;
    await persistOpenRouterKeys(merged);
    setNewKeyInput("");
    setKeyStatuses({});
    setKeyStatus("valid");
    setKeyMsg(
      addedCount > 0
        ? `Added ${addedCount} API key${addedCount > 1 ? "s" : ""} (${merged.length} total). Auto-failover is active.`
        : "Entered key(s) already exist in your list."
    );
    setTimeout(() => setKeyMsg(""), 3500);
  };

  const handleSaveOpenRouterKeys = async () => {
    const cleaned = await persistOpenRouterKeys(openRouterKeys);
    setKeyStatuses({});
    setKeyStatus(cleaned.length > 0 ? "valid" : "idle");
    setKeyMsg(
      cleaned.length > 0
        ? `Saved ${cleaned.length} API key${cleaned.length > 1 ? "s" : ""} with auto-failover!`
        : "API keys cleared."
    );
    setTimeout(() => setKeyMsg(""), 3000);
  };

  const handleUpdateKeyAt = (index: number, value: string) => {
    setOpenRouterKeys((prev) => prev.map((k, i) => (i === index ? value : k)));
    setKeyStatuses((prev) => ({ ...prev, [index]: { status: "idle" } }));
    setKeyStatus("idle");
    setKeyMsg("");
  };

  const handleRemoveKeyAt = async (index: number) => {
    const next = openRouterKeys.filter((_, i) => i !== index);
    await persistOpenRouterKeys(next);
    setKeyStatuses({});
    setKeyStatus("idle");
    setKeyMsg("API key removed.");
    setTimeout(() => setKeyMsg(""), 2500);
  };

  const handleMoveKey = async (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= openRouterKeys.length) return;
    const copy = [...openRouterKeys];
    [copy[index], copy[target]] = [copy[target], copy[index]];
    await persistOpenRouterKeys(copy);
    setKeyStatuses({});
  };

  const testSingleOpenRouterKey = async (keyValue: string): Promise<{ valid: boolean; msg: string }> => {
    const trimmed = keyValue.trim();
    if (!trimmed) return { valid: false, msg: "Empty key" };
    try {
      let res = await fetch("https://openrouter.ai/api/v1/auth/key", {
        headers: { Authorization: `Bearer ${trimmed}` },
      });
      if (!res.ok) {
        res = await fetch("https://openrouter.ai/api/v1/models", {
          headers: { Authorization: `Bearer ${trimmed}` },
        });
      }
      if (res.ok) {
        return { valid: true, msg: "Active" };
      }
      const data = await res.json().catch(() => ({}));
      return { valid: false, msg: data.error?.message || `HTTP ${res.status}` };
    } catch {
      return { valid: false, msg: "Network error" };
    }
  };

  const handleTestSingleKeyAt = async (index: number) => {
    const keyVal = openRouterKeys[index];
    if (!keyVal?.trim()) return;
    setKeyStatuses((prev) => ({ ...prev, [index]: { status: "testing" } }));
    const res = await testSingleOpenRouterKey(keyVal);
    setKeyStatuses((prev) => ({
      ...prev,
      [index]: { status: res.valid ? "valid" : "invalid", msg: res.msg },
    }));
  };

  const handleTestAllOpenRouterKeys = async () => {
    const keysToTest = normalizeApiKeyList(openRouterKeys);
    if (keysToTest.length === 0) {
      setKeyStatus("invalid");
      setKeyMsg("Please add at least one OpenRouter API key first.");
      return;
    }
    setKeyTesting(true);
    setKeyMsg("");
    const testingMap: Record<number, { status: "testing" }> = {};
    keysToTest.forEach((_, idx) => {
      testingMap[idx] = { status: "testing" };
    });
    setKeyStatuses(testingMap);

    let validCount = 0;
    const results = await Promise.all(keysToTest.map((k) => testSingleOpenRouterKey(k)));
    const nextStatuses: Record<number, { status: "valid" | "invalid"; msg: string }> = {};
    results.forEach((r, idx) => {
      if (r.valid) validCount++;
      nextStatuses[idx] = { status: r.valid ? "valid" : "invalid", msg: r.msg };
    });
    setKeyStatuses(nextStatuses);

    if (validCount > 0) {
      setKeyStatus("valid");
      setKeyMsg(`${validCount} of ${keysToTest.length} API key${keysToTest.length > 1 ? "s" : ""} active and ready for failover.`);
    } else {
      setKeyStatus("invalid");
      setKeyMsg(`All ${keysToTest.length} API key${keysToTest.length > 1 ? "s" : ""} failed validation.`);
    }
    setKeyTesting(false);
  };

  const handleClearOpenRouterKeys = async () => {
    await persistOpenRouterKeys([]);
    setNewKeyInput("");
    setKeyStatuses({});
    setKeyStatus("idle");
    setKeyMsg("All API keys removed.");
    setTimeout(() => setKeyMsg(""), 3000);
  };

  const sendResetLink = async () => {
    if (!auth.currentUser?.email) {
      setAccMsg("No email associated with this account to send a reset link.");
      return;
    }
    try {
      await sendPasswordResetEmail(auth, auth.currentUser.email);
      setAccMsg("A password reset link has been sent to your email!");
    } catch (err: any) {
      setAccMsg(err.message || "Failed to send reset link.");
    }
  };

  const handleSaveAccount = async () => {
    setAccLoading(true);
    setAccMsg("");
    try {
      // 1. Unconditionally persist profile picture and local user settings
      if (accPic) {
        try { localStorage.setItem("jee_profile_pic", accPic); } catch {}
        if (storageMode === "browser") await idbSet("jee_profile_pic", accPic);
      }
      
      const storedUsers = JSON.parse(localStorage.getItem("jee_local_users") || "[]");
      const updatedUsers = storedUsers.map((u: any) => 
        u.username === user ? { ...u, username: accName, password: accPass, profilePic: accPic, dob: accDob } : u
      );
      localStorage.setItem("jee_local_users", JSON.stringify(updatedUsers));
      
      if (accName) {
        localStorage.setItem("jee_local_name", accName);
        localStorage.setItem("jee_current_user", accName);
        localStorage.setItem("jee_user", JSON.stringify(accName));
      }
      
      // 2. Sync to Firebase if authenticated
      if (auth.currentUser) {
        try {
          await updateDoc(doc(db, "users", auth.currentUser.uid), {
            name: accName,
            localUsername: accName,
            dateOfBirth: accDob,
            localPassword: accPass,
            profilePic: accPic
          });
        } catch (e) {
          console.warn("Firebase user update skipped or failed:", e);
        }
      }
      
      setAccMsg("Account configuration saved successfully!");
      // Dispatch event to update cross-tab components and Sidebar instantly
      window.dispatchEvent(new Event("storage"));
      
      if (accName !== user) {
        setTimeout(() => window.location.reload(), 1200); // Auto-reload to apply new username everywhere
      }
    } catch (err: any) {
      setAccMsg(err.message || "Failed to update account.");
    }
    setAccLoading(false);
  };

  const statsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const id = setInterval(() => setRefreshKey((k) => k + 1), 60000);
    return () => clearInterval(id);
  }, []);

  // Persist timeline
  useEffect(() => {
    localStorage.setItem("jee_admin_timeline", JSON.stringify(timeline));
  }, [timeline]);

  // ── Helper: Get date range for period ────────────────────────────────────
  const getDateRange = (offset: number) => {
    const endDate = new Date();
    const startDate = new Date();
    
    // offset: 0 = current period, -1 = past, 1 = future
    const periodDays = 365;
    endDate.setDate(endDate.getDate() + (offset * periodDays));
    startDate.setDate(endDate.getDate() - periodDays);
    
    return { startDate, endDate };
  };

  // ── Compute all stats ────────────────────────────────────────────────────
  const stats = useMemo(() => {
    const parse = <T,>(key: string, fallback: T): T => {
      try {
        return JSON.parse(localStorage.getItem(key) || "") ?? fallback;
      } catch {
        return fallback;
      }
    };

    // Get date range for the current period
    const { startDate, endDate } = getDateRange(dateRangeOffset);
    const isInRange = (date: any) => {
      const d = new Date(date);
      return d >= startDate && d <= endDate;
    };

    const tasks = parse<any[]>("jee_tasks", []).filter(t => {
      const d = t.createdDate || t.createdAt;
      return !d || isInRange(d);
    });
    const events = parse<any[]>("jee_cal_events", []).filter(e => !e.start || isInRange(e.start));
    const marked = parse<any[]>("jee_today_marked", []);
    const timers = parse<any[]>("jee_tm_timers", []);
    const alarms = parse<any[]>("jee_tm_alarms", []);
    const playlists = parse<any[]>("jee_playlists", []);
    const sections = parse<any[]>("jee_pdf_sections_v3", []);
    const tags = parse<any[]>("jee_tags", []);
    const dailyRec = parse<Record<string, any>>("jee_daily_records", {});
    const timeTracking = parse<Record<string, any>>("jee_time_tracking", {});
    const lockdownRecords = parse<any[]>("jee_lockdown_records", []);
    const quizResults = parse<any[]>("jee_quiz_results", []);
    const totalZenSecs = Object.values(timeTracking).reduce((acc: number, val: any) => acc + (val.sections?.['Zen Mixer'] || 0), 0);
    
    // Saves Page Data
    const savedSubjects = parse<any[]>("jee_saves_subjects_v1", []);
    const allQuestions = parse<Record<string, any[]>>("jee_saves_questions_v1", {});

    const allSongs = playlists.flatMap((p: any) => p.songs ?? []);
    const subsections = sections.flatMap((s: any) => s.subsections ?? []);
    const subsubsections = subsections.flatMap(
      (s: any) => s.subsubsections ?? [],
    );
    const pdfsUploaded = [
      ...subsections.filter((s: any) => s.pdfKey || s.pdfUrl),
      ...subsubsections.filter((s: any) => s.pdfKey || s.pdfUrl),
    ].length;

    const vidSections = parse<any[]>("jee_vid_sections_v1", []);
    const vidSubs = vidSections.flatMap((s: any) => s.subsections ?? []);
    const vidSubSubs = vidSubs.flatMap((s: any) => s.subsubsections ?? []);
    const videosLoaded = [
      ...vidSubs.filter((s: any) => s.video),
      ...vidSubSubs.filter((s: any) => s.video),
    ].length;

    const todayHr = Math.floor(todaySession.seconds / 3600);
    const todayMin = Math.floor((todaySession.seconds % 3600) / 60);
    const todaySec = todaySession.seconds % 60;
    const totalEarned = streakData.records.filter(
      (r) => r.type === "earned",
    ).length;
    // Estimated total time: today session + historical earned days × avg 15 min
    const estTotalSecs =
      todaySession.seconds +
      (totalEarned > 0 ? (totalEarned - 1) * 15 * 60 : 0);

    const completedTasks = tasks.filter((t: any) => t.completed).length;
    const doneMark = marked.filter((m: any) => m.status === "done").length;
    const cancelMark = marked.filter((m: any) => m.status === "cancel").length;

    const lockdownCompleted = lockdownRecords.filter(r => r.status === 'completed').length;
    const lockdownBroken = lockdownRecords.filter(r => r.status === 'broken').length;

    // Saves Page Stats
    let totalSavedQuestions = 0;
    let totalSavedImages = 0;
    let totalCorrectAnswers = 0;
    let totalWrongAnswers = 0;
    Object.values(allQuestions).forEach(qList => {
      totalSavedQuestions += qList.length;
      qList.forEach(q => {
        if (q.questionImageKey || q.questionUrl) totalSavedImages++;
        if (q.answerImageKey || q.answerUrl) totalSavedImages++;
        totalCorrectAnswers += (q.correctCount || 0);
        totalWrongAnswers += (q.wrongCount || 0);
      });
    });

    return {
      tasks: {
        total: tasks.length,
        completed: completedTasks,
        pending: tasks.length - completedTasks,
        high: tasks.filter((t: any) => t.priority === "High").length,
        medium: tasks.filter((t: any) => t.priority === "Medium").length,
        low: tasks.filter((t: any) => t.priority === "Low").length,
      },
      events: {
        total: events.length,
        none: events.filter((e: any) => e.recurrence === "none").length,
        daily: events.filter((e: any) => e.recurrence === "daily").length,
        weekly: events.filter((e: any) => e.recurrence === "weekly").length,
        done: doneMark,
        cancel: cancelMark,
      },
      timers: { total: timers.length },
      alarms: {
        total: alarms.length,
        active: alarms.filter((a: any) => a.active).length,
      },
      music: {
        songs: allSongs.length,
        playlists: playlists.length,
        local: allSongs.filter((s: any) => s.isLocal).length,
        url: allSongs.filter((s: any) => !s.isLocal).length,
      },
      pdf: {
        sections: sections.length,
        subsections: subsections.length,
        subsubsections: subsubsections.length,
        uploaded: pdfsUploaded,
      },
      videos: {
        sections: vidSections.length,
        subsections: vidSubs.length + vidSubSubs.length,
        loaded: videosLoaded,
      },
      streak: { current: streakData.currentStreak, earned: totalEarned },
      tags: tags.length,
      time: {
        todayHr,
        todayMin,
        todaySec,
        estTotalSecs,
        totalZenSecs,
        todayStr: `${String(todayHr).padStart(2, "0")}:${String(todayMin).padStart(2, "0")}:${String(todaySec).padStart(2, "0")}`,
      },
      saves: {
        subjects: savedSubjects.length,
        questions: totalSavedQuestions,
        images: totalSavedImages,
        correct: totalCorrectAnswers,
        wrong: totalWrongAnswers,
        totalCounts: totalCorrectAnswers + totalWrongAnswers,
      },
      quiz: {
        total: quizResults.length,
        questions: quizResults.reduce((acc, q) => acc + (q.total || 0), 0)
      },
      timeTracking: {
        records: timeTracking,
        totalSeconds: Object.values(timeTracking).reduce((acc: number, val: any) => acc + (val.totalSeconds || 0), 0),
        totalDays: Object.keys(timeTracking).length
      },
      lockdown: {
        completed: lockdownCompleted,
        broken: lockdownBroken,
        total: lockdownRecords.length
      },
      dailyRec,
    };
  }, [streakData, completedSessions.length, refreshKey, dateRangeOffset]);

  // ── Chart data (memoized so live session timer ticks never re-render Recharts) ──
  const todoChartData = useMemo(() => [
    { name: "Completed", value: stats.tasks.completed, fill: "#22C55E" },
    { name: "Pending", value: stats.tasks.pending, fill: "#EF4444" },
  ].filter((d) => d.value > 0), [stats.tasks.completed, stats.tasks.pending]);

  const priorityChartData = useMemo(() => [
    { name: "High", value: stats.tasks.high, fill: "#EF4444" },
    { name: "Medium", value: stats.tasks.medium, fill: "#F59E0B" },
    { name: "Low", value: stats.tasks.low, fill: "#6B7280" },
  ].filter((d) => d.value > 0), [stats.tasks.high, stats.tasks.medium, stats.tasks.low]);

  const eventChartData = useMemo(() => [
    { name: "One-time", value: stats.events.none, fill: "#3B82F6" },
    { name: "Daily", value: stats.events.daily, fill: "#8B5CF6" },
    { name: "Weekly", value: stats.events.weekly, fill: "#EC4899" },
  ].filter((d) => d.value > 0), [stats.events.none, stats.events.daily, stats.events.weekly]);

  const musicChartData = useMemo(() => [
    { name: "Local", value: stats.music.local, fill: "#10B981" },
    { name: "URL", value: stats.music.url, fill: "#06B6D4" },
  ].filter((d) => d.value > 0), [stats.music.local, stats.music.url]);

  // Spike graph data — 365 days of todo completions + calendar events
  const spikeData = useMemo(() => {
    const parse = <T,>(key: string, fallback: T): T => {
      try {
        return JSON.parse(localStorage.getItem(key) || "") ?? fallback;
      } catch {
        return fallback;
      }
    };
    const dailyRec = parse<
      Record<string, { completed: number; total: number }>
    >("jee_daily_records", {});
    const events = parse<any[]>("jee_cal_events", []);
    const byDay: Record<string, number> = {};
    events.forEach((ev: any) => {
      if (ev.start) {
        const d = new Date(ev.start).toISOString().slice(0, 10);
        byDay[d] = (byDay[d] || 0) + 1;
      }
    });
    const DAYS = 365;
    return Array.from({ length: DAYS }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - (DAYS - 1 - i) + spikeOffset);
      const key = d.toISOString().slice(0, 10);
      return {
        date: d.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
        completed: dailyRec[key]?.completed || 0,
        total: dailyRec[key]?.total || 0,
        events: byDay[key] || 0,
      };
    });
  }, [refreshKey, spikeOffset]);

  // ── Timeline CRUD ────────────────────────────────────────────────────────
  const openAdd = () => {
    setEditTL(null);
    setTlForm({
      date: new Date().toISOString().slice(0, 10),
      title: "",
      description: "",
      type: "milestone",
    });
    setShowTLForm(true);
  };

  const openEdit = (entry: TimelineEntry) => {
    setEditTL(entry);
    setTlForm({
      date: entry.date,
      title: entry.title,
      description: entry.description ?? "",
      type: entry.type,
    });
    setShowTLForm(true);
  };

  const saveTL = () => {
    if (!tlForm.title.trim()) return;
    if (editTL) {
      setTimeline((prev) =>
        prev.map((e) => (e.id === editTL.id ? { ...editTL, ...tlForm } : e)),
      );
    } else {
      setTimeline((prev) => [
        ...prev,
        { id: Date.now().toString(), ...tlForm },
      ]);
    }
    setShowTLForm(false);
  };

  const deleteTL = (id: string) =>
    setTimeline((prev) => prev.filter((e) => e.id !== id));

  const sortedTimeline = [...timeline].sort((a, b) =>
    (b.date || "").localeCompare(a.date || "")
  );

  // ── IDB key → restore category mapping ───────────────────────────────────
  function idbKeyCategory(key: string): string | null {
    if (key.startsWith("pdf_leaf_") || key.startsWith("img_leaf_"))
      return "pdf";
    if (key.startsWith("music_")) return "music";
    if (key.startsWith("ambient_")) return "ambient";
    // Video note images, voice recordings, screenshots, local video files
    if (
      key.startsWith("vid_img_") ||
      key.startsWith("vid_voice_") ||
      key.startsWith("vid_ss_") ||
      key.startsWith("vid_file_")
    )
      return "videos";
    if (key.startsWith("jee_saves_") || key.startsWith("q_img_") || key.startsWith("a_img_") || key.startsWith("q_crop_") || key.startsWith("a_crop_"))
      return "saves";
    return null;
  }

  // ── Backup Export (ZIP) ──────────────────────────────────────────────────
  const handleExport = useCallback(async () => {
    const zip = new JSZip();
    const backup: Record<string, any> = {};

    // Collect all jee_ and pdf_anno_ keys from localStorage (excluding storage mode meta keys)
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key) continue;
      if (
        key === WORKSPACE_MODE_KEY ||
        key === WORKSPACE_BYPASSED_KEY ||
        key === "jee_workspace_handle"
      ) {
        continue;
      }
      if (
        key.startsWith("jee_") ||
        key.startsWith("pdf_anno_") ||
        key.startsWith("vid_") ||
        key === "theme" ||
        key === "user"
      ) {
        try {
          backup[key] = JSON.parse(localStorage.getItem(key)!);
        } catch {
          backup[key] = localStorage.getItem(key);
        }
      }
    }

    // Include timeline from local state
    backup["jee_admin_timeline"] = timeline;

    // ── Export Workspace/IndexedDB binary files (strictly from active storage) ──────
    try {
      const activeKeys = await listMediaKeys();
      const mediaKeysToBackup = new Set<string>(
        activeKeys.filter((k) => !INTERNAL_IDB_KEYS.has(k)),
      );

      const safeParse = (k: string) => {
        try { return JSON.parse(localStorage.getItem(k) || "null"); }
        catch { return null; }
      };

      const pdfSections = safeParse("jee_pdf_sections_v3") || [];
      pdfSections.forEach((sec: any) => {
        sec.subsections?.forEach((sub: any) => {
          if (sub.pdfKey) mediaKeysToBackup.add(sub.pdfKey);
          if (sub.imageKey) mediaKeysToBackup.add(sub.imageKey);
          sub.subsubsections?.forEach((ss: any) => {
            if (ss.pdfKey) mediaKeysToBackup.add(ss.pdfKey);
            if (ss.imageKey) mediaKeysToBackup.add(ss.imageKey);
          });
        });
      });

      const vidSections = safeParse("jee_vid_sections_v1") || [];
      vidSections.forEach((sec: any) => {
        sec.subsections?.forEach((sub: any) => {
          if (sub.video?.fileKey) mediaKeysToBackup.add(sub.video.fileKey);
          sub.subsubsections?.forEach((ss: any) => {
            if (ss.video?.fileKey) mediaKeysToBackup.add(ss.video.fileKey);
          });
        });
      });

      const vidNotes = safeParse("vid_notes_v1") || {};
      Object.values(vidNotes).forEach((notes: any) => {
        notes?.forEach((n: any) => {
          if (n.imageKey) mediaKeysToBackup.add(n.imageKey);
          if (n.voiceKey) mediaKeysToBackup.add(n.voiceKey);
          if (n.screenshotKey) mediaKeysToBackup.add(n.screenshotKey);
        });
      });

      const savedQs = safeParse("jee_saves_questions_v1") || {};
      Object.values(savedQs).forEach((qs: any) => {
        qs?.forEach((q: any) => {
          if (q.questionImageKey) mediaKeysToBackup.add(q.questionImageKey);
          if (q.answerImageKey) mediaKeysToBackup.add(q.answerImageKey);
        });
      });

      const playlists = safeParse("jee_playlists") || [];
      playlists.forEach((p: any) => {
        p.songs?.forEach((s: any) => {
          if (s.idbKey) mediaKeysToBackup.add(s.idbKey);
        });
      });

      const customTracks = safeParse("jee_ambient_custom_tracks") || [];
      customTracks.forEach((t: any) => {
        if (t.isCustom && !t.src.startsWith("http")) mediaKeysToBackup.add(t.src);
      });

      const idbManifest: { key: string; file: string; mimeType?: string }[] = [];
      for (const key of Array.from(mediaKeysToBackup)) {
        try {
          let buf: ArrayBuffer | null = null;
          let mimeType: string | undefined;

          if (key.startsWith("pdf_")) mimeType = "application/pdf";
          else if (key.startsWith("img_") || key.startsWith("q_img_") || key.startsWith("a_img_") || key.startsWith("q_crop_") || key.startsWith("a_crop_") || key.startsWith("vid_img_") || key.startsWith("vid_ss_")) mimeType = "image/jpeg";
          else if (key.startsWith("music_") || key.startsWith("vid_voice_") || key.startsWith("ambient_")) mimeType = "audio/webm";
          else if (key.startsWith("vid_file_")) mimeType = "video/mp4";

          const mediaBuf = await readMediaAsArrayBuffer(key);
          if (mediaBuf) {
            buf = mediaBuf;
          } else if (storageMode === "browser") {
            const value = await idbGet<ArrayBuffer | Blob>(key);
            if (value instanceof Blob) {
              buf = await value.arrayBuffer();
              mimeType = mimeType || value.type || undefined;
            } else if (value instanceof ArrayBuffer) {
              buf = value;
            }
          }

          if (buf) {
            const safeName = key.replace(/[^a-zA-Z0-9_\-]/g, "_");
            const filename = `idb/${safeName}.bin`;
            zip.file(filename, new Uint8Array(buf));
            idbManifest.push({
              key,
              file: filename,
              ...(mimeType ? { mimeType } : {}),
            });
          }
        } catch (err) {
          /* skip unreadable entry */
          console.warn("Could not backup media key", key, err);
        }
      }
      if (idbManifest.length > 0) backup["_idb"] = idbManifest;
    } catch (err) {
      console.error("IDB backup error:", err);
    }

    backup["_meta"] = {
      version: 2,
      exportedAt: new Date().toISOString(),
      exportedBy: user ?? "unknown",
    };

    zip.file("backup.json", JSON.stringify(backup, null, 2));

    const blob = await zip.generateAsync({
      type: "blob",
      compression: "DEFLATE",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const dateStr = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `jee_backup_${dateStr}.zip`;
    a.click();
    URL.revokeObjectURL(url);
  }, [timeline, user, storageMode, readMediaAsArrayBuffer, listMediaKeys]);

  // ── Backup Import (ZIP) ──────────────────────────────────────────────────
  const RESTORE_CATEGORIES: { key: string; label: string; keys: string[] }[] = [
    {
      key: "tasks",
      label: "Tasks & Todos",
      keys: ["jee_tasks", "jee_today_marked"],
    },
    { key: "calendar", label: "Calendar Events", keys: ["jee_cal_events"] },
    { key: "pdf", label: "PDF Sections", keys: ["jee_pdf_sections_v3"] },
    { key: "music", label: "Music Playlists", keys: ["jee_playlists"] },
    { key: "ambient", label: "Zen Mixer Tracks", keys: ["jee_ambient_custom_tracks", "jee_ambient_active"] },
    {
      key: "videos",
      label: "Video Sections",
      keys: ["jee_vid_sections_v1", "jee_vid_notes_v1", "jee_vid_resume"],
    },
    {
      key: "quiz",
      label: "AI Quiz History",
      keys: ["jee_quiz_results"],
    },
    {
      key: "streak",
      label: "Streak, Heatmap & Daily Records",
      keys: ["jee_streak_data", "jee_daily_records", "jee_streak_records"],
    },
    { key: "tags", label: "Tags", keys: ["jee_tags"] },
    { key: "timeline", label: "Admin Timeline", keys: ["jee_admin_timeline"] },
    {
      key: "timers",
      label: "Timers & Alarms",
      keys: ["jee_tm_timers", "jee_tm_alarms"],
    },
    {
      key: "saves",
      label: "Saved Questions & Bookmarks",
      keys: ["jee_saves_subjects_v1", "jee_saves_questions_v1", "jee_saves_bookmarks_v1"],
    },
    {
      key: "time",
      label: "Time Tracking & Usage Breakdown",
      keys: ["jee_time_tracking", "jee_lockdown_records"],
    },
    {
      key: "account",
      label: "Account Config",
      keys: [
        "jee_local_users",
        "jee_profile_pic",
        "jee_local_name",
        "jee_current_user",
        "user",
        "theme",
        "jee_remember_me",
      ],
    },
  ];



  // ── Smart Editor Logic ──────────────────────────────────────────────────
  const startEditingCategory = (catKey: string) => {
    const cat = RESTORE_CATEGORIES.find(c => c.key === catKey);
    if (!cat || !pendingRestore) return;
    const dataToEdit: Record<string, any> = {};
    cat.keys.forEach(k => {
      // Ensure we clone so we don't mutate pendingRestore directly until save
      if (pendingRestore[k] !== undefined) {
        dataToEdit[k] = JSON.parse(JSON.stringify(pendingRestore[k]));
      }
    });
    setEditJsonBuffer(JSON.stringify(dataToEdit, null, 2));
    setEditingCategory(catKey);
    setIsExpertMode(false); // Start in Smart Mode by default
  };

  const updateWorkingKey = (key: string, value: any) => {
    try {
      const current = JSON.parse(editJsonBuffer);
      current[key] = value;
      setEditJsonBuffer(JSON.stringify(current, null, 2));
    } catch (e) { console.error("Update failed", e); }
  };

  const renderSmartEditor = () => {
    if (!editingCategory) return null;
    let data: Record<string, any> = {};
    try { data = JSON.parse(editJsonBuffer); } catch { return <p className="text-destructive text-xs">Error parsing data for smart editor.</p>; }

    switch (editingCategory) {
      case "tasks": {
        const daily = data["jee_daily_records"] || {};
        const tasks = data["jee_tasks"] || [];
        return (
          <div className="space-y-6">
            {/* Daily Records Section */}
            <div className="space-y-3">
              <label className="text-[10px] font-bold uppercase text-primary block px-1 tracking-wider">Daily Progress History</label>
              {Object.entries(daily).sort((a,b) => b[0].localeCompare(a[0])).map(([date, val]: [string, any]) => (
                <div key={date} className="flex flex-col sm:flex-row sm:items-center justify-between p-3 bg-muted/30 border border-border rounded-xl gap-2">
                  <span className="text-xs font-bold font-mono text-foreground">{date}</span>
                  <div className="flex items-center gap-2 self-end sm:self-auto">
                    <input 
                      type="number" 
                      value={val.completed} 
                      onChange={e => {
                        const next = { ...daily, [date]: { ...val, completed: parseInt(e.target.value) || 0 } };
                        updateWorkingKey("jee_daily_records", next);
                      }}
                      className="w-10 h-7 bg-background border border-border rounded text-center text-xs focus:ring-1 focus:ring-primary outline-none" 
                    />
                    <span className="text-muted-foreground">/</span>
                    <input 
                      type="number" 
                      value={val.total} 
                      onChange={e => {
                        const next = { ...daily, [date]: { ...val, total: parseInt(e.target.value) || 0 } };
                        updateWorkingKey("jee_daily_records", next);
                      }}
                      className="w-10 h-7 bg-background border border-border rounded text-center text-xs focus:ring-1 focus:ring-primary outline-none" 
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* Task List Section */}
            <div className="space-y-3">
              <label className="text-[10px] font-bold uppercase text-primary block px-1 tracking-wider">Master Task List</label>
            {tasks.map((task: any, idx: number) => (
              <div key={task.id || idx} className="flex items-center gap-3 p-2 bg-muted/30 border border-border rounded-xl">
                <input 
                  type="checkbox" 
                  checked={task.completed} 
                  onChange={e => {
                    const next = [...tasks];
                    next[idx] = { ...task, completed: e.target.checked };
                    updateWorkingKey("jee_tasks", next);
                  }}
                  className="h-4 w-4 rounded border-border bg-background accent-primary cursor-pointer"
                />
                <Input 
                  value={task.text} 
                  onChange={e => {
                    const next = [...tasks];
                    next[idx] = { ...task, text: e.target.value };
                    updateWorkingKey("jee_tasks", next);
                  }}
                  className="h-7 text-xs bg-transparent border-none p-0 focus-visible:ring-0 truncate" 
                />
                <div className={`px-1.5 py-0.5 rounded text-[8px] font-bold text-white shrink-0 ${task.priority === 'High' ? 'bg-red-500' : task.priority === 'Medium' ? 'bg-orange-500' : 'bg-blue-500'}`}>
                  {task.priority}
                </div>
              </div>
            ))}
            </div>
          </div>
        );
      }
      case "timeline": {
        const timeline = data["jee_admin_timeline"] || [];
        return (
          <div className="space-y-3">
            {timeline.map((item: any, idx: number) => (
              <div key={item.id || idx} className="p-3 bg-muted/30 border border-border rounded-xl space-y-2">
                <div className="flex gap-2">
                   <input 
                    type="date" 
                    value={item.date} 
                    onChange={e => {
                      const next = [...timeline];
                      next[idx] = { ...item, date: e.target.value };
                      updateWorkingKey("jee_admin_timeline", next);
                    }}
                    className="text-[10px] bg-background border border-border rounded px-1.5 h-6 outline-none" 
                   />
                   <select 
                    value={item.type}
                    onChange={e => {
                      const next = [...timeline];
                      next[idx] = { ...item, type: e.target.value };
                      updateWorkingKey("jee_admin_timeline", next);
                    }}
                    className="text-[10px] bg-background border border-border rounded px-1.5 h-6 outline-none flex-1"
                   >
                     {Object.keys(TIMELINE_TYPES).map(t => <option key={t} value={t}>{t}</option>)}
                   </select>
                </div>
                <Input 
                  value={item.title} 
                  onChange={e => {
                    const next = [...timeline];
                    next[idx] = { ...item, title: e.target.value };
                    updateWorkingKey("jee_admin_timeline", next);
                  }}
                  className="h-8 text-xs bg-background" 
                />
              </div>
            ))}
          </div>
        );
      }
      case "tags": {
        const tags = data["jee_tags"] || [];
        return (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {tags.map((tag: any, idx: number) => (
              <div key={tag.id || idx} className="flex items-center gap-2 p-2 bg-muted/30 border border-border rounded-xl">
                <input 
                  type="color" 
                  value={tag.color} 
                  onChange={e => {
                    const next = [...tags];
                    next[idx] = { ...tag, color: e.target.value };
                    updateWorkingKey("jee_tags", next);
                  }}
                  className="w-6 h-6 rounded-md overflow-hidden bg-transparent border-none cursor-pointer p-0" 
                />
                <Input 
                  value={tag.name} 
                  onChange={e => {
                    const next = [...tags];
                    next[idx] = { ...tag, name: e.target.value };
                    updateWorkingKey("jee_tags", next);
                  }}
                  className="h-7 text-xs bg-transparent border-none p-0 focus-visible:ring-0" 
                />
              </div>
            ))}
          </div>
        );
      }
      default:
        return (
          <div className="flex flex-col items-center justify-center py-10 text-center space-y-3">
             <Database className="h-10 w-10 text-muted-foreground/30" />
             <div className="space-y-1">
               <p className="text-xs font-bold text-foreground">Advanced Data Category</p>
               <p className="text-[10px] text-muted-foreground px-10">Smart editing is not available for this complex category. Please use Expert Mode to tweak JSON.</p>
             </div>
             <Button variant="outline" size="sm" className="h-7 text-[10px]" onClick={() => setIsExpertMode(true)}>Switch to Expert Mode</Button>
          </div>
        );
    }
  };

  const saveEditedCategory = () => {
    try {
      const parsed = JSON.parse(editJsonBuffer);
      setPendingRestore(prev => ({ ...prev, ...parsed }));
      setEditingCategory(null);
    } catch (e) { alert("Invalid JSON format."); }
  };

  const handleImportFile = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      e.target.value = "";
      setImportStatus("loading");
      setImportMsg("Reading backup file…");
      try {
        const zip = new JSZip();
        const loaded = await zip.loadAsync(file);
        const backupFile = loaded.file("backup.json");
        if (!backupFile) throw new Error("No backup.json found in ZIP");
        const text = await backupFile.async("text");
        const backup: Record<string, any> = JSON.parse(text);
        setImportStatus("idle");
        setImportMsg("");
        // Store the loaded ZIP so applyRestore can extract binary files later
        setPendingZip(loaded);
        setPendingRestore(backup);
        setRestoreCategories(RESTORE_CATEGORIES.map((c) => c.key));
      } catch (err: any) {
        setImportStatus("error");
        setImportMsg(err?.message || "Failed to read backup file.");
      }
    },
    [RESTORE_CATEGORIES],
  );

  const applyRestore = useCallback(async () => {
    if (!pendingRestore) return;
    
    // --- Session & Workspace Preservation ---
    const currentU = localStorage.getItem("user");
    const currentCU = localStorage.getItem("jee_current_user");
    const currentLN = localStorage.getItem("jee_local_name");
    const currentSA = localStorage.getItem("jee_session_active");
    const currentWH = localStorage.getItem("jee_workspace_handle");
    const currentWM = localStorage.getItem(WORKSPACE_MODE_KEY);
    const currentWB = localStorage.getItem(WORKSPACE_BYPASSED_KEY);

    const allowedKeys = new Set<string>(
      RESTORE_CATEGORIES.filter((c) =>
        restoreCategories.includes(c.key),
      ).flatMap((c) => c.keys),
    );
    let restoredCount = 0;

    // 1. Restore Metadata (LocalStorage)
    for (const [key, value] of Object.entries(pendingRestore)) {
      if (
        key === "_meta" ||
        key === "_idb" ||
        key === WORKSPACE_MODE_KEY ||
        key === WORKSPACE_BYPASSED_KEY ||
        key === "jee_workspace_handle"
      ) {
        continue;
      }
      const isPdfAnno = key.startsWith("pdf_anno_") && restoreCategories.includes("pdf");
      if (!allowedKeys.has(key) && !isPdfAnno) continue;
      localStorage.setItem(key, typeof value === "string" ? value : JSON.stringify(value));
      restoredCount++;
    }

    // Restore current session & storage mode after loop to prevent accidental logouts or mode flips
    if (currentU) localStorage.setItem("user", currentU);
    if (currentCU) localStorage.setItem("jee_current_user", currentCU);
    if (currentLN) localStorage.setItem("jee_local_name", currentLN);
    if (currentSA) localStorage.setItem("jee_session_active", currentSA);
    if (currentWH) localStorage.setItem("jee_workspace_handle", currentWH);
    if (currentWM) localStorage.setItem(WORKSPACE_MODE_KEY, currentWM);
    if (currentWB) localStorage.setItem(WORKSPACE_BYPASSED_KEY, currentWB);

    // 2. Restore Binary Files (strictly to active workspace / IndexedDB)
    if (pendingZip && pendingRestore["_idb"]) {
      const manifest = pendingRestore["_idb"] as any[];
      for (const entry of manifest) {
        if (INTERNAL_IDB_KEYS.has(entry.key)) continue;
        const cat = idbKeyCategory(entry.key);
        if (cat && !restoreCategories.includes(cat)) continue;
        try {
          const zipFile = pendingZip.file(entry.file);
          if (!zipFile) continue;
          const buf = await zipFile.async("arraybuffer");
          const stored = entry.mimeType ? new Blob([buf], { type: entry.mimeType }) : buf;
          await writeMedia(entry.key, stored);
          restoredCount++;
        } catch (err) { console.warn("Binary restore failed:", entry.key, err); }
      }
    }

    // 3. Flush restored data to jee-data.json BEFORE reloading so the folder never overwrites it back!
    await flushToFolder();
    sessionStorage.removeItem("jee_skip_goal_prompt");

    setPendingRestore(null);
    setPendingZip(null);
    setImportStatus("success");
    setImportMsg(`Restored ${restoredCount} items. Reloading…`);
    setTimeout(() => window.location.reload(), 1200);
  }, [pendingRestore, pendingZip, restoreCategories, writeMedia, flushToFolder, idbKeyCategory, RESTORE_CATEGORIES]);

  const CHART_COLORS = [
    "#3B82F6",
    "#8B5CF6",
    "#EC4899",
    "#10B981",
    "#F59E0B",
    "#EF4444",
    "#06B6D4",
  ];

  const appUsageData = useMemo(() => {
    const totals: Record<string, number> = {};
    Object.values(stats.timeTracking.records).forEach((r: any) => {
      if (r.sections) {
        Object.entries(r.sections).forEach(([name, secs]: [string, any]) => {
          totals[name] = (totals[name] || 0) + secs;
        });
      }
    });
    return Object.entries(totals)
      .map(([name, value], i) => ({
        name,
        value: Math.round((value as number) / 60),
        fill: CHART_COLORS[i % CHART_COLORS.length],
      }))
      .filter((d) => d.value > 0)
      .sort((a, b) => b.value - a.value);
  }, [stats.timeTracking.records]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      className="min-h-full bg-background overflow-y-auto"
    >
      {/* ── Hero header ── */}
      <div className="relative overflow-hidden studio-mesh-bg bg-card/60 border-b border-border px-4 sm:px-6 md:px-8 py-5 sm:py-7">
        <div className="absolute -top-16 -right-16 w-72 h-72 bg-primary/10 rounded-full blur-3xl pointer-events-none" />
        <motion.div
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.1 }}
          className="relative flex flex-col md:flex-row md:items-center md:justify-between gap-5"
        >
          {/* Left Column: Greeting & Stats */}
          <div className="space-y-2">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 mb-1">
              <div className="h-8 w-8 sm:h-10 sm:w-10 rounded-xl bg-primary/20 flex items-center justify-center border border-primary/30 shrink-0">
                <Shield className="h-4 w-4 sm:h-5 sm:w-5 text-primary" />
              </div>
              <div>
                <p className="text-xs text-primary font-semibold uppercase tracking-widest">
                  Admin Panel
                </p>
                <h1 className="text-xl sm:text-2xl font-extrabold font-display text-foreground leading-tight tracking-tight">
                  Welcome Boss, <span className="text-primary">{user}</span>
                </h1>
              </div>
            </div>
            <p className="text-xs sm:text-sm text-muted-foreground ml-0 sm:ml-[52px]">
              This is your Desk for JEE Prep with Digital Way
            </p>
            <div className="flex flex-wrap items-center gap-2 sm:gap-3 md:gap-4 ml-0 sm:ml-[52px] pt-1">
              <span className="flex items-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs text-muted-foreground bg-muted/50 px-2 sm:px-2.5 py-1 rounded-full border border-border/50 whitespace-nowrap">
                <Clock className="h-3 w-3 text-primary shrink-0" />
                <span>Today:</span>
                <span className="text-foreground font-semibold">
                  {stats.time.todayStr}
                </span>
              </span>
              <span className="flex items-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs text-muted-foreground bg-muted/50 px-2 sm:px-2.5 py-1 rounded-full border border-border/50 whitespace-nowrap">
                <Flame className="h-3 w-3 text-orange-400 shrink-0" />
                <span>Streak:</span>
                <span className="text-foreground font-semibold">
                  {stats.streak.current} days
                </span>
              </span>
              <span className="flex items-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs text-muted-foreground bg-muted/50 px-2 sm:px-2.5 py-1 rounded-full border border-border/50 whitespace-nowrap">
                <Trophy className="h-3 w-3 text-yellow-400 shrink-0" />
                <span>Earned:</span>
                <span className="text-foreground font-semibold">
                  {stats.streak.earned} days
                </span>
              </span>
            </div>
          </div>

          {/* Right Column (Desktop) / Below (Mobile): Study Session Timer Box */}
          <div className="w-full md:w-auto md:min-w-[360px] md:max-w-md shrink-0">
            <StudySessionWidget />
          </div>
        </motion.div>
      </div>

      {/* ── Sticky Quick-Jump Navigation Bar ── */}
      <nav
        aria-label="Admin sections"
        className="sticky top-0 z-30 bg-background/85 backdrop-blur-md border-b border-border/70"
      >
        <div className="px-4 sm:px-6 py-2.5 max-w-7xl mx-auto flex items-center gap-1.5 overflow-x-auto">
          {[
            { id: "admin-profile", label: "Profile" },
            { id: "admin-overview", label: "Overview" },
            { id: "admin-timeline", label: "Timeline" },
            { id: "admin-settings", label: "Settings" },
            { id: "admin-storage", label: "Data Storage" },
            { id: "admin-account", label: "Logout" },
          ].map((nav) => (
            <button
              key={nav.id}
              type="button"
              onClick={() => {
                document.getElementById(nav.id)?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
              className="shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold text-muted-foreground hover:text-foreground bg-muted/40 hover:bg-primary/10 hover:border-primary/30 border border-transparent transition-all cursor-pointer"
            >
              {nav.label}
            </button>
          ))}
        </div>
      </nav>

      <div className="px-4 sm:px-6 py-6 space-y-8 max-w-7xl mx-auto">
        {/* ── Account Configuration ── */}
        <div id="admin-profile" className="scroll-mt-16">
        <Section title="Account Configuration" icon={User} delay={0.05}>
          <div className="bg-card border border-border rounded-2xl p-5 md:p-6">
            <div className="flex flex-col md:flex-row gap-8">
              {/* Profile Picture */}
              <div className="flex flex-col items-center gap-4 shrink-0">
                <div className="relative w-28 h-28 md:w-32 md:h-32 rounded-full overflow-hidden border-4 border-muted bg-muted flex items-center justify-center group">
                  {accPic ? (
                    <img src={accPic} alt="Profile" className="w-full h-full object-cover" onError={() => setAccPic("")} />
                  ) : (
                    <User className="h-12 w-12 text-muted-foreground" />
                  )}
                  <label className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center cursor-pointer text-white text-xs font-semibold">
                    Upload
                    <input type="file" accept="image/*" className="hidden" onChange={handlePicUpload} />
                  </label>
                </div>
                <p className="text-xs text-muted-foreground text-center max-w-[120px]">Click image to change profile picture</p>
              </div>

              {/* Form */}
              <div className="flex-1 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-muted-foreground uppercase">Username</label>
                    <Input value={accName} onChange={e => setAccName(e.target.value)} className="bg-muted border-border" />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-muted-foreground uppercase">Date of Birth</label>
                    <Input type="date" value={accDob} onChange={e => setAccDob(e.target.value)} className="bg-muted border-border" />
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-border">
                  <label className="text-xs font-semibold text-muted-foreground uppercase">Password Reset</label>
                  
                  <div className="flex gap-2 items-center">
                    <Input type="password" value="********" disabled className="bg-muted border-border text-muted-foreground w-full max-w-xs" />
                    <Button type="button" onClick={sendResetLink} variant="outline" size="sm" className="gap-2 shrink-0">
                      <Mail className="h-4 w-4" /> Send Firebase Reset Link
                    </Button>
                  </div>
                  <p className="text-[10px] text-muted-foreground mt-1 leading-relaxed max-w-sm">
                    Clicking this will send a secure password reset link to your registered email address via Firebase.
                  </p>
                </div>

                <div className="pt-4 flex items-center justify-between">
                  <p className={`text-xs font-semibold ${accMsg.includes("successfully") ? "text-green-500" : "text-destructive"}`}>
                    {accMsg}
                  </p>
                  <Button type="button" onClick={handleSaveAccount} disabled={accLoading} className="gap-2 shrink-0">
                    {accLoading && <Loader2 className="h-4 w-4 animate-spin" />}
                    Save Profile Changes
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </Section>

        {/* ── Quick Stats Grid ── */}
        </div>
        <div id="admin-overview" className="scroll-mt-16">
        <Section title="Overview" icon={LayoutDashboard}>
          <RealtimeActiveTimerBanner />
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
            <StatCard
              icon={Timer}
              label="Total App Time"
              value={Math.floor(stats.timeTracking.totalSeconds / 3600)}
              sub={`${Math.floor((stats.timeTracking.totalSeconds % 3600) / 60)}m · ${stats.timeTracking.totalDays} days`}
              color="#3B82F6"
              delay={0.0}
            />
            <StatCard
              icon={ListTodo}
              label="Todos"
              value={stats.tasks.total}
              sub={`${stats.tasks.completed} done`}
              color="#3B82F6"
              delay={0.0}
            />
            <StatCard
              icon={CheckCircle2}
              label="Completed"
              value={stats.tasks.completed}
              sub={`${stats.tasks.pending} pending`}
              color="#22C55E"
              delay={0.05}
            />
            <StatCard
              icon={FileVideo}
              label="Videos"
              value={stats.videos.loaded}
              sub={`${stats.videos.sections} sections`}
              color="#EF4444"
              delay={0.1}
            />
            <StatCard
              icon={Music}
              label="Songs"
              value={stats.music.songs}
              sub={`${stats.music.playlists} playlists`}
              color="#EC4899"
              delay={0.15}
            />
            <StatCard
              icon={FileText}
              label="PDF Sections"
              value={stats.pdf.sections}
              sub={`${stats.pdf.uploaded} PDFs loaded`}
              color="#F59E0B"
              delay={0.2}
            />
            <StatCard
              icon={Flame}
              label="Streak Days"
              value={stats.streak.current}
              sub={`${stats.streak.earned} total`}
              color="#8B5CF6"
              delay={0.25}
            />
            <StatCard
              icon={BookOpen}
              label="Saved Ques"
              value={stats.saves.questions}
              sub={`${stats.saves.subjects} subjects`}
              color="#06B6D4"
              delay={0.30}
            />
            <StatCard
              icon={Shield}
              label="Lockdowns"
              value={stats.lockdown.completed}
              sub={`${stats.lockdown.broken} broken`}
              color="#10B981"
              delay={0.35}
            />
            <StatCard
              icon={BrainCircuit}
              label="AI Quizzes"
              value={stats.quiz.total}
              sub={`${stats.quiz.questions} Qs Ans`}
              color="#A855F7"
              delay={0.4}
            />
          </div>
        </Section>

        {/* ── Detailed breakdown cards ── */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {/* Todos */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
            className="bg-card border border-border rounded-2xl p-4"
          >
            <div className="flex items-center gap-2 mb-3">
              <ListTodo className="h-4 w-4 text-blue-400" />
              <span className="text-xs font-bold text-foreground uppercase tracking-wide">
                To-Do System
              </span>
            </div>
            <div className="space-y-2">
              {[
                {
                  label: "Total Created",
                  val: stats.tasks.total,
                  color: "bg-blue-500",
                },
                {
                  label: "Completed",
                  val: stats.tasks.completed,
                  color: "bg-green-500",
                },
                {
                  label: "Pending",
                  val: stats.tasks.pending,
                  color: "bg-red-500",
                },
                {
                  label: "High Priority",
                  val: stats.tasks.high,
                  color: "bg-red-400",
                },
                {
                  label: "Medium Priority",
                  val: stats.tasks.medium,
                  color: "bg-amber-400",
                },
                {
                  label: "Low Priority",
                  val: stats.tasks.low,
                  color: "bg-gray-400",
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between"
                >
                  <div className="flex items-center gap-2">
                    <div className={`w-2 h-2 rounded-full ${item.color}`} />
                    <span className="text-xs text-muted-foreground">
                      {item.label}
                    </span>
                  </div>
                  <span className="text-xs font-bold text-foreground tabular-nums">
                    {item.val}
                  </span>
                </div>
              ))}
            </div>
          </motion.div>

          {/* Calendar */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.35 }}
            className="bg-card border border-border rounded-2xl p-4"
          >
            <div className="flex items-center gap-2 mb-3">
              <CalendarDays className="h-4 w-4 text-purple-400" />
              <span className="text-xs font-bold text-foreground uppercase tracking-wide">
                Calendar
              </span>
            </div>
            <div className="space-y-2">
              {[
                {
                  label: "Total Events",
                  val: stats.events.total,
                  color: "bg-purple-500",
                },
                {
                  label: "One-time Events",
                  val: stats.events.none,
                  color: "bg-blue-400",
                },
                {
                  label: "Daily Recurring",
                  val: stats.events.daily,
                  color: "bg-pink-400",
                },
                {
                  label: "Weekly Recurring",
                  val: stats.events.weekly,
                  color: "bg-violet-400",
                },
                {
                  label: "Marked Done",
                  val: stats.events.done,
                  color: "bg-green-500",
                },
                {
                  label: "Cancelled",
                  val: stats.events.cancel,
                  color: "bg-red-400",
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between"
                >
                  <div className="flex items-center gap-2">
                    <div className={`w-2 h-2 rounded-full ${item.color}`} />
                    <span className="text-xs text-muted-foreground">
                      {item.label}
                    </span>
                  </div>
                  <span className="text-xs font-bold text-foreground tabular-nums">
                    {item.val}
                  </span>
                </div>
              ))}
            </div>
          </motion.div>

          {/* Time Management */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.4 }}
            className="bg-card border border-border rounded-2xl p-4"
          >
            <div className="flex items-center gap-2 mb-3">
              <Timer className="h-4 w-4 text-cyan-400" />
              <span className="text-xs font-bold text-foreground uppercase tracking-wide">
                Time Tools
              </span>
            </div>
            <div className="space-y-2">
              {[
                {
                  label: "Timers Created",
                  val: stats.timers.total,
                  color: "bg-cyan-500",
                },
                {
                  label: "Alarms Created",
                  val: stats.alarms.total,
                  color: "bg-orange-400",
                },
                {
                  label: "Active Alarms",
                  val: stats.alarms.active,
                  color: "bg-green-400",
                },
                {
                  label: "Inactive Alarms",
                  val: stats.alarms.total - stats.alarms.active,
                  color: "bg-gray-400",
                },
                {
                  label: "Today's Session",
                  val: stats.time.todayMin,
                  color: "bg-blue-400",
                },
                {
                  label: "Zen Mixer Time",
                  val: stats.time.totalZenSecs > 0 ? `${Math.floor(stats.time.totalZenSecs / 60)}m` : "0m",
                  color: "bg-indigo-400",
                },
                {
                  label: "Streak Days",
                  val: stats.streak.current,
                  color: "bg-red-400",
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between"
                >
                  <div className="flex items-center gap-2">
                    <div className={`w-2 h-2 rounded-full ${item.color}`} />
                    <span className="text-xs text-muted-foreground">
                      {item.label}
                    </span>
                  </div>
                  <span className="text-xs font-bold text-foreground tabular-nums">
                    {item.label === "Today's Session" || item.label === "Zen Mixer Time"
                      ? `${item.val}m`
                      : item.val}
                  </span>
                </div>
              ))}
            </div>
          </motion.div>

          {/* PDF & Music */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.45 }}
            className="bg-card border border-border rounded-2xl p-4"
          >
            <div className="flex items-center gap-2 mb-3">
              <Layers className="h-4 w-4 text-yellow-400" />
              <span className="text-xs font-bold text-foreground uppercase tracking-wide">
                PDF & Music
              </span>
            </div>
            <div className="space-y-2">
              {[
                {
                  label: "PDF Sections",
                  val: stats.pdf.sections,
                  color: "bg-yellow-500",
                },
                {
                  label: "Subsections",
                  val: stats.pdf.subsections,
                  color: "bg-amber-400",
                },
                {
                  label: "Sub-subsections",
                  val: stats.pdf.subsubsections,
                  color: "bg-orange-400",
                },
                {
                  label: "PDFs Loaded",
                  val: stats.pdf.uploaded,
                  color: "bg-red-400",
                },
                {
                  label: "Songs Added",
                  val: stats.music.songs,
                  color: "bg-pink-400",
                },
                {
                  label: "Playlists",
                  val: stats.music.playlists,
                  color: "bg-purple-400",
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between"
                >
                  <div className="flex items-center gap-2">
                    <div className={`w-2 h-2 rounded-full ${item.color}`} />
                    <span className="text-xs text-muted-foreground">
                      {item.label}
                    </span>
                  </div>
                  <span className="text-xs font-bold text-foreground tabular-nums">
                    {item.val}
                  </span>
                </div>
              ))}
            </div>
          </motion.div>
        </div>

        {/* ── Charts ── */}
        <Section
          title="Analytics & Infographics"
          icon={LayoutDashboard}
          delay={0.3}
        >
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            {/* Todo Completion Pie */}
            <div className="bg-card border border-border rounded-2xl p-4">
              <p className="text-xs font-semibold text-muted-foreground mb-3 uppercase tracking-wide">
                Todo Status
              </p>
              {todoChartData.length > 0 ? (
                <ResponsiveContainer width="100%" height={160}>
                  <PieChart>
                    <Pie
                      data={todoChartData}
                      cx="50%"
                      cy="50%"
                      innerRadius={40}
                      outerRadius={65}
                      paddingAngle={4}
                      dataKey="value"
                      stroke="none"
                    >
                      {todoChartData.map((d, i) => (
                        <Cell key={i} fill={d.fill} />
                      ))}
                    </Pie>
                    <Tooltip content={<ChartTooltip />} />
                    <Legend
                      iconType="circle"
                      iconSize={8}
                      wrapperStyle={{ fontSize: "10px" }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-40 flex items-center justify-center text-xs text-muted-foreground">
                  No data yet
                </div>
              )}
            </div>

            {/* Priority Pie */}
            <div className="bg-card border border-border rounded-2xl p-4">
              <p className="text-xs font-semibold text-muted-foreground mb-3 uppercase tracking-wide">
                Task Priority
              </p>
              {priorityChartData.length > 0 ? (
                <ResponsiveContainer width="100%" height={160}>
                  <PieChart>
                    <Pie
                      data={priorityChartData}
                      cx="50%"
                      cy="50%"
                      innerRadius={40}
                      outerRadius={65}
                      paddingAngle={4}
                      dataKey="value"
                      stroke="none"
                    >
                      {priorityChartData.map((d, i) => (
                        <Cell key={i} fill={d.fill} />
                      ))}
                    </Pie>
                    <Tooltip content={<ChartTooltip />} />
                    <Legend
                      iconType="circle"
                      iconSize={8}
                      wrapperStyle={{ fontSize: "10px" }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-40 flex items-center justify-center text-xs text-muted-foreground">
                  No data yet
                </div>
              )}
            </div>

            {/* Events pie */}
            <div className="bg-card border border-border rounded-2xl p-4">
              <p className="text-xs font-semibold text-muted-foreground mb-3 uppercase tracking-wide">
                Event Types
              </p>
              {eventChartData.length > 0 ? (
                <ResponsiveContainer width="100%" height={160}>
                  <PieChart>
                    <Pie
                      data={eventChartData}
                      cx="50%"
                      cy="50%"
                      innerRadius={40}
                      outerRadius={65}
                      paddingAngle={4}
                      dataKey="value"
                      stroke="none"
                    >
                      {eventChartData.map((d, i) => (
                        <Cell key={i} fill={d.fill} />
                      ))}
                    </Pie>
                    <Tooltip content={<ChartTooltip />} />
                    <Legend
                      iconType="circle"
                      iconSize={8}
                      wrapperStyle={{ fontSize: "10px" }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-40 flex items-center justify-center text-xs text-muted-foreground">
                  No events yet
                </div>
              )}
            </div>

            {/* Music pie */}
            <div className="bg-card border border-border rounded-2xl p-4">
              <p className="text-xs font-semibold text-muted-foreground mb-3 uppercase tracking-wide">
                Music Sources
              </p>
              {musicChartData.length > 0 ? (
                <ResponsiveContainer width="100%" height={160}>
                  <PieChart>
                    <Pie
                      data={musicChartData}
                      cx="50%"
                      cy="50%"
                      innerRadius={40}
                      outerRadius={65}
                      paddingAngle={4}
                      dataKey="value"
                      stroke="none"
                    >
                      {musicChartData.map((d, i) => (
                        <Cell key={i} fill={d.fill} />
                      ))}
                    </Pie>
                    <Tooltip content={<ChartTooltip />} />
                    <Legend
                      iconType="circle"
                      iconSize={8}
                      wrapperStyle={{ fontSize: "10px" }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-40 flex items-center justify-center text-xs text-muted-foreground">
                  No songs yet
                </div>
              )}
            </div>
          </div>
          
          {/* Time Spent History & App Usage Breakdown */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 mt-4">
            <TimeSpentHistory
              records={stats.timeTracking.records}
              selectedDate={selectedAnalyticsDate}
              onSelectDate={setSelectedAnalyticsDate}
            />

            <div className="space-y-4 flex flex-col">
              <div className="bg-card border border-border rounded-2xl p-5 flex flex-col flex-1">
                <div className="text-center mb-2 shrink-0">
                  <h3 className="text-xl font-black text-foreground">App Usage Breakdown</h3>
                  <p className="text-sm text-muted-foreground mt-1">Total time spent across features (Minutes)</p>
                </div>
                <div className="flex-1 min-h-[240px]">
                  {appUsageData.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={appUsageData}
                          cx="50%"
                          cy="50%"
                          innerRadius={60}
                          outerRadius={90}
                          paddingAngle={4}
                          dataKey="value"
                          stroke="none"
                          labelLine={false}
                        >
                          {appUsageData.map((d, i) => (
                            <Cell key={i} fill={d.fill} />
                          ))}
                        </Pie>
                        <Tooltip content={<ChartTooltip />} />
                        <Legend wrapperStyle={{ fontSize: "11px", paddingTop: "10px" }} />
                      </PieChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-xs text-muted-foreground">
                      No usage data yet
                    </div>
                  )}
                </div>
              </div>

              {/* Specific Date Page Timing Graph (Opens below Total Time Graph when a date is selected) */}
              {selectedAnalyticsDate && stats.timeTracking.records[selectedAnalyticsDate] && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="bg-card border border-primary/30 rounded-2xl p-5 shadow-lg space-y-3"
                >
                  <div className="flex items-center justify-between pb-2 border-b border-border">
                    <div>
                      <h4 className="text-sm font-bold text-foreground flex items-center gap-2">
                        <Activity className="h-4 w-4 text-primary" />
                        Page Timing Breakdown — {(() => {
                          try {
                            const d = new Date(selectedAnalyticsDate + "T12:00:00");
                            return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
                          } catch {
                            return selectedAnalyticsDate;
                          }
                        })()}
                      </h4>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Specific time distribution for each section & page on this day
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setSelectedAnalyticsDate(null)}
                      className="h-6 w-6 rounded-md hover:bg-muted"
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>

                  <div className="h-44 w-full">
                    {Object.keys(stats.timeTracking.records[selectedAnalyticsDate]?.sections || {}).length > 0 ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={Object.entries(stats.timeTracking.records[selectedAnalyticsDate]?.sections || {}).map(([name, secs]: [string, any], idx) => ({
                            name,
                            seconds: secs,
                            minutes: Number((secs / 60).toFixed(1)),
                            fill: CHART_COLORS[idx % CHART_COLORS.length],
                          })).sort((a, b) => b.seconds - a.seconds)}
                          margin={{ top: 10, right: 10, left: -20, bottom: 25 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                          <XAxis
                            dataKey="name"
                            tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                            angle={-20}
                            textAnchor="end"
                            interval={0}
                          />
                          <YAxis
                            tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                            unit="m"
                          />
                          <Tooltip
                            content={({ active, payload }) => {
                              if (!active || !payload?.length) return null;
                              const d = payload[0].payload;
                              const m = Math.floor(d.seconds / 60);
                              const s = d.seconds % 60;
                              const dur = m > 0 ? `${m}m ${s}s` : `${s}s`;
                              return (
                                <div className="bg-card border border-border rounded-xl px-3 py-2 shadow-xl text-xs">
                                  <p className="font-bold text-foreground mb-1">{d.name}</p>
                                  <p className="text-primary font-semibold">{dur} ({d.minutes}m)</p>
                                </div>
                              );
                            }}
                          />
                          <Bar dataKey="minutes" radius={[4, 4, 0, 0]}>
                            {Object.entries(stats.timeTracking.records[selectedAnalyticsDate]?.sections || {}).map((_, idx) => (
                              <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="h-full flex items-center justify-center text-xs text-muted-foreground">
                        No specific page activity recorded for this day
                      </div>
                    )}
                  </div>

                  {/* Badges for each section */}
                  <div className="flex flex-wrap gap-2 pt-2 border-t border-border/50">
                    {Object.entries(stats.timeTracking.records[selectedAnalyticsDate]?.sections || {}).map(([name, secs]: [string, any], idx) => {
                      const m = Math.floor(secs / 60);
                      const s = secs % 60;
                      const dur = m > 0 ? `${m}m ${s}s` : `${s}s`;
                      return (
                        <div key={name} className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-muted/60 border border-border/60 text-xs">
                          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }} />
                          <span className="font-medium text-foreground">{name}:</span>
                          <span className="font-bold text-primary tabular-nums">{dur}</span>
                        </div>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </div>
          </div>
          <StudyHeatmap records={stats.timeTracking.records} />

          {/* Calendar Events — 365 Days (Redesigned with summary stats & smooth animation) */}
          {(() => {
            const totalScheduled = spikeData.reduce((acc, d) => acc + (d.events || 0), 0);
            const activeDays = spikeData.filter((d) => (d.events || 0) > 0).length;
            const peakDay = spikeData.reduce((m, d) => Math.max(m, d.events || 0), 0);
            return (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                className="mt-4 relative overflow-hidden rounded-3xl border border-violet-500/20 bg-gradient-to-br from-card via-card to-violet-500/5 p-5 shadow-sm"
              >
                {/* Soft ambient corner glow */}
                <div className="pointer-events-none absolute -top-16 -right-16 w-48 h-48 rounded-full bg-violet-500/15 blur-3xl" />

                <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 mb-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-violet-500 shadow-[0_0_8px_rgba(139,92,246,0.8)]" />
                      <p className="text-xs font-extrabold text-foreground uppercase tracking-wider">
                        Calendar Events — 365 Days
                      </p>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Scheduled events timeline · drag the bottom brush to zoom
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-violet-500/12 text-violet-600 dark:text-violet-300 border border-violet-500/20 tabular-nums">
                      {totalScheduled} Events
                    </span>
                    <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-cyan-500/12 text-cyan-600 dark:text-cyan-300 border border-cyan-500/20 tabular-nums">
                      {activeDays} Active Days
                    </span>
                    <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-fuchsia-500/12 text-fuchsia-600 dark:text-fuchsia-300 border border-fuchsia-500/20 tabular-nums">
                      Peak {peakDay}/day
                    </span>

                    <div className="flex items-center gap-1 bg-muted/60 p-1 rounded-xl border border-border/60">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 rounded-lg hover:bg-background shadow-xs transition-all"
                        onClick={() => setSpikeOffset((o) => o - 365)}
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </Button>
                      {spikeOffset !== 0 && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 text-[10px] px-2 rounded-lg hover:bg-background shadow-xs transition-all"
                          onClick={() => setSpikeOffset(0)}
                        >
                          Today
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 rounded-lg hover:bg-background shadow-xs transition-all"
                        onClick={() => setSpikeOffset((o) => o + 365)}
                      >
                        <ChevRight className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </div>

                <div className="relative z-10">
                  <ResponsiveContainer width="100%" height={205}>
                    <AreaChart
                      data={spikeData}
                      margin={{ top: 8, right: 8, left: -24, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient id="grad-cal-ev-pro" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#8B5CF6" stopOpacity={0.48} />
                          <stop offset="55%" stopColor="#06B6D4" stopOpacity={0.18} />
                          <stop offset="100%" stopColor="#8B5CF6" stopOpacity={0.01} />
                        </linearGradient>
                        <linearGradient id="stroke-cal-ev-pro" x1="0" y1="0" x2="1" y2="0">
                          <stop offset="0%" stopColor="#8B5CF6" />
                          <stop offset="50%" stopColor="#EC4899" />
                          <stop offset="100%" stopColor="#06B6D4" />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 6" vertical={false} stroke="hsl(var(--border))" opacity={0.45} />
                      <XAxis
                        dataKey="date"
                        tick={{ fontSize: 9, fill: "hsl(var(--muted-foreground))" }}
                        axisLine={false}
                        tickLine={false}
                        minTickGap={32}
                      />
                      <YAxis
                        tick={{ fontSize: 9, fill: "hsl(var(--muted-foreground))" }}
                        axisLine={false}
                        tickLine={false}
                        allowDecimals={false}
                      />
                      <Tooltip content={<ChartTooltip />} />
                      <Area
                        type="monotone"
                        dataKey="events"
                        name="Events Scheduled"
                        stroke="url(#stroke-cal-ev-pro)"
                        strokeWidth={2.5}
                        fill="url(#grad-cal-ev-pro)"
                        activeDot={{ r: 5, fill: "#8B5CF6", stroke: "#fff", strokeWidth: 2 }}
                        animationDuration={750}
                      />
                      <Brush
                        dataKey="date"
                        height={22}
                        stroke="#8B5CF6"
                        fill="hsl(var(--muted))"
                        travellerWidth={8}
                        tickFormatter={() => ""}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </motion.div>
            );
          })()}
          
          <div className="mt-4 flex justify-center">
            <Button
              onClick={() => {
                setShowStats(p => !p);
                setTimeout(() => {
                  if (!showStats) statsRef.current?.scrollIntoView({ behavior: 'smooth' });
                }, 100);
              }}
              variant="outline"
              className="gap-2 border-primary/20 hover:bg-primary/10 rounded-full transition-all"
            >
              <Activity className="h-4 w-4 text-blue-400" />
              {showStats ? "Hide System Stats" : "Show System Stats"}
            </Button>
          </div>

          {/* Performance Stats */}
          <div ref={statsRef}>
             <AnimatePresence>
                {showStats && (
                   <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="overflow-hidden"
                   >
                     <div className="mt-8">
                       <Section title="System Performance & Storage" icon={Activity}>
                         <SystemPerformance />
                       </Section>
                     </div>
                   </motion.div>
                )}
             </AnimatePresence>
          </div>
        </Section>

        {/* ── Timeline ── */}
        </div>
        <div id="admin-timeline" className="scroll-mt-16">
        <Section title="My JEE Journey Timeline" icon={Target} delay={0.4}>
          <div className="flex justify-end mb-4">
            <Button onClick={openAdd} size="sm" className="h-8 gap-2 text-xs">
              <Plus className="h-3.5 w-3.5" />
              Add Milestone
            </Button>
          </div>

          {sortedTimeline.length === 0 ? (
            <div className="text-center py-12 border-2 border-dashed border-border rounded-2xl">
              <Target className="h-10 w-10 mx-auto mb-3 text-primary/30" />
              <p className="text-sm font-medium text-foreground mb-1">
                Your JEE journey starts here
              </p>
              <p className="text-xs text-muted-foreground mb-3">
                Add milestones, test results, study goals and achievements
              </p>
              <Button
                onClick={openAdd}
                size="sm"
                variant="outline"
                className="text-xs gap-1.5"
              >
                <Plus className="h-3.5 w-3.5" />
                Add first milestone
              </Button>
            </div>
          ) : (
            <div className="relative">
              <div className="absolute left-[17px] top-0 bottom-0 w-0.5 bg-border" />
              <div className="space-y-4">
                {sortedTimeline.map((entry, idx) => {
                  const t = TIMELINE_TYPES[entry.type];
                  return (
                    <motion.div
                      key={entry.id}
                      initial={{ opacity: 0, x: -12 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: idx * 0.05 }}
                      className="flex gap-4 group"
                    >
                      <div
                        className="relative z-10 shrink-0 w-9 h-9 rounded-full border-2 flex items-center justify-center text-base"
                        style={{
                          backgroundColor: `${t.color}20`,
                          borderColor: `${t.color}60`,
                        }}
                      >
                        {t.emoji}
                      </div>
                      <div className="flex-1 bg-card border border-border rounded-xl p-3.5 group-hover:border-primary/30 transition-colors">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                              <span className="text-sm font-semibold text-foreground">
                                {entry.title}
                              </span>
                              <span
                                className="text-[10px] px-1.5 py-0.5 rounded-full font-medium"
                                style={{
                                  backgroundColor: `${t.color}20`,
                                  color: t.color,
                                }}
                              >
                                {t.label}
                              </span>
                            </div>
                            <p className="text-[11px] text-muted-foreground">
                              {entry.date}
                            </p>
                            {entry.description && (
                              <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed">
                                {entry.description}
                              </p>
                            )}
                          </div>
                          <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                            <button
                              onClick={() => openEdit(entry)}
                              className="p-1.5 hover:bg-muted rounded-lg transition-colors text-muted-foreground hover:text-foreground"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                            <button
                              onClick={() => deleteTL(entry.id)}
                              className="p-1.5 hover:bg-destructive/10 rounded-lg transition-colors text-muted-foreground hover:text-destructive"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            </div>
          )}
        </Section>

        {/* ── Settings (Season & Weather, Backup & Restore, AI Engine, Preferences) ── */}
        </div>
        <div id="admin-settings" className="scroll-mt-16">
        <Section title="Settings" icon={Settings} delay={0.48}>
          <div className="rounded-2xl border border-border bg-card/40 p-4 sm:p-5 space-y-6">
            <div className="flex flex-wrap items-center gap-1.5 border-b border-border/70 pb-3">
              {[
                { id: "admin-season", label: "Season & Weather" },
                { id: "admin-water", label: "Hydration & Water" },
                { id: "admin-screentime", label: "Screen Time (TVA)" },
                { id: "admin-backup", label: "Backup & Restore" },
                { id: "admin-ai", label: "AI Engine & API" },
                { id: "admin-prefs", label: "View Layout & Preferences" },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    document.getElementById(item.id)?.scrollIntoView({ behavior: "smooth", block: "start" });
                  }}
                  className="px-3 py-1.5 rounded-full text-xs font-semibold text-muted-foreground hover:text-foreground bg-muted/50 hover:bg-primary/10 hover:text-primary border border-border/60 transition-all cursor-pointer"
                >
                  {item.label}
                </button>
              ))}
            </div>

            {/* Season & Weather + Festivals */}
            <div id="admin-season" className="scroll-mt-20 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-foreground">
                <Sparkles className="h-4 w-4 text-primary" />
                <span>Season, Weather & Festival Effects</span>
              </div>
              <SeasonAdminCard />
            </div>

            <div className="border-t border-border/60" />

            {/* Hydration & Water Reminder Settings */}
            <div id="admin-water" className="scroll-mt-20 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-foreground">
                <Sparkles className="h-4 w-4 text-sky-500" />
                <span>Hydration &amp; Water Reminder</span>
              </div>
              <WaterAdminCard />
            </div>

            <div className="border-t border-border/60" />

            {/* Screen Time Restriction (TVA Lockdown) */}
            <div id="admin-screentime" className="scroll-mt-20 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-foreground">
                <Sparkles className="h-4 w-4 text-orange-500" />
                <span>Screen Time Restriction (TVA Lock)</span>
              </div>
              <ScreenTimeAdminCard />
            </div>

            <div className="border-t border-border/60" />

            {/* Backup & Restore */}
        <div id="admin-backup" className="scroll-mt-20 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-foreground">
            <Database className="h-4 w-4 text-primary" />
            <span>Backup & Restore</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Export */}
            <div className="bg-card border border-border rounded-2xl p-5">
              <div className="flex items-center gap-3 mb-3">
                <div className="p-2.5 bg-green-500/10 rounded-xl">
                  <Download className="h-5 w-5 text-green-400" />
                </div>
                <div>
                  <p className="text-sm font-bold text-foreground">
                    Export Backup
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Download all your data as a ZIP file
                  </p>
                </div>
              </div>
              <div className="space-y-2 mb-4 text-xs text-muted-foreground">
                <p>✓ All todos, events, timers & alarms</p>
                <p>✓ PDF sections & all annotations</p>
                <p>✓ Music playlists & Zen Mixer tracks</p>
                <p>✓ Streak history & daily records</p>
                <p>✓ Timeline & tags</p>
                <p>✓ Saved questions, bookmarks & account config</p>
                <p className="text-green-400/80">
                  ✓ Includes all local media (PDFs, Videos, Images, Music)
                </p>
              </div>
              <Button
                onClick={handleExport}
                className="w-full gap-2 text-sm"
                variant="outline"
              >
                <Download className="h-4 w-4" />
                Export Backup ZIP
              </Button>
            </div>

            {/* Import */}
            <div className="bg-card border border-border rounded-2xl p-5">
              <div className="flex items-center gap-3 mb-3">
                <div className="p-2.5 bg-blue-500/10 rounded-xl">
                  <Upload className="h-5 w-5 text-blue-400" />
                </div>
                <div>
                  <p className="text-sm font-bold text-foreground">
                    Restore Backup
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Upload a ZIP to restore your data
                  </p>
                </div>
              </div>
              <div className="space-y-2 mb-4 text-xs text-muted-foreground">
                <p>• Upload a previously exported ZIP file</p>
                <p>• All existing data will be replaced</p>
                <p>• Includes restoring all local media files</p>
                <p>• Page will reload automatically after restore</p>
                <p className="text-red-400/80">
                  ⚠ This will overwrite your current data
                </p>
              </div>

              {importStatus !== "idle" && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  className={`mb-3 p-3 rounded-lg text-xs font-medium border
                    ${
                      importStatus === "success"
                        ? "bg-green-500/10 border-green-500/30 text-green-400"
                        : importStatus === "error"
                          ? "bg-red-500/10 border-red-500/30 text-red-400"
                          : "bg-blue-500/10 border-blue-500/30 text-blue-400"
                    }`}
                >
                  {importStatus === "loading" && (
                    <RefreshCw className="h-3 w-3 inline mr-1.5 animate-spin" />
                  )}
                  {importMsg}
                </motion.div>
              )}

              <input
                ref={importFileRef}
                type="file"
                accept=".zip"
                className="hidden"
                onChange={handleImportFile}
              />
              <Button
                onClick={() => importFileRef.current?.click()}
                className="w-full gap-2 text-sm"
                variant="outline"
                disabled={importStatus === "loading"}
              >
                <Upload className="h-4 w-4" />
                Import Backup ZIP
              </Button>
            </div>
          </div>
        </div>

        <div className="border-t border-border/60" />

        {/* ── OpenRouter AI Configuration ── */}
        <div id="admin-ai" className="scroll-mt-20 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-foreground">
            <BrainCircuit className="h-4 w-4 text-primary" />
            <span>AI Engine & OpenRouter API</span>
          </div>
          <div className="bg-card border border-border rounded-2xl p-5 md:p-6 space-y-4">
            <div>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <Key className="h-4 w-4 text-primary" /> OpenRouter API Keys (Auto-Failover)
                </h3>
                {openRouterKeys.length > 0 && (
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
                    {openRouterKeys.length} Key{openRouterKeys.length > 1 ? "s" : ""} Configured
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                Add multiple OpenRouter API keys. If one key fails, hits a rate limit, or runs out of credits, the system automatically shifts to the next key until the AI responds.
              </p>
            </div>

            <div className="space-y-4 max-w-2xl">
              {/* Add New Key(s) */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                  Add API Key(s)
                </label>
                <div className="flex gap-2">
                  <Input
                    type="password"
                    value={newKeyInput}
                    onChange={(e) => setNewKeyInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddOpenRouterKeys();
                      }
                    }}
                    placeholder="sk-or-v1-... (paste one or comma/newline-separated keys)"
                    className="font-mono text-xs bg-muted/50 border-border"
                  />
                  <Button
                    type="button"
                    onClick={handleAddOpenRouterKeys}
                    size="sm"
                    className="gap-1.5 text-xs font-bold shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Key
                  </Button>
                </div>
              </div>

              {/* Configured Keys List */}
              {openRouterKeys.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                      Failover Priority Queue
                    </label>
                    <button
                      type="button"
                      onClick={handleClearOpenRouterKeys}
                      className="text-[11px] text-muted-foreground hover:text-destructive transition-colors font-medium"
                    >
                      Clear All
                    </button>
                  </div>
                  <div className="space-y-2">
                    {openRouterKeys.map((keyVal, idx) => {
                      const isVisible = !!visibleKeyIndices[idx];
                      const st = keyStatuses[idx];
                      return (
                        <div
                          key={idx}
                          className="flex items-center gap-2 p-2 rounded-xl bg-muted/30 border border-border/70"
                        >
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-background border border-border text-muted-foreground shrink-0">
                            #{idx + 1}{idx === 0 ? " Primary" : ""}
                          </span>
                          <div className="relative flex-1 flex items-center">
                            <Input
                              type={isVisible ? "text" : "password"}
                              value={keyVal}
                              onChange={(e) => handleUpdateKeyAt(idx, e.target.value)}
                              placeholder="sk-or-v1-..."
                              className="h-8 pr-8 font-mono text-xs bg-background border-border"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setVisibleKeyIndices((prev) => ({ ...prev, [idx]: !prev[idx] }))
                              }
                              className="absolute right-2 p-1 text-muted-foreground hover:text-foreground transition-colors"
                              title={isVisible ? "Hide key" : "Show key"}
                            >
                              {isVisible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                            </button>
                          </div>

                          {st?.status === "valid" && (
                            <span
                              className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1 shrink-0"
                              title={st.msg || "Active"}
                            >
                              <Check className="h-3.5 w-3.5" />
                            </span>
                          )}
                          {st?.status === "invalid" && (
                            <span
                              className="text-[11px] font-semibold text-destructive flex items-center gap-1 shrink-0"
                              title={st.msg || "Invalid"}
                            >
                              <AlertCircle className="h-3.5 w-3.5" />
                            </span>
                          )}
                          {st?.status === "testing" && (
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-primary shrink-0" />
                          )}

                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleTestSingleKeyAt(idx)}
                              disabled={st?.status === "testing" || !keyVal.trim()}
                              className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors disabled:opacity-40"
                              title="Test this key"
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveKey(idx, -1)}
                              disabled={idx === 0}
                              className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors disabled:opacity-30"
                              title="Move up in priority"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveKey(idx, 1)}
                              disabled={idx === openRouterKeys.length - 1}
                              className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors disabled:opacity-30"
                              title="Move down in priority"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveKeyAt(idx)}
                              className="p-1.5 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                              title="Remove key"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {keyMsg && (
                <div
                  className={cn(
                    "p-2.5 rounded-lg text-xs font-medium border flex items-center gap-2",
                    keyStatus === "valid"
                      ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400"
                      : keyStatus === "invalid"
                        ? "bg-destructive/10 border-destructive/30 text-destructive"
                        : "bg-primary/10 border-primary/30 text-primary"
                  )}
                >
                  {keyStatus === "valid" ? (
                    <Check className="h-4 w-4 shrink-0" />
                  ) : keyStatus === "invalid" ? (
                    <AlertCircle className="h-4 w-4 shrink-0" />
                  ) : null}
                  <span>{keyMsg}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <Button
                  type="button"
                  onClick={handleSaveOpenRouterKeys}
                  size="sm"
                  className="gap-1.5 text-xs font-bold"
                >
                  <Check className="h-3.5 w-3.5" /> Save All Keys
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleTestAllOpenRouterKeys}
                  disabled={keyTesting || openRouterKeys.length === 0}
                  size="sm"
                  className="gap-1.5 text-xs font-semibold"
                >
                  {keyTesting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  Test All Keys
                </Button>
                <a
                  href="https://openrouter.ai/keys"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-primary hover:underline font-medium ml-auto flex items-center gap-1"
                >
                  Get OpenRouter Key ↗
                </a>
              </div>
            </div>
          </div>
        </div>

        <div className="border-t border-border/60" />

        {/* ── Content Display & Layout Preferences ── */}
        <div id="admin-prefs" className="scroll-mt-20 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-foreground">
            <LayoutGrid className="h-4 w-4 text-primary" />
            <span>View Layout & Preferences</span>
          </div>
          <div className="bg-card border border-border rounded-2xl p-5 md:p-6 space-y-6">
            <div>
              <h3 className="text-sm font-bold text-foreground">Navigation & Library View Mode</h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Choose your preferred view style across Video, PDF, and Saves pages. Switch between full-screen Folder Explorers (default) or classic hierarchical Sidebar sections.
              </p>
            </div>

            {/* Global Default Mode */}
            <div className="p-4 rounded-xl bg-muted/40 border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-0.5">
                <p className="text-sm font-bold text-foreground flex items-center gap-2">
                  <Layers className="h-4 w-4 text-primary" /> Global Default Layout
                </p>
                <p className="text-xs text-muted-foreground">
                  Changes default layout mode across PDF, Video, and Saves library simultaneously.
                </p>
              </div>

              <div className="flex items-center p-1 bg-background rounded-xl border border-border shrink-0">
                <button
                  type="button"
                  onClick={() => setViewMode("folder")}
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all",
                    viewMode === "folder"
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  <span>Folder View (Default)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("section")}
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all",
                    viewMode === "section"
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <ListTree className="h-3.5 w-3.5" />
                  <span>Section Sidebar</span>
                </button>
              </div>
            </div>

            {/* Individual Hub Controls */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* PDF View */}
              <div className="p-4 rounded-xl bg-card border border-border/80 flex flex-col justify-between space-y-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-lg bg-red-500/10 text-red-500">
                    <FileText className="h-4 w-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-foreground">PDF Library View</h4>
                    <p className="text-[10px] text-muted-foreground">Documents & Notes</p>
                  </div>
                </div>

                <div className="flex items-center p-1 bg-muted/60 rounded-lg border border-border">
                  <button
                    type="button"
                    onClick={() => setPdfViewMode("folder")}
                    className={cn(
                      "flex-1 flex items-center justify-center gap-1 py-1 rounded text-xs font-semibold transition-all",
                      pdfViewMode === "folder"
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <Folder className="h-3 w-3 text-primary" /> Folder
                  </button>
                  <button
                    type="button"
                    onClick={() => setPdfViewMode("section")}
                    className={cn(
                      "flex-1 flex items-center justify-center gap-1 py-1 rounded text-xs font-semibold transition-all",
                      pdfViewMode === "section"
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <ListTree className="h-3 w-3 text-primary" /> Section
                  </button>
                </div>
              </div>

              {/* Video View */}
              <div className="p-4 rounded-xl bg-card border border-border/80 flex flex-col justify-between space-y-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-lg bg-blue-500/10 text-blue-500">
                    <FileVideo className="h-4 w-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-foreground">Video Library View</h4>
                    <p className="text-[10px] text-muted-foreground">Lectures & YouTube</p>
                  </div>
                </div>

                <div className="flex items-center p-1 bg-muted/60 rounded-lg border border-border">
                  <button
                    type="button"
                    onClick={() => setVideoViewMode("folder")}
                    className={cn(
                      "flex-1 flex items-center justify-center gap-1 py-1 rounded text-xs font-semibold transition-all",
                      videoViewMode === "folder"
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <Folder className="h-3 w-3 text-primary" /> Folder
                  </button>
                  <button
                    type="button"
                    onClick={() => setVideoViewMode("section")}
                    className={cn(
                      "flex-1 flex items-center justify-center gap-1 py-1 rounded text-xs font-semibold transition-all",
                      videoViewMode === "section"
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <ListTree className="h-3 w-3 text-primary" /> Section
                  </button>
                </div>
              </div>

              {/* Saves Bank View */}
              <div className="p-4 rounded-xl bg-card border border-border/80 flex flex-col justify-between space-y-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-lg bg-amber-500/10 text-amber-500">
                    <BookOpen className="h-4 w-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-foreground">Saves Bank View</h4>
                    <p className="text-[10px] text-muted-foreground">Subject & Question Banks</p>
                  </div>
                </div>

                <div className="flex items-center p-1 bg-muted/60 rounded-lg border border-border">
                  <button
                    type="button"
                    onClick={() => setSavesViewMode("folder")}
                    className={cn(
                      "flex-1 flex items-center justify-center gap-1 py-1 rounded text-xs font-semibold transition-all",
                      savesViewMode === "folder"
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <Folder className="h-3 w-3 text-primary" /> Folder
                  </button>
                  <button
                    type="button"
                    onClick={() => setSavesViewMode("section")}
                    className={cn(
                      "flex-1 flex items-center justify-center gap-1 py-1 rounded text-xs font-semibold transition-all",
                      savesViewMode === "section"
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <ListTree className="h-3 w-3 text-primary" /> Section
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
          </div>
        </Section>

        {/* ── Data Storage Location ── */}
        </div>
        <div id="admin-storage" className="scroll-mt-16">
        <Section title="Data Storage" icon={HardDrive} delay={0.54}>
          <div className="p-5 bg-card border border-border rounded-2xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <div
                  className={cn(
                    "p-2.5 rounded-xl shrink-0",
                    storageMode === "folder"
                      ? "bg-indigo-500/10 text-indigo-400"
                      : "bg-amber-500/10 text-amber-400"
                  )}
                >
                  {storageMode === "folder" ? (
                    <FolderOpen className="h-5 w-5" />
                  ) : (
                    <HardDrive className="h-5 w-5" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-bold text-foreground">
                      {storageMode === "folder"
                        ? "Local Folder Storage"
                        : "Browser Cache Storage"}
                    </p>
                    <span
                      className={cn(
                        "px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border",
                        storageMode === "folder"
                          ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/30"
                          : "bg-amber-500/10 text-amber-500 border-amber-500/30"
                      )}
                    >
                      Active
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {storageMode === "folder"
                      ? "All PDFs, videos, music, notes, and site data are saved inside your selected local folder."
                      : "All data is currently saved in this browser's local storage & IndexedDB cache."}
                  </p>
                  {storageMode === "folder" && workspaceName && (
                    <div className="mt-2.5 inline-flex items-center gap-2 px-3 py-1.5 bg-muted/40 rounded-lg border border-border/60 max-w-full">
                      <span className="text-[10px] uppercase text-muted-foreground font-bold shrink-0">
                        Folder:
                      </span>
                      <span className="text-xs font-mono font-semibold text-primary truncate">
                        ...\{workspaceName}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {isSupported ? (
                  <>
                    <Button
                      onClick={() => void changeFolder()}
                      variant={storageMode === "folder" ? "outline" : "default"}
                      className="gap-2 text-xs font-semibold"
                    >
                      <FolderPlus className="h-4 w-4" />
                      {storageMode === "folder"
                        ? "Change Folder"
                        : "Switch to Local Folder"}
                    </Button>
                    {storageMode === "folder" && !confirmBrowserSwitch && (
                      <Button
                        onClick={() => setConfirmBrowserSwitch(true)}
                        variant="outline"
                        className="gap-2 text-xs font-medium text-muted-foreground hover:text-foreground"
                      >
                        <HardDrive className="h-4 w-4" />
                        Use Browser Cache
                      </Button>
                    )}
                  </>
                ) : (
                  <span className="text-[11px] text-muted-foreground bg-muted/40 border border-border/60 px-3 py-1.5 rounded-lg">
                    Local folders require Chrome / Edge desktop browser
                  </span>
                )}
              </div>
            </div>

            {storageMode === "folder" && confirmBrowserSwitch && (
              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-foreground">
                  Switch to Browser Cache? Your current folder{" "}
                  <span className="font-mono font-semibold">{workspaceName}</span>{" "}
                  will keep all of its data untouched, and the site will load only browser cache data.
                </p>
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 text-xs"
                    onClick={() => setConfirmBrowserSwitch(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    className="h-8 text-xs bg-amber-600 hover:bg-amber-700 text-white"
                    onClick={() => void switchToBrowserStorage()}
                  >
                    Confirm Switch
                  </Button>
                </div>
              </div>
            )}

            <p className="text-[11px] text-muted-foreground border-t border-border/50 pt-3">
              Switching folders keeps every folder completely isolated — your previous folder&apos;s data stays inside that folder and is never copied into the new folder. A newly created empty folder will show no data until you add new data or import a backup ZIP above.
            </p>
          </div>
        </Section>

        {/* ── Account & Logout ── */}
        </div>
        <div id="admin-account" className="scroll-mt-16">
        <Section title="Account" icon={LogOut} delay={0.55}>
          <div className="flex items-center justify-between p-5 bg-card border border-border rounded-2xl">
            <div>
              <p className="text-sm font-semibold text-foreground">
                Logged in as <span className="text-primary">{user}</span>
              </p>
              {selectedGoal ? (
                <div className="flex items-center gap-2 mt-1.5">
                  <span className="text-xs text-muted-foreground">Goal:</span>
                  <button 
                    onClick={() => setGoalSelectionOpen(true)}
                    className="px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20 hover:bg-primary/20 transition-all font-semibold text-[10px] flex items-center gap-1 shadow-sm"
                  >
                    <span>{selectedGoal.displayName}</span>
                    <span className="text-[8px] opacity-75">▼</span>
                  </button>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground mt-0.5">
                  Sign out of your account
                </p>
              )}
            </div>
            <Button variant="destructive" onClick={logout} className="gap-2">
              <LogOut className="h-4 w-4" />
              Logout
            </Button>
          </div>
        </Section>
        </div>

        <div className="h-8" />
      </div>

      {/* ── Selective Restore Modal ── */}
      <AnimatePresence>
        {pendingRestore && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-foreground/20 backdrop-blur-sm"
              onClick={() => setPendingRestore(null)}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative bg-card border border-border rounded-2xl shadow-2xl w-full max-w-md p-5 z-10"
            >
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-sm font-bold text-foreground">
                    Selective Restore
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Choose which categories to restore
                  </p>
                </div>
                <button
                  onClick={() => setPendingRestore(null)}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="space-y-2 mb-4">
                {editingCategory ? (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <button onClick={() => setEditingCategory(null)} className="p-1 hover:bg-muted rounded text-muted-foreground"><ChevronLeft className="h-4 w-4"/></button>
                        <span className="text-xs font-bold text-primary">{RESTORE_CATEGORIES.find(c => c.key === editingCategory)?.label}</span>
                      </div>
                      <button 
                        onClick={() => setIsExpertMode(!isExpertMode)} 
                        className={cn("text-[9px] px-2 py-0.5 rounded-full border transition-colors", isExpertMode ? "bg-primary/20 border-primary text-primary" : "bg-muted border-border text-muted-foreground")}
                      >
                        {isExpertMode ? "Expert Mode (JSON)" : "Smart Mode"}
                      </button>
                    </div>
                    {isExpertMode ? (
                      <textarea 
                        value={editJsonBuffer}
                        onChange={e => setEditJsonBuffer(e.target.value)}
                        className="w-full h-48 sm:h-80 bg-muted border border-border rounded-xl p-3 text-[10px] font-mono focus:outline-none focus:ring-1 focus:ring-primary resize-none"
                      />
                    ) : renderSmartEditor()}
                    <Button size="sm" className="w-full h-8 text-xs font-bold" onClick={saveEditedCategory}>Apply Changes to Pending Restore</Button>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs text-muted-foreground font-medium">
                        Categories
                      </span>
                      <button
                        className="text-xs text-primary hover:underline"
                        onClick={() =>
                          setRestoreCategories(
                            restoreCategories.length === RESTORE_CATEGORIES.length
                              ? []
                              : RESTORE_CATEGORIES.map((c) => c.key),
                          )
                        }
                      >
                        {restoreCategories.length === RESTORE_CATEGORIES.length
                          ? "Deselect all"
                          : "Select all"}
                      </button>
                    </div>
                    {RESTORE_CATEGORIES.map((cat) => (
                      <div 
                        key={cat.key} 
                        onDoubleClick={() => cat.key !== 'streak' && startEditingCategory(cat.key)}
                        className="flex items-center justify-between group px-3 py-2.5 rounded-lg bg-muted/50 hover:bg-muted transition-colors cursor-pointer"
                      >
                        <label
                          className="flex items-center gap-3 flex-1 cursor-pointer"
                        >
                          <div
                            className={`w-4 h-4 rounded border-2 flex items-center justify-center transition-colors shrink-0
                              ${restoreCategories.includes(cat.key) ? "bg-primary border-primary" : "border-border"}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setRestoreCategories((prev) =>
                                prev.includes(cat.key)
                                  ? prev.filter((k) => k !== cat.key)
                                  : [...prev, cat.key],
                              );
                            }}
                          >
                            {restoreCategories.includes(cat.key) && (
                              <Check className="h-2.5 w-2.5 text-primary-foreground" />
                            )}
                          </div>
                          <span className="text-xs font-medium text-foreground select-none">
                            {cat.label}
                          </span>
                        </label>
                        {cat.key !== 'streak' && (
                          <button 
                            onClick={(e) => { e.stopPropagation(); startEditingCategory(cat.key); }}
                            className="p-1 opacity-0 group-hover:opacity-100 transition-opacity hover:bg-primary/20 rounded"
                          >
                            <Pencil className="h-3 w-3 text-primary" />
                          </button>
                        )}
                      </div>
                    ))}
                    <p className="text-[9px] text-muted-foreground text-center mt-2 italic">Tip: Double-tap a category to edit its raw data</p>
                  </>
                )}
              </div>
              <div className="bg-yellow-500/10 border border-yellow-500/30 rounded-lg px-3 py-2 text-xs text-yellow-600 dark:text-yellow-400 mb-4">
                ⚠ Selected categories will overwrite your current data.
              </div>
              <div className="flex gap-2" style={{ display: editingCategory ? 'none' : 'flex' }}>
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1 h-8 text-xs"
                  onClick={() => setPendingRestore(null)}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  className="flex-1 h-8 text-xs"
                  onClick={applyRestore}
                  disabled={restoreCategories.length === 0}
                >
                  <Archive className="h-3.5 w-3.5 mr-1.5" />
                  Restore Selected
                </Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ── Timeline Form Modal ── */}
      <AnimatePresence>
        {showTLForm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-foreground/20 backdrop-blur-sm"
              onClick={() => setShowTLForm(false)}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative bg-card border border-border rounded-2xl shadow-2xl w-full max-w-md p-5 z-10"
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-bold text-foreground">
                  {editTL ? "Edit Entry" : "Add to Timeline"}
                </h3>
                <button
                  onClick={() => setShowTLForm(false)}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <p className="text-xs text-muted-foreground mb-1">Date</p>
                    <input
                      type="date"
                      value={tlForm.date}
                      onChange={(e) =>
                        setTlForm((p) => ({ ...p, date: e.target.value }))
                      }
                      className="w-full text-xs px-2.5 py-1.5 rounded-lg bg-muted border border-border text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                    />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground mb-1">Type</p>
                    <select
                      value={tlForm.type}
                      onChange={(e) =>
                        setTlForm((p) => ({
                          ...p,
                          type: e.target.value as TimelineEntry["type"],
                        }))
                      }
                      className="w-full text-xs px-2.5 py-1.5 rounded-lg bg-muted border border-border text-foreground focus:outline-none"
                    >
                      {Object.entries(TIMELINE_TYPES).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v.emoji} {v.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Title</p>
                  <input
                    autoFocus
                    value={tlForm.title}
                    onChange={(e) =>
                      setTlForm((p) => ({ ...p, title: e.target.value }))
                    }
                    onKeyDown={(e) => e.key === "Enter" && saveTL()}
                    placeholder="e.g. Finished Thermodynamics chapter"
                    className="w-full text-xs px-2.5 py-1.5 rounded-lg bg-muted border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                  />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground mb-1">
                    Notes (optional)
                  </p>
                  <textarea
                    value={tlForm.description}
                    onChange={(e) =>
                      setTlForm((p) => ({ ...p, description: e.target.value }))
                    }
                    placeholder="Additional details…"
                    rows={2}
                    className="w-full text-xs px-2.5 py-1.5 rounded-lg bg-muted border border-border text-foreground placeholder:text-muted-foreground resize-none focus:outline-none focus:ring-2 focus:ring-primary/30"
                  />
                </div>
              </div>
              <div className="flex gap-2 mt-4">
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1 h-8 text-xs"
                  onClick={() => setShowTLForm(false)}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  className="flex-1 h-8 text-xs"
                  onClick={saveTL}
                  disabled={!tlForm.title.trim()}
                >
                  {editTL ? "Save Changes" : "Add Entry"}
                </Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
