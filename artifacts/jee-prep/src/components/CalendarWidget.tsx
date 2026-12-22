import { Card } from "@/components/ui/card";
import { Clock, CheckCircle2, XCircle, ArrowRight } from "lucide-react";
import { Link } from "wouter";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import { useTagsContext } from "@/context/TagsContext";
import { motion } from "framer-motion";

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

function getTodayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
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

  // Keep ALL of today's events visible (including marked done/cancelled so titles stay readable!)
  const getTodayStatus = (eventId: string): "done" | "cancel" | null => {
    const found = [...markedEvents]
      .reverse()
      .find((m) => m.eventId === eventId && new Date(m.timestamp).toISOString().slice(0, 10) === today);
    return found ? found.status : null;
  };

  const todayEvents = events
    .filter((ev) => new Date(ev.start).toISOString().slice(0, 10) === today)
    .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());

  const handleMark = (eventId: string, status: "done" | "cancel") => {
    const current = getTodayStatus(eventId);
    setMarkedEvents((prev) => {
      const filtered = prev.filter(
        (m) => !(m.eventId === eventId && new Date(m.timestamp).toISOString().slice(0, 10) === today)
      );
      if (current === status) return filtered; // clicking same icon toggles back to unmarked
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
          todayEvents.map((ev, idx) => {
            const startTime = formatTime(ev.start);
            const endTime = formatTime(ev.end);
            const dotColor = ev.tags?.includes("tag_pw") ? "#ef4444" : ev.color;
            const status = getTodayStatus(ev.id);

            return (
              <motion.div
                key={ev.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.04 }}
                className={`lab-neu-inset px-3.5 py-3 flex items-center gap-3 group hover:border-primary/35 transition-all ${
                  status === "done" ? "opacity-85" : status === "cancel" ? "opacity-65" : ""
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: status === "done" ? "#10b981" : status === "cancel" ? "#ef4444" : dotColor, boxShadow: `0 0 8px ${dotColor}66` }}
                />

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <p
                      className={`text-sm font-semibold text-foreground truncate leading-snug ${
                        status === "done" ? "text-emerald-600 dark:text-emerald-400" : status === "cancel" ? "line-through text-muted-foreground" : ""
                      }`}
                    >
                      {ev.title}
                    </p>
                    {status === "done" && (
                      <span className="shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                        Done
                      </span>
                    )}
                    {status === "cancel" && (
                      <span className="shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-500/15 text-red-500">
                        Cancelled
                      </span>
                    )}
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

                <div className={`flex items-center gap-1 transition-opacity shrink-0 ${status ? "opacity-100" : "opacity-70 sm:opacity-0 sm:group-hover:opacity-100"}`}>
                  <button
                    onClick={() => handleMark(ev.id, "done")}
                    className={`p-1.5 rounded-lg transition-colors cursor-pointer ${status === "done" ? "bg-emerald-500/20 text-emerald-500" : "hover:bg-emerald-500/15 text-emerald-500"}`}
                    title={status === "done" ? "Undo done" : "Mark done"}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => handleMark(ev.id, "cancel")}
                    className={`p-1.5 rounded-lg transition-colors cursor-pointer ${status === "cancel" ? "bg-red-500/20 text-red-500" : "hover:bg-red-500/15 text-red-500"}`}
                    title={status === "cancel" ? "Undo cancelled" : "Cancel"}
                  >
                    <XCircle className="h-4 w-4" />
                  </button>
                </div>
              </motion.div>
            );
          })
        )}
      </div>
    </Card>
  );
}
