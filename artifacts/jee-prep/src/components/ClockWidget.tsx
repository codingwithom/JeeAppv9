import { useEffect, useState, memo } from "react";
import { Card } from "@/components/ui/card";
import { Clock } from "lucide-react";

export const ClockWidget = memo(function ClockWidget() {
  const [time, setTime] = useState<string>("");
  const [period, setPeriod] = useState<string>("");
  const [date, setDate] = useState<string>("");
  const [is24Hour, setIs24Hour] = useState(false);

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      const hours = is24Hour ? now.getHours() : now.getHours() % 12 || 12;
      const minutes = now.getMinutes().toString().padStart(2, "0");
      const seconds = now.getSeconds().toString().padStart(2, "0");
      setTime(`${hours.toString().padStart(2, "0")}:${minutes}:${seconds}`);
      setPeriod(is24Hour ? "24H" : now.getHours() >= 12 ? "PM" : "AM");
      setDate(
        now.toLocaleDateString("en-US", {
          weekday: "long",
          month: "short",
          day: "numeric",
        }),
      );
    };

    updateClock();
    const interval = setInterval(updateClock, 1000);
    return () => clearInterval(interval);
  }, [is24Hour]);

  return (
    <Card className="studio-card p-6 flex flex-col items-center justify-center min-h-80 h-full overflow-hidden">
      <div className="absolute inset-0 bg-gradient-to-br from-primary/8 via-transparent to-cyan-500/5 pointer-events-none" />
      <div className="relative z-10 flex items-center gap-2 mb-5">
        <span className="p-1.5 rounded-lg bg-primary/10 border border-primary/20">
          <Clock className="h-4 w-4 text-primary" />
        </span>
        <h2 className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
          Live Clock
        </h2>
      </div>

      <div className="relative z-10 text-center space-y-3 flex-1 flex flex-col items-center justify-center">
        <div className="flex items-baseline gap-2">
          <span className="text-5xl md:text-6xl font-mono font-extrabold text-foreground tabular-nums tracking-tight">
            {time || "00:00:00"}
          </span>
          <span className="text-xs font-bold text-primary bg-primary/10 border border-primary/20 px-2 py-0.5 rounded-md">
            {period}
          </span>
        </div>

        <p className="text-sm md:text-base font-medium text-muted-foreground">
          {date || "Loading..."}
        </p>

        <div className="inline-flex items-center p-1 rounded-xl bg-muted/70 border border-border/60 mt-4">
          <button
            onClick={() => setIs24Hour(false)}
            className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              !is24Hour
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            12H
          </button>
          <button
            onClick={() => setIs24Hour(true)}
            className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              is24Hour
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            24H
          </button>
        </div>
      </div>
    </Card>
  );
});
