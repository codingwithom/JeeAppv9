import React, { useCallback, useEffect, useRef, useState } from "react";
import { Switch, Route, Router as WouterRouter, useLocation } from "wouter";
import { useHashLocation } from "wouter/use-hash-location";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppProvider, useAppContext } from "@/context/AppContext";
import { WorkspaceProvider, useWorkspaceContext, INTERNAL_IDB_KEYS, WORKSPACE_BYPASSED_KEY, WORKSPACE_MODE_KEY } from "@/context/WorkspaceContext";
import { MusicProvider } from "@/context/MusicContext";
import { StreakProvider, useStreakContext, formatDigitalClock } from "@/context/StreakContext";
import { TagsProvider } from "@/context/TagsContext";
import { VideoProvider } from "@/context/VideoContext";
import { LockdownProvider, useLockdown } from "@/context/LockdownContext";
import { SeasonProvider } from "@/context/SeasonContext";
import { WaterProvider } from "@/context/WaterContext";
import { WaterGlobalOverlays } from "@/components/WaterGlobalOverlays";
import { ScreenTimeProvider } from "@/context/ScreenTimeContext";
import { TvaLockdownOverlay } from "@/components/TvaLockdownOverlay";
import { SeasonalBackdrop } from "@/components/SeasonalBackdrop";
import { FestivalOverlay } from "@/components/FestivalOverlay";
import { VideoMiniPlayer } from "@/components/VideoMiniPlayer";
import { APP_NAVIGATE_EVENT } from "@/utils/appAgentTools";
import NotFound from "@/pages/not-found";
import LoginPage from "@/pages/LoginPage";
import { Sidebar } from "@/components/Sidebar";
import Preloader from "@/components/Preloader";

import { eagerLazy } from "@/lib/eagerLazy";

export const HomePage = eagerLazy(() => import("@/pages/HomePage"));
export const CalendarPage = eagerLazy(() => import("@/pages/CalendarPage"));
export const MusicPage = eagerLazy(() => import("@/pages/MusicPage"));
export const PDFPage = eagerLazy(() => import("@/pages/PDFPage"));
export const AdminPage = eagerLazy(() => import("@/pages/AdminPage"));
export const VideoPage = eagerLazy(() => import("@/pages/VideoPage"));
export const SavesPage = eagerLazy(() => import("@/pages/SavesPage"));
export const QuizPage = eagerLazy(() => import("@/pages/QuizPage"));
export const QuestionsPage = eagerLazy(() => import("@/pages/QuestionsPage"));
export const OthersPage = eagerLazy(() => import("@/pages/OthersPage"));
export const AmbientMixer = eagerLazy(() => import("@/components/AmbientMixer").then(m => ({ default: m.AmbientMixer })));

export const ROUTE_PRELOADERS: Record<string, () => void> = {
  "/": () => HomePage.preload(),
  "/admin": () => AdminPage.preload(),
  "/others": () => OthersPage.preload(),
  "/questions": () => QuestionsPage.preload(),
  "/quiz": () => QuizPage.preload(),
  "/saves": () => SavesPage.preload(),
  "/calendar": () => CalendarPage.preload(),
  "/music": () => MusicPage.preload(),
  "/pdf": () => PDFPage.preload(),
  "/video": () => VideoPage.preload(),
  "/ambient": () => AmbientMixer.preload(),
};

export function preloadRoute(path: string) {
  try {
    const clean = path.split("?")[0].replace(/\/$/, "") || "/";
    if (ROUTE_PRELOADERS[clean]) {
      ROUTE_PRELOADERS[clean]();
    } else if (clean.startsWith("/others") || clean.startsWith("/pw")) {
      OthersPage.preload();
    }
  } catch (e) {}
}

export function preloadAllRoutes() {
  const pages = [AdminPage, OthersPage, QuizPage, QuestionsPage, HomePage, CalendarPage, MusicPage, PDFPage, VideoPage, SavesPage, AmbientMixer];
  let delay = 50;
  pages.forEach((p) => {
    setTimeout(() => {
      p.preload?.().catch(() => {});
    }, delay);
    delay += 50;
  });
}

// Preload only key secondary routes gently when browser is idle (avoids saturating startup bandwidth)
if (typeof window !== "undefined") {
  const gentlePreload = () => {
    HomePage.preload?.().catch(() => {});
    setTimeout(() => AdminPage.preload?.().catch(() => {}), 800);
    setTimeout(() => PDFPage.preload?.().catch(() => {}), 1600);
  };
  if ("requestIdleCallback" in window) {
    (window as any).requestIdleCallback(gentlePreload, { timeout: 3000 });
  } else {
    setTimeout(gentlePreload, 1500);
  }
}
import { MiniPlayer } from "@/components/MiniPlayer";
import { AnimatePresence, motion } from "framer-motion";
import { GoalSelection } from "@/components/GoalSelection";
import { 
  Sun, 
  Moon, 
  Search, 
  LayoutDashboard, 
  CalendarDays, 
  Music, 
  FileText, 
  Video, 
  Shield, 
  Bookmark, 
  X, 
  Headphones, 
  Trees, 
  PenTool, 
  BrainCircuit, 
  HelpCircle,
  Layers,
  Flame
} from "lucide-react";
import { idbGetAllKeys, idbGet, idbSet } from "@/lib/idb";

const queryClient = new QueryClient();

const PAGE_LABELS: Record<string, string> = {
  "/": "Dashboard",
  "/calendar": "Calendar & Tags",
  "/music": "Focus Music",
  "/pdf": "PDF Viewer",
  "/video": "Videos",
  "/admin": "Admin Panel",
  "/saves": "Saves",
  "/quiz": "AI",
  "/pw": "Physics Wallah Live",
  "/others": "Others",
  "/others/pw": "Physics Wallah Live",
  "/others/questions": "JEE Questions",
  "/others/tools": "Tools — Interactive Learning Lab",
  "/tools": "Tools — Interactive Learning Lab",
  "/questions": "JEE Questions",
  "/ambient": "Zen Mixer",
};

function CommandPalette() {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [, navigate] = useLocation();
  const { isActive } = useLockdown();

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        if (!isActive) setIsOpen((open) => !open);
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, [isActive]);

  if (!isOpen) return null;

  const items = [
    { name: "Dashboard", path: "/", icon: LayoutDashboard },
    { name: "Calendar & Tags", path: "/calendar", icon: CalendarDays },
    { name: "Focus Music", path: "/music", icon: Music },
    { name: "PDF Viewer", path: "/pdf", icon: FileText },
    { name: "Videos", path: "/video", icon: Video },
    { name: "Admin Panel", path: "/admin", icon: Shield },
    { name: "Saves & Flashcards", path: "/saves", icon: Bookmark },
    { name: "AI", path: "/quiz", icon: BrainCircuit },
    { name: "Physics Wallah Live", path: "/others/pw", icon: Flame },
    { name: "Others", path: "/others", icon: Layers },
    { name: "Questions", path: "/others/questions", icon: HelpCircle },
    { name: "Zen Mixer", path: "/ambient", icon: Headphones },
  ];

  const filtered = items.filter(i => i.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="fixed inset-0 z-[9999] flex items-start justify-center pt-[15vh] bg-background/50 backdrop-blur-sm" onClick={() => setIsOpen(false)}>
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-card border border-border rounded-xl shadow-2xl overflow-hidden m-4"
      >
        <div className="flex items-center px-4 border-b border-border">
          <Search className="h-5 w-5 text-muted-foreground" />
          <input autoFocus value={search} onChange={e => setSearch(e.target.value)} placeholder="Where to? (e.g., 'Music', 'PDF')" className="w-full bg-transparent border-0 h-14 px-3 text-sm focus:outline-none focus:ring-0 text-foreground placeholder:text-muted-foreground" />
          <span className="text-[10px] text-muted-foreground font-mono bg-muted px-1.5 py-0.5 rounded border border-border">ESC</span>
        </div>
        <div className="max-h-80 overflow-y-auto p-2">
          {filtered.map((item) => (
            <button
              key={item.path}
              onMouseEnter={() => preloadRoute(item.path)}
              onTouchStart={() => preloadRoute(item.path)}
              onClick={() => { navigate(item.path); setIsOpen(false); setSearch(""); }}
              className="w-full flex items-center gap-3 px-3 py-3 hover:bg-primary/10 rounded-lg text-sm font-medium text-foreground transition-colors"
            >
              <item.icon className="h-4 w-4 text-muted-foreground" />
              {item.name}
            </button>
          ))}
          {filtered.length === 0 && <p className="p-4 text-center text-sm text-muted-foreground">No matching routes found.</p>}
        </div>
      </motion.div>
    </div>
  );
}

function TopBar() {
  const { theme, toggleTheme, selectedGoal, setGoalSelectionOpen } = useAppContext();
  const [location, setLocation] = useLocation();
  const label = PAGE_LABELS[location] || "";
  const { isActive, endTime } = useLockdown();
  const { sessionState, sessionElapsedSeconds } = useStreakContext();
  const [timeLeft, setTimeLeft] = useState("");

  useEffect(() => {
    if (!isActive || !endTime) return;
    const update = () => {
      const remain = Math.max(0, endTime - Date.now());
      const h = Math.floor(remain / 3600000);
      const m = Math.floor((remain % 3600000) / 60000);
      const s = Math.floor((remain % 60000) / 1000);
      if (h > 0) {
        setTimeLeft(`${h}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`);
      } else {
        setTimeLeft(`${m}:${s.toString().padStart(2, "0")}`);
      }
    };
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [isActive, endTime]);

  return (
    <div className="h-12 flex items-center justify-between pr-5 pl-14 md:px-5 border-b border-border/60 bg-background/80 backdrop-blur-md flex-shrink-0 z-20">
      <div className="flex items-center gap-3 min-w-0">
        <span className="text-sm font-medium text-muted-foreground truncate">{label}</span>
        {selectedGoal && (
          <motion.button
            whileHover={{ scale: 1.04, y: -1 }}
            whileTap={{ scale: 0.96 }}
            onClick={() => setGoalSelectionOpen(true)}
            className="group flex items-center gap-2 pl-2.5 pr-2 py-1 rounded-xl text-[11px] font-bold bg-gradient-to-r from-primary/15 via-violet-500/12 to-sky-500/12 hover:from-primary/22 hover:to-sky-500/20 text-foreground border border-primary/25 hover:border-primary/45 transition-all shrink-0 cursor-pointer shadow-xs"
            title="Switch study goal"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-primary shadow-[0_0_6px_hsl(var(--primary))]" />
            <span className="tracking-tight">{selectedGoal.displayName}</span>
            <span className="h-4 w-4 rounded-md bg-background/70 flex items-center justify-center text-[9px] text-primary group-hover:translate-y-0.5 transition-transform">
              ▾
            </span>
          </motion.button>
        )}
      </div>
      <div className="flex items-center gap-3">
        {sessionState !== "idle" && (
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            onClick={() => setLocation("/admin")}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border cursor-pointer transition-all shadow-xs ${
              sessionState === "running"
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20"
                : "bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-400 hover:bg-amber-500/20"
            }`}
            title="Active Study Session — Click to view in Admin Panel"
          >
            <span className="relative flex h-2 w-2">
              {sessionState === "running" && (
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              )}
              <span
                className={`relative inline-flex rounded-full h-2 w-2 ${
                  sessionState === "running" ? "bg-emerald-500" : "bg-amber-500"
                }`}
              ></span>
            </span>
            <span className="tabular-nums font-mono text-[11px]">
              {formatDigitalClock(sessionElapsedSeconds)}
            </span>
          </motion.div>
        )}

        {isActive && (
          <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-500/10 border border-red-500/30 shadow-inner">
            <Shield className="h-4 w-4 text-red-500 animate-pulse" />
            <span className="text-sm font-bold text-red-500 tabular-nums">{timeLeft}</span>
          </div>
        )}
        <motion.button
          whileTap={{ scale: 0.9 }}
          onClick={toggleTheme}
          className="h-8 w-8 rounded-full border border-border bg-card flex items-center justify-center hover:bg-accent transition-colors shadow-sm"
        >
          {theme === "dark"
            ? <Sun className="h-4 w-4 text-yellow-400" />
            : <Moon className="h-4 w-4 text-indigo-500" />}
        </motion.button>
      </div>
    </div>
  );
}

function AutoSyncWorkspace() {
  const { writeMedia, isSupported, storageMode } = useWorkspaceContext();

  useEffect(() => {
    if (!isSupported || storageMode !== "folder") return;
    const interval = setInterval(async () => {
      try {
        const backup: any = { localStorage: {}, idb: {} };
        let hasData = false;
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (
            key &&
            key !== WORKSPACE_BYPASSED_KEY &&
            key !== WORKSPACE_MODE_KEY &&
            key !== "jee_workspace_handle" &&
            (key.startsWith("jee_") || key.startsWith("pdf_anno_") || key === "theme" || key === "user" || key.startsWith("vid_"))
          ) {
            backup.localStorage[key] = localStorage.getItem(key);
            if (
              key !== "user" &&
              key !== "jee_user" &&
              key !== "jee_current_user" &&
              key !== "theme" &&
              key !== "jee_theme" &&
              key !== "jee_view_mode" &&
              key !== "jee_pdf_view_mode" &&
              key !== "jee_video_view_mode" &&
              key !== "jee_saves_view_mode"
            ) {
              hasData = true;
            }
          }
        }
        if (!hasData) return;

        const idbKeys = await idbGetAllKeys();
        for (const key of idbKeys) {
          if (key.startsWith("jee_") && !INTERNAL_IDB_KEYS.has(key)) {
            backup.idb[key] = await idbGet(key);
          }
        }
        const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
        await writeMedia("jee_workspace_metadata.json", blob);

        try {
          const savesDbStr = backup.localStorage["jee_saves_questions_v1"];
          if (savesDbStr) {
            const savesDb = typeof savesDbStr === "string" ? JSON.parse(savesDbStr) : savesDbStr;
            const readableBlob = new Blob([JSON.stringify(savesDb, null, 2)], { type: "application/json" });
            await writeMedia("SavesData_Readable.json", readableBlob);
          }
        } catch (e) {}
      } catch (e) {}
    }, 60000);
    return () => clearInterval(interval);
  }, [isSupported, storageMode, writeMedia]);

  return null;
}

function TimeTracker() {
  const [location] = useLocation();
  const { recordSectionTime } = useStreakContext();

  useEffect(() => {
    let sectionName = "Dashboard";
    if (location.startsWith("/others") || location.startsWith("/questions") || location.startsWith("/tools")) sectionName = "Others";
    else if (location.startsWith("/pdf")) sectionName = "PDF Viewer";
    else if (location.startsWith("/music")) sectionName = "Music";
    else if (location.startsWith("/video")) sectionName = "Videos";
    else if (location.startsWith("/saves")) sectionName = "Saves";
    else if (location.startsWith("/calendar")) sectionName = "Calendar";
    else if (location.startsWith("/quiz")) sectionName = "AI";
    else if (location.startsWith("/admin")) sectionName = "Admin Panel";
    else if (location.startsWith("/ambient")) sectionName = "Zen Mixer";

    // Track real-time active website time continuously whenever tab is visible
    // (no longer requires starting the manual Study Session timer!)
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        recordSectionTime(sectionName, 1);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [location, recordSectionTime]);

  return null;
}

function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const { user, isGoalSelectionOpen, selectedGoal } = useAppContext();
  const [, setLocation] = useLocation();

  useEffect(() => {
    const onNavigate = (e: Event) => {
      const route = (e as CustomEvent<{ route?: string }>).detail?.route;
      if (route) {
        setLocation(route.startsWith("/") ? route : `/${route}`);
      }
    };
    window.addEventListener(APP_NAVIGATE_EVENT, onNavigate);
    return () => window.removeEventListener(APP_NAVIGATE_EVENT, onNavigate);
  }, [setLocation]);

  if (!user) return <LoginPage />;

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <Sidebar />
      <SeasonalBackdrop />
      <FestivalOverlay />
      <main className="flex-1 flex flex-col overflow-hidden relative z-10">
        <AutoSyncWorkspace />
        <TimeTracker />
        <TopBar />
        <div className="flex-1 flex flex-col md:flex-row overflow-hidden relative">
          <CommandPalette />
          <div className="flex-1 overflow-y-auto relative">
            {children}
          </div>
        </div>
      </main>
      <MiniPlayer />
      <VideoMiniPlayer />
      <WaterGlobalOverlays />
      <TvaLockdownOverlay />
      <AnimatePresence>
        {isGoalSelectionOpen && (
          <GoalSelection canClose={selectedGoal !== null} />
        )}
      </AnimatePresence>
    </div>
  );
}

function Router() {
  return (
    <ProtectedLayout>
      <Switch>
        <Route path="/" component={HomePage} />
        <Route path="/pw" component={OthersPage} />
        <Route path="/others/pw" component={OthersPage} />
        <Route path="/others" component={OthersPage} />
        <Route path="/tools" component={OthersPage} />
        <Route path="/others/:rest*" component={OthersPage} />
        <Route path="/questions" component={QuestionsPage} />
        <Route path="/calendar" component={CalendarPage} />
        <Route path="/music" component={MusicPage} />
        <Route path="/pdf" component={PDFPage} />
        <Route path="/video" component={VideoPage} />
        <Route path="/admin" component={AdminPage} />
        <Route path="/saves" component={SavesPage} />
        <Route path="/quiz" component={QuizPage} />
        <Route path="/ambient" component={AmbientMixer} />
        <Route component={NotFound} />
      </Switch>
    </ProtectedLayout>
  );
}

export default function App() {
  const [showPreloader, setShowPreloader] = useState(true);
  const handlePreloaderFinish = useCallback(() => {
    setShowPreloader(false);
  }, []);

  useEffect(() => {
    // Ping the PHP logger when the app initially loads.
    // This triggers the server to save the visitor's IP and device info.
    fetch("./logger.php").catch(() => {});
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      {showPreloader && <Preloader onFinish={handlePreloaderFinish} />}
      <WorkspaceProvider>
        <AppProvider>
          <SeasonProvider>
          <WaterProvider>
          <ScreenTimeProvider>
          <TagsProvider>
            <MusicProvider>
              <StreakProvider>
                <VideoProvider>
                  <TooltipProvider>
                    <WouterRouter hook={useHashLocation}>
                      {/* LockdownProvider requires router context, so it sits inside WouterRouter */}
                      <LockdownProvider key="lockdown-provider">
                        <Router />
                      </LockdownProvider>
                    </WouterRouter>
                    <Toaster />
                  </TooltipProvider>
                </VideoProvider>
              </StreakProvider>
            </MusicProvider>
          </TagsProvider>
          </ScreenTimeProvider>
          </WaterProvider>
          </SeasonProvider>
        </AppProvider>
      </WorkspaceProvider>
    </QueryClientProvider>
  );
}
