import { Card } from "@/components/ui/card";
import { Clock, CheckCircle2, XCircle, ArrowRight } from "lucide-react";
import { Link } from "wouter";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import { useTagsContext } from "@/context/TagsContext";
import { motion, AnimatePresence } from "framer-motion";

interface CalEvent {
  id: string;
  title: string;
  description?: string;
  start: string;
  end: string;
  color: string;
  recurrence: "none" | "daily" | "weekly";
  tags?: string[];
}

function toLocalDateStr(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function getTodayStr() {
  return toLocalDateStr(new Date());
}

function formatTime(isoString: string) {
  const d = new Date(isoString);
  return d.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true });
}

interface EventStatus {
  eventId: string;
  status: "done" | "cancel";
  timestamp: number;
}

export function CalendarWidget() {
  const [events] = useLocalStorage<CalEvent[]>("jee_cal_events", []);
  const [markedEvents, setMarkedEvents] = useLocalStorage<EventStatus[]>("jee_today_marked", []);
  const { getTag } = useTagsContext();
  const today = getTodayStr();

  const getTodayStatus = (eventId: string): "done" | "cancel" | null => {
    const found = [...markedEvents]
      .reverse()
      .find((m) => m.eventId === eventId && toLocalDateStr(new Date(m.timestamp)) === today);
    return found ? found.status : null;
  };

  // Exclude events that are already ticked ("done") or discarded ("cancel") today so they finish & clear out
  const todayEvents = events
    .filter((ev) => {
      const evDate = toLocalDateStr(new Date(ev.start));
      if (evDate !== today) return false;
      const status = getTodayStatus(ev.id);
      return status !== "done" && status !== "cancel";
    })
    .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());

  const handleMark = (eventId: string, status: "done" | "cancel") => {
    setMarkedEvents((prev) => {
      const filtered = prev.filter(
        (m) => !(m.eventId === eventId && toLocalDateStr(new Date(m.timestamp)) === today)
      );
      return [...filtered, { eventId, status, timestamp: Date.now() }];
    });
  };

  return (
    <Card className="lab-neu p-5 sm:p-6 flex flex-col h-full min-h-[260px] overflow-hidden">
      {/* Minimal Header */}
      <div className="flex items-center justify-between gap-2 mb-4 pb-3 border-b border-border/50">
        <div className="flex items-center gap-2.5">
          <span className="lab-neu-inset h-8 w-8 flex items-center justify-center">
            <Clock className="h-4 w-4 text-primary" />
          </span>
          <h2 className="text-sm font-bold text-foreground tracking-tight">
            Today&apos;s Schedule
          </h2>
          {todayEvents.length > 0 && (
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-primary/10 text-primary">
              {todayEvents.length}
            </span>
          )}
        </div>
        <Link href="/calendar">
          <div className="text-xs font-semibold text-muted-foreground hover:text-primary flex items-center gap-1 cursor-pointer transition-colors px-2 py-1 rounded-lg hover:bg-muted/60">
            Calendar
            <ArrowRight className="h-3.5 w-3.5" />
          </div>
        </Link>
      </div>

      {/* Minimal Neumorphic Event List */}
      <div className="flex-1 overflow-y-auto space-y-2.5 pr-0.5">
        {todayEvents.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 text-muted-foreground h-full gap-2">
            <div className="lab-neu-inset h-11 w-11 flex items-center justify-center">
              <Clock className="h-5 w-5 text-primary/60" />
            </div>
            <p className="text-sm font-medium text-foreground/70">Clear schedule today</p>
            <Link href="/calendar">
              <span className="text-xs font-semibold text-primary hover:underline cursor-pointer">
                + Add event
              </span>
            </Link>
          </div>
        ) : (
          <AnimatePresence initial={false}>
            {todayEvents.map((ev, idx) => {
              const startTime = formatTime(ev.start);
              const endTime = formatTime(ev.end);
              const dotColor = ev.tags?.includes("tag_pw") ? "#ef4444" : ev.color;

              return (
                <motion.div
                  key={ev.id}
                  layout
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, x: 24, height: 0, marginTop: 0, paddingTop: 0, paddingBottom: 0, overflow: "hidden" }}
                  transition={{ duration: 0.22, delay: idx * 0.03 }}
                  className="lab-neu-inset px-3.5 py-3 flex items-center gap-3 group hover:border-primary/35 transition-colors"
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: dotColor, boxShadow: `0 0 8px ${dotColor}66` }}
                  />

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <p className="text-sm font-semibold text-foreground truncate leading-snug">
                        {ev.title}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 mt-0.5 text-xs text-muted-foreground">
                      <span className="tabular-nums">{startTime} – {endTime}</span>
                      {ev.tags?.slice(0, 2).map((tagId) => {
                        const tag = getTag(tagId);
                        return tag ? (
                          <span key={tagId} className="text-[11px] font-medium opacity-85" style={{ color: tag.color }}>
                            #{tag.name}
                          </span>
                        ) : null;
                      })}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 transition-opacity shrink-0 opacity-70 sm:opacity-0 sm:group-hover:opacity-100">
                    <button
                      onClick={() => handleMark(ev.id, "done")}
                      className="p-1.5 rounded-lg transition-colors cursor-pointer hover:bg-emerald-500/15 text-emerald-500"
                      title="Mark done & finish"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => handleMark(ev.id, "cancel")}
                      className="p-1.5 rounded-lg transition-colors cursor-pointer hover:bg-red-500/15 text-red-500"
                      title="Discard event"
                    >
                      <XCircle className="h-4 w-4" />
                    </button>
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        )}
      </div>
    </Card>
  );
}
