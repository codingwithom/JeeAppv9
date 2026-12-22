import { useState, useEffect, useRef } from "react";
import { useLocation } from "wouter";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import { useAppContext } from "@/context/AppContext";
import { CalendarWidget } from "@/components/CalendarWidget";
import { ClockWidget } from "@/components/ClockWidget";
import { StreakCard } from "@/components/StreakCard";
import { TimeManagementWidget } from "@/components/TimeManagementWidget";
import { Scene3DHero } from "@/components/Scene3DHero";
import { useSeasonContext } from "@/context/SeasonContext";
import { MapPin } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Lock,
  Pencil,
  Check,
  Sparkles,
  BookOpen,
  PlayCircle,
  Music2,
  FileText,
  CalendarDays,
  Target,
  ArrowUpRight,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useLockdown } from "@/context/LockdownContext";

function SectionLabel({ label, hint }: { label: string; hint?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 px-0.5">
      <div className="flex items-center gap-2">
        <span className="h-1.5 w-1.5 rounded-full bg-primary" />
        <h2 className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
          {label}
        </h2>
      </div>
      {hint && <span className="text-[11px] text-muted-foreground/75">{hint}</span>}
    </div>
  );
}

function LockdownOverlay({ children }: { children: React.ReactNode }) {
  const { isActive } = useLockdown();
  if (!isActive) return <>{children}</>;
  return (
    <div className="relative h-full w-full rounded-2xl overflow-hidden">
      <div className="blur-md opacity-30 pointer-events-none h-full select-none transition-all">
        {children}
      </div>
      <div className="absolute inset-0 flex items-center justify-center z-10 pointer-events-none">
        <div className="bg-background/90 px-4 py-2 rounded-xl border border-red-500/50 flex items-center gap-2 text-red-500 font-bold shadow-xl">
          <Lock className="h-5 w-5" /> Locked
        </div>
      </div>
    </div>
  );
}

const FlipUnit = ({ value, label }: { value: number; label: string }) => (
  <div className="flex flex-col items-center">
    <div
      className="relative w-14 h-[68px] sm:w-[76px] sm:h-[88px] rounded-2xl flex items-center justify-center text-2xl sm:text-4xl font-extrabold font-display text-foreground shadow-sm overflow-hidden border border-primary/25 bg-gradient-to-b from-card via-muted/70 to-background"
      style={{
        perspective: "520px",
        boxShadow:
          "0 10px 24px -10px hsl(var(--primary) / 0.25), inset 0 1px 0 hsl(0 0% 100% / 0.25)",
      }}
    >
      <div className="absolute inset-x-0 top-1/2 h-px bg-border/60 pointer-events-none z-10" />
      <AnimatePresence mode="popLayout">
        <motion.div
          key={value}
          initial={{ y: "42%", opacity: 0, rotateX: -65 }}
          animate={{ y: 0, opacity: 1, rotateX: 0 }}
          exit={{ y: "-42%", opacity: 0, rotateX: 65 }}
          transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
          className="absolute select-none tabular-nums"
          style={{ transformOrigin: "center" }}
        >
          {value.toString().padStart(2, "0")}
        </motion.div>
      </AnimatePresence>
    </div>
    <span className="text-[10px] sm:text-[11px] text-muted-foreground mt-2 font-semibold tracking-widest uppercase">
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
  const [timeLeft, setTimeLeft] = useState({
    days: 0,
    hours: 0,
    minutes: 0,
    seconds: 0,
  });
  const prevGoalRef = useRef<string | null>(selectedGoal?.displayName ?? null);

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
    <Card className="studio-card studio-mesh-bg p-5 sm:p-6 relative overflow-hidden group w-full h-full flex flex-col justify-between gap-5">
      <div className="flex justify-between items-center relative z-10 gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="h-2.5 w-2.5 rounded-full bg-primary animate-pulse shrink-0" />
          <h2 className="text-xs sm:text-sm font-bold text-foreground tracking-widest uppercase truncate">
            {selectedGoal ? `${selectedGoal.displayName} Countdown` : "JEE 2028 Countdown"}
          </h2>
        </div>
        {isEditing ? (
          <div className="flex items-center gap-1.5">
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
            className="h-8 w-8 opacity-65 hover:opacity-100 hover:bg-primary/10 shrink-0"
            onClick={() => setIsEditing(true)}
            data-testid="button-edit-date"
            title="Edit target date"
          >
            <Pencil className="h-4 w-4" />
          </Button>
        )}
      </div>

      <div className="flex justify-center items-start gap-2 sm:gap-3.5 relative z-10 py-1">
        <FlipUnit value={timeLeft.days} label="Days" />
        <span className="text-2xl sm:text-3xl text-primary/35 font-light mt-4 sm:mt-6">:</span>
        <FlipUnit value={timeLeft.hours} label="Hours" />
        <span className="text-2xl sm:text-3xl text-primary/35 font-light mt-4 sm:mt-6">:</span>
        <FlipUnit value={timeLeft.minutes} label="Minutes" />
        <span className="text-2xl sm:text-3xl text-primary/35 font-light mt-4 sm:mt-6">:</span>
        <FlipUnit value={timeLeft.seconds} label="Seconds" />
      </div>

      <div className="flex items-center justify-between text-[11px] text-muted-foreground border-t border-border/60 pt-3 relative z-10">
        <span className="flex items-center gap-1.5">
          <Target className="h-3.5 w-3.5 text-primary" />
          Target:{" "}
          {new Date(targetDate).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric",
          })}
        </span>
        <span className="font-semibold text-primary">Stay consistent</span>
      </div>
    </Card>
  );
}

const QUICK_LINKS = [
  { label: "Questions", sub: "Practice PYQs", path: "/questions", icon: BookOpen, tone: "text-sky-500 bg-sky-500/12 border-sky-500/25" },
  { label: "Lectures", sub: "Video Player", path: "/video", icon: PlayCircle, tone: "text-rose-500 bg-rose-500/12 border-rose-500/25" },
  { label: "Focus Music", sub: "Playlists", path: "/music", icon: Music2, tone: "text-emerald-500 bg-emerald-500/12 border-emerald-500/25" },
  { label: "PDF Vault", sub: "Notes & Books", path: "/pdf", icon: FileText, tone: "text-amber-500 bg-amber-500/12 border-amber-500/25" },
  { label: "Calendar", sub: "Schedule", path: "/calendar", icon: CalendarDays, tone: "text-cyan-500 bg-cyan-500/12 border-cyan-500/25" },
];

const revealItem = (delay: number) => ({
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.36, delay, ease: [0.22, 1, 0.36, 1] as const },
});

export default function HomePage() {
  const { user, selectedGoal } = useAppContext();
  const { weather, requestLocationWeather, weatherStatus } = useSeasonContext();
  const [, navigate] = useLocation();

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  const dateStr = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  return (
    <div className="dashboard-3d-stage min-h-full relative">
      <div className="relative z-10 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto pb-32 space-y-6">
        {/* ── 1. Hero Header with Real Three.js + GSAP Interactive 3D Model ── */}
        <motion.header
          {...revealItem(0)}
          className="studio-card studio-mesh-bg px-5 py-4 sm:px-7 sm:py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 overflow-hidden"
        >
          <div className="space-y-2 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-primary/12 border border-primary/25 text-primary text-[11px] font-semibold">
                <Sparkles className="h-3 w-3" />
                <span>{dateStr}</span>
              </div>
              {selectedGoal && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-muted border border-border text-[11px] font-semibold text-foreground/80">
                  <Target className="h-3 w-3 text-primary" />
                  {selectedGoal.displayName}
                </span>
              )}
              {weather ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-sky-500/10 border border-sky-500/25 text-[11px] font-semibold text-sky-500 dark:text-sky-400">
                  <MapPin className="h-3 w-3" />
                  {weather.tempC}°C · {weather.label}{weather.city ? ` · ${weather.city}` : ""}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={requestLocationWeather}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-muted/70 hover:bg-primary/10 border border-border text-[11px] font-semibold text-muted-foreground hover:text-primary transition-colors cursor-pointer"
                  title="Allow location to show current temperature & live weather theme"
                >
                  <MapPin className="h-3 w-3" />
                  {weatherStatus === "loading" ? "Locating..." : "Show Temp"}
                </button>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl xl:text-4xl font-extrabold font-display text-foreground tracking-tight leading-tight">
              {greeting}, <span className="text-primary">{user}</span>
            </h1>
            <p className="text-muted-foreground text-sm max-w-xl">
              Stay sharp. Deep focus beats long hours every single day.
            </p>
          </div>

          <div className="flex items-center justify-center shrink-0">
            <Scene3DHero size={160} />
          </div>
        </motion.header>

        {/* ── 2. Exam Overview Division (Countdown + Prep Streak) ── */}
        <section className="space-y-2.5">
          <SectionLabel label="Exam Overview" />
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5 items-stretch">
            <motion.div {...revealItem(0.05)} className="xl:col-span-8 flex">
              <LockdownOverlay>
                <CountdownTimer />
              </LockdownOverlay>
            </motion.div>

            <motion.div {...revealItem(0.1)} className="xl:col-span-4 flex">
              <div className="w-full h-full [&>*]:h-full">
                <LockdownOverlay>
                  <div className="h-full [&>*]:h-full [&>*]:flex [&>*]:flex-col [&>*]:justify-center">
                    <StreakCard />
                  </div>
                </LockdownOverlay>
              </div>
            </motion.div>
          </div>
        </section>

        {/* ── 3. Quick Access Division (5 balanced tiles, no AI Quiz) ── */}
        <section className="space-y-2.5">
          <SectionLabel label="Quick Access" />
          <motion.div
            {...revealItem(0.14)}
            className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4"
          >
            {QUICK_LINKS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => navigate(item.path)}
                  className="studio-card w-full p-4 text-left flex flex-col gap-3 group cursor-pointer hover:-translate-y-0.5 transition-transform"
                >
                  <div className="flex items-center justify-between w-full">
                    <span
                      className={`h-9 w-9 rounded-xl border flex items-center justify-center ${item.tone}`}
                    >
                      <Icon className="h-4.5 w-4.5" />
                    </span>
                    <ArrowUpRight className="h-4 w-4 text-muted-foreground/50 group-hover:text-primary group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-foreground truncate leading-tight">
                      {item.label}
                    </p>
                    <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                      {item.sub}
                    </p>
                  </div>
                </button>
              );
            })}
          </motion.div>
        </section>

        {/* ── 4. Live Clock & Today's Schedule (balanced equal heights) ── */}
        <section className="space-y-2.5">
          <SectionLabel label="Clock & Schedule" />
          <motion.div
            {...revealItem(0.18)}
            className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch"
          >
            <div className="lg:col-span-5 h-[290px] sm:h-[300px]">
              <ClockWidget />
            </div>

            <div className="lg:col-span-7 h-[290px] sm:h-[300px]">
              <LockdownOverlay>
                <CalendarWidget />
              </LockdownOverlay>
            </div>
          </motion.div>
        </section>

        {/* ── 5. Time Management Division (no Focus Garden) ── */}
        <section className="space-y-2.5">
          <SectionLabel label="Time Management" />
          <motion.div {...revealItem(0.22)}>
            <TimeManagementWidget />
          </motion.div>
        </section>
      </div>
    </div>
  );
}
