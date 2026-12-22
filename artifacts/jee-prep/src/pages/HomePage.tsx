import { useState, useEffect, useRef } from "react";
import { useLocation } from "wouter";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import { useAppContext } from "@/context/AppContext";
import { TodoSystem, useTodoStats } from "@/components/TodoSystem";
import { CalendarWidget } from "@/components/CalendarWidget";
import { ClockWidget } from "@/components/ClockWidget";
import { StreakCard } from "@/components/StreakCard";
import { TimeManagementWidget } from "@/components/TimeManagementWidget";
import { ResizableSection } from "@/components/ResizableSection";
import { motion, AnimatePresence } from "framer-motion";
import {
  ListChecks,
  Lock,
  Pencil,
  Check,
  Sparkles,
  FileText,
  Video,
  Music,
  BrainCircuit,
  HelpCircle,
  Bookmark,
  Flame,
  ArrowUpRight,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useLockdown } from "@/context/LockdownContext";
import { preloadRoute } from "@/App";

function TodoTrackerCard() {
  const { totalCompleted, totalTasks, pct } = useTodoStats();
  return (
    <Card className="studio-card p-4 sm:p-5 flex flex-col justify-center gap-3 h-full overflow-hidden">
      <div className="flex items-center gap-4">
        <div className="h-12 w-12 rounded-2xl bg-emerald-500/15 flex items-center justify-center border border-emerald-500/25 flex-shrink-0">
          <ListChecks className="h-6 w-6 text-emerald-500" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs uppercase tracking-wider font-semibold text-muted-foreground">
            ToDo Progress
          </p>
          <div className="flex items-baseline gap-2 mt-0.5">
            <p className="text-2xl font-extrabold text-foreground tabular-nums font-display">
              {totalCompleted}
              <span className="text-sm text-muted-foreground font-medium">
                /{totalTasks}
              </span>
            </p>
            {totalTasks > 0 && (
              <span
                className={`text-xs font-bold tabular-nums px-2 py-0.5 rounded-full border ${
                  pct >= 80
                    ? "text-emerald-500 bg-emerald-500/10 border-emerald-500/25"
                    : pct >= 50
                      ? "text-amber-500 bg-amber-500/10 border-amber-500/25"
                      : "text-muted-foreground bg-muted/60 border-border"
                }`}
              >
                {pct}%
              </span>
            )}
          </div>
          {totalTasks === 0 && (
            <p className="text-xs text-muted-foreground mt-0.5">No todos yet</p>
          )}
        </div>
      </div>
      {totalTasks > 0 && (
        <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${Math.min(100, pct)}%` }}
            transition={{ duration: 0.5, ease: "easeOut" }}
            className={`h-full rounded-full ${
              pct >= 80 ? "bg-emerald-500" : pct >= 50 ? "bg-amber-500" : "bg-primary"
            }`}
          />
        </div>
      )}
    </Card>
  );
}

function LockdownOverlay({ children }: { children: React.ReactNode }) {
  const { isActive } = useLockdown();
  if (!isActive) return <>{children}</>;
  return (
    <div className="relative h-full w-full rounded-2xl overflow-hidden">
      <div className="blur-md opacity-30 pointer-events-none h-full select-none transition-all">{children}</div>
      <div className="absolute inset-0 flex items-center justify-center z-10 pointer-events-none">
        <div className="bg-background/90 px-4 py-2 rounded-xl border border-red-500/50 flex items-center gap-2 text-red-500 font-bold shadow-xl">
          <Lock className="h-5 w-5" /> Locked
        </div>
      </div>
    </div>
  );
}

const FlipUnit = ({ value, label }: { value: number; label: string }) => (
  <div className="flex flex-col items-center mx-1.5 sm:mx-2.5">
    <div
      className="relative w-14 h-[72px] sm:w-20 sm:h-24 rounded-2xl flex items-center justify-center text-2xl sm:text-4xl font-extrabold font-display text-foreground shadow-sm overflow-hidden border border-primary/20 bg-gradient-to-b from-muted/90 to-background"
      style={{ perspective: "400px" }}
    >
      <div className="absolute inset-x-0 top-1/2 h-px bg-border/60 pointer-events-none z-10" />
      <AnimatePresence mode="popLayout">
        <motion.div
          key={value}
          initial={{ y: "45%", opacity: 0, rotateX: -60 }}
          animate={{ y: 0, opacity: 1, rotateX: 0 }}
          exit={{ y: "-45%", opacity: 0, rotateX: 60 }}
          transition={{ duration: 0.28, ease: [0.4, 0, 0.2, 1] }}
          className="absolute select-none tabular-nums"
          style={{ transformOrigin: "center" }}
        >
          {value.toString().padStart(2, "0")}
        </motion.div>
      </AnimatePresence>
    </div>
    <span className="text-[10px] sm:text-xs text-muted-foreground mt-2 font-semibold tracking-widest uppercase">
      {label}
    </span>
  </div>
);

function CountdownTimer() {
  const { selectedGoal } = useAppContext();

  const getDefaultTargetDate = () => {
    const nextYear = new Date().getFullYear() + 1;
    const currentYear = new Date().getFullYear();
    if (!selectedGoal) return "2028-04-06T00:00:00";

    switch (selectedGoal.category) {
      case "NEET":
        return `${nextYear}-05-02T00:00:00`;
      case "UPSC":
        return `${nextYear}-06-05T00:00:00`;
      case "Boards":
      case "School":
        return `${nextYear}-03-01T00:00:00`;
      case "Olympiads":
        return `${nextYear}-11-15T00:00:00`;
      case "Skills":
        return `${currentYear}-12-31T23:59:59`;
      case "JEE":
      default:
        return "2028-04-06T00:00:00";
    }
  };

  const defaultDate = getDefaultTargetDate();
  const [targetDate, setTargetDate] = useLocalStorage("target_date", defaultDate);
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState(targetDate);
  const [timeLeft, setTimeLeft] = useState({ days: 0, hours: 0, minutes: 0, seconds: 0 });
  const prevGoalRef = useRef<string | null>(selectedGoal?.displayName ?? null);

  // Only reset countdown target date when the user ACTUALLY changes their goal
  // (previously fired on every remount, wiping out the user's custom target date!)
  useEffect(() => {
    const currName = selectedGoal?.displayName ?? null;
    if (prevGoalRef.current !== null && currName !== prevGoalRef.current) {
      setTargetDate(defaultDate);
      setEditValue(defaultDate);
    }
    prevGoalRef.current = currName;
  }, [selectedGoal?.displayName]);

  useEffect(() => {
    setEditValue(targetDate);
  }, [targetDate]);

  useEffect(() => {
    const calculateTimeLeft = () => {
      const target = new Date(targetDate).getTime();
      const now = Date.now();
      const difference = target - now;

      if (difference > 0) {
        setTimeLeft({
          days: Math.floor(difference / (1000 * 60 * 60 * 24)),
          hours: Math.floor((difference / (1000 * 60 * 60)) % 24),
          minutes: Math.floor((difference / 1000 / 60) % 60),
          seconds: Math.floor((difference / 1000) % 60),
        });
      } else {
        setTimeLeft({ days: 0, hours: 0, minutes: 0, seconds: 0 });
      }
    };

    calculateTimeLeft();
    const timer = setInterval(calculateTimeLeft, 1000);
    return () => clearInterval(timer);
  }, [targetDate]);

  const handleSave = () => {
    setTargetDate(editValue);
    setIsEditing(false);
  };

  return (
    <Card className="studio-card studio-mesh-bg p-6 sm:p-7 relative overflow-hidden group w-full h-full flex flex-col justify-center">
      <div className="flex justify-between items-center mb-6 relative z-10 gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="h-2.5 w-2.5 rounded-full bg-primary animate-pulse shrink-0" />
          <h2 className="text-xs sm:text-sm font-bold text-foreground tracking-widest uppercase truncate">
            {selectedGoal ? `${selectedGoal.displayName} Countdown` : "JEE 2028 Countdown"}
          </h2>
        </div>
        {isEditing ? (
          <div className="flex items-center gap-2">
            <Input
              type="datetime-local"
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              className="h-8 text-xs bg-background/80 border-border"
              data-testid="input-target-date"
            />
            <Button
              size="icon"
              variant="ghost"
              className="h-8 w-8 hover:bg-emerald-500/15"
              onClick={handleSave}
              data-testid="button-save-date"
            >
              <Check className="h-4 w-4 text-emerald-500" />
            </Button>
          </div>
        ) : (
          <Button
            size="icon"
            variant="ghost"
            className="h-8 w-8 opacity-60 hover:opacity-100 hover:bg-primary/10"
            onClick={() => setIsEditing(true)}
            data-testid="button-edit-date"
            title="Edit target date"
          >
            <Pencil className="h-4 w-4" />
          </Button>
        )}
      </div>

      <div className="flex justify-center items-start relative z-10">
        <FlipUnit value={timeLeft.days} label="Days" />
        <span className="text-2xl sm:text-4xl text-primary/35 font-light mt-4 sm:mt-5">:</span>
        <FlipUnit value={timeLeft.hours} label="Hours" />
        <span className="text-2xl sm:text-4xl text-primary/35 font-light mt-4 sm:mt-5">:</span>
        <FlipUnit value={timeLeft.minutes} label="Minutes" />
        <span className="text-2xl sm:text-4xl text-primary/35 font-light mt-4 sm:mt-5">:</span>
        <FlipUnit value={timeLeft.seconds} label="Seconds" />
      </div>
    </Card>
  );
}

const QUICK_LINKS = [
  { label: "AI Studio", path: "/quiz", icon: BrainCircuit, color: "text-violet-500 bg-violet-500/10 border-violet-500/20" },
  { label: "PDF Notes", path: "/pdf", icon: FileText, color: "text-blue-500 bg-blue-500/10 border-blue-500/20" },
  { label: "Videos", path: "/video", icon: Video, color: "text-rose-500 bg-rose-500/10 border-rose-500/20" },
  { label: "Music", path: "/music", icon: Music, color: "text-emerald-500 bg-emerald-500/10 border-emerald-500/20" },
  { label: "PYQs", path: "/others/questions", icon: HelpCircle, color: "text-amber-500 bg-amber-500/10 border-amber-500/20" },
  { label: "Saves", path: "/saves", icon: Bookmark, color: "text-cyan-500 bg-cyan-500/10 border-cyan-500/20" },
  { label: "PW Live", path: "/others/pw", icon: Flame, color: "text-orange-500 bg-orange-500/10 border-orange-500/20" },
];

export default function HomePage() {
  const { user } = useAppContext();
  const [, navigate] = useLocation();

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  const dateStr = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: "easeOut" }}
      className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto pb-32 space-y-5"
    >
      {/* ── Upgraded Studio Hero Header ── */}
      <header className="studio-card studio-mesh-bg p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5 overflow-hidden">
        <div className="space-y-1.5 relative z-10">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-primary/10 border border-primary/20 text-primary text-[11px] font-semibold">
            <Sparkles className="h-3 w-3" />
            <span>{dateStr}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl xl:text-4xl font-extrabold font-display text-foreground tracking-tight leading-tight">
            {greeting}, <span className="text-primary">{user}</span>
          </h1>
          <p className="text-muted-foreground text-sm">
            Stay sharp. Deep focus beats long hours every single day.
          </p>
        </div>

        {/* Quick-Launch Study Dock */}
        <div className="flex flex-wrap gap-2 relative z-10">
          {QUICK_LINKS.map((item) => (
            <motion.button
              key={item.path}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.96 }}
              onMouseEnter={() => preloadRoute(item.path)}
              onClick={() => navigate(item.path)}
              className="group flex items-center gap-2 px-3 py-2 rounded-xl bg-background/70 hover:bg-background border border-border hover:border-primary/40 text-xs font-semibold text-foreground transition-colors shadow-xs cursor-pointer"
            >
              <span className={`p-1 rounded-lg border ${item.color}`}>
                <item.icon className="h-3.5 w-3.5" />
              </span>
              <span>{item.label}</span>
              <ArrowUpRight className="h-3 w-3 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity -ml-1" />
            </motion.button>
          ))}
        </div>
      </header>

      {/* ── Countdown ── full width ── */}
      <ResizableSection storageKey="countdown" minHeight={190} noOverflow>
        <LockdownOverlay>
          <CountdownTimer />
        </LockdownOverlay>
      </ResizableSection>

      {/* ── Streak + ToDo Tracker ── always 2 equal columns ── */}
      <div className="grid grid-cols-2 gap-4 sm:gap-5">
        <ResizableSection storageKey="streak" minHeight={96}>
          <LockdownOverlay>
            <StreakCard />
          </LockdownOverlay>
        </ResizableSection>
        <ResizableSection storageKey="todo-tracker" minHeight={96}>
          <TodoTrackerCard />
        </ResizableSection>
      </div>

      {/* ── Main panel grid (auto-flow prevents overlap) ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5 items-start">
        <ResizableSection storageKey="todo-system" minHeight={200}>
          <TodoSystem />
        </ResizableSection>

        <ResizableSection storageKey="calendar" minHeight={200}>
          <LockdownOverlay>
            <CalendarWidget />
          </LockdownOverlay>
        </ResizableSection>

        <ResizableSection storageKey="clock" minHeight={180}>
          <ClockWidget />
        </ResizableSection>

        <div className="xl:col-span-3">
          <ResizableSection storageKey="time-mgmt" minHeight={200}>
            <TimeManagementWidget />
          </ResizableSection>
        </div>
      </div>
    </motion.div>
  );
}
