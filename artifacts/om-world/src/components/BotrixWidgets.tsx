import { useEffect, useState } from "react";
import { X } from "lucide-react";

/* 1. Signature Botrix barcode sparkline beneath KPIs */
export function BotrixSparkline({
  activeStart = 12,
  activeEnd = 24,
  total = 38,
}: {
  activeStart?: number;
  activeEnd?: number;
  total?: number;
}) {
  return (
    <div className="flex items-end gap-[2.5px] h-7 w-full mt-3 overflow-hidden" aria-hidden="true">
      {Array.from({ length: total }).map((_, i) => {
        const active = i >= activeStart && i <= activeEnd;
        const height = active
          ? 24
          : 7 + Math.round(Math.abs(Math.sin(i * 1.45)) * 7);
        return (
          <span
            key={i}
            className="bx-bar block w-[1.8px] rounded-[1px]"
            style={{
              height: `${height}px`,
              backgroundColor: active ? "#222426" : "rgba(255, 255, 255, 0.92)",
              animationDelay: `${i * 12}ms`,
            }}
          />
        );
      })}
    </div>
  );
}

/* 2. Signature Botrix semi-circular arc gauge */
export function BotrixArcGauge({
  value,
  max = 100,
  label,
  displayValue,
  colorFrom,
  colorTo,
}: {
  value: number;
  max?: number;
  label: string;
  displayValue: string;
  colorFrom: string;
  colorTo: string;
}) {
  const [animated, setAnimated] = useState(0);
  useEffect(() => {
    const id = window.setTimeout(() => setAnimated(Math.min(value / max, 1)), 90);
    return () => window.clearTimeout(id);
  }, [value, max]);

  const r = 34;
  const arcLen = Math.PI * r;
  const dashOffset = arcLen * (1 - animated);
  const gradId = `bx-gauge-${label.replace(/\s+/g, "-").toLowerCase()}`;

  return (
    <div className="flex flex-col items-center">
      <div className="relative w-[86px] h-[54px]">
        <svg viewBox="0 0 86 52" className="w-full h-full overflow-visible">
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor={colorFrom} />
              <stop offset="100%" stopColor={colorTo} />
            </linearGradient>
          </defs>
          {/* Background track */}
          <path
            d="M 9 46 A 34 34 0 0 1 77 46"
            fill="none"
            stroke="rgba(17, 19, 21, 0.08)"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          {/* Animated value arc */}
          <path
            d="M 9 46 A 34 34 0 0 1 77 46"
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeDasharray={arcLen}
            strokeDashoffset={dashOffset}
            style={{ transition: "stroke-dashoffset 0.9s cubic-bezier(0.22, 1, 0.36, 1)" }}
          />
        </svg>
        <div className="absolute inset-x-0 bottom-0 text-center">
          <div className="text-[14px] font-semibold tabular text-[#111315] leading-none">
            {displayValue}
          </div>
          <div className="text-[10px] font-medium text-[#7D8480] mt-1">{label}</div>
        </div>
      </div>
    </div>
  );
}

/* 3. Signature Botrix capsule toggle switch */
export function BotrixToggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      data-checked={checked ? "true" : "false"}
      onClick={() => onChange(!checked)}
      className="bx-toggle"
    >
      <span className="bx-toggle-bar" />
      <span className="bx-toggle-knob" />
    </button>
  );
}

/* 4. Signature Botrix smooth 3-series spline activity chart */
type RangeKey = "Daily" | "Weekly" | "Monthly";

const CHART_DATA: Record<
  RangeKey,
  {
    peak: string;
    subtitle: string;
    markerX: number;
    markerY: number;
    orange: string;
    violet: string;
    gray: string;
    labels: string[];
  }
> = {
  Daily: {
    peak: "+24,11%",
    subtitle: "Workspace Activity (Peak Hour)",
    markerX: 488,
    markerY: 70,
    orange: "M 0 185 L 70 185 C 145 185, 195 112, 285 96 C 365 82, 418 118, 488 70 C 540 34, 578 30, 660 30",
    violet: "M 0 185 L 82 185 C 175 185, 250 116, 360 100 C 448 86, 515 72, 575 94 C 612 108, 636 132, 660 156",
    gray: "M 0 118 C 85 118, 128 118, 175 148 C 232 186, 300 202, 378 168 C 460 132, 520 76, 608 76 L 660 76",
    labels: ["00:00", "04:00", "08:00", "12:00", "16:00", "20:00", "23:59"],
  },
  Weekly: {
    peak: "+18,45%",
    subtitle: "Tool Launches (Peak Day)",
    markerX: 412,
    markerY: 58,
    orange: "M 0 170 C 90 165, 145 92, 240 105 C 318 116, 355 68, 412 58 C 495 44, 560 72, 660 40",
    violet: "M 0 158 C 110 158, 170 120, 275 112 C 375 104, 465 84, 545 112 C 595 128, 630 142, 660 135",
    gray: "M 0 134 C 95 130, 150 164, 245 170 C 345 176, 435 122, 540 108 L 660 98",
    labels: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
  },
  Monthly: {
    peak: "+36,80%",
    subtitle: "Offline Sessions (30-Day Trend)",
    markerX: 520,
    markerY: 50,
    orange: "M 0 190 C 110 184, 195 148, 300 122 C 395 98, 455 64, 520 50 C 578 38, 620 42, 660 36",
    violet: "M 0 180 C 120 174, 210 132, 330 108 C 430 88, 515 96, 595 116 L 660 126",
    gray: "M 0 140 C 100 136, 175 156, 265 152 C 365 146, 450 96, 560 88 L 660 86",
    labels: ["W1", "W2", "W3", "W4", "W5", "W6", "Now"],
  },
};

export function BotrixActivityChart() {
  const [range, setRange] = useState<RangeKey>("Daily");
  const [showCallout, setShowCallout] = useState(true);
  const data = CHART_DATA[range];

  return (
    <div className="bx-panel p-5 sm:p-6 flex flex-col justify-between h-full">
      <div className="flex items-center justify-between gap-3 mb-4">
        <h2 className="text-[16px] font-semibold tracking-tight text-[#111315]">
          Workspace Activity
        </h2>
        <div className="inline-flex items-center gap-1 bg-white/55 border border-white/80 rounded-xl p-1">
          {(["Daily", "Weekly", "Monthly"] as RangeKey[]).map((key) => {
            const active = range === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setRange(key);
                  setShowCallout(true);
                }}
                className={`px-3 py-1 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                  active
                    ? "bg-[#222426] text-white shadow-sm"
                    : "text-[#5C6360] hover:text-[#111315]"
                }`}
              >
                {key}
              </button>
            );
          })}
        </div>
      </div>

      {/* Chart Area */}
      <div className="relative flex gap-3 items-stretch min-h-[220px]">
        {/* Y-Axis Labels */}
        <div className="flex flex-col justify-between text-[11px] font-medium text-[#7D8480] tabular pb-6 pr-1 select-none">
          <span>160</span>
          <span>120</span>
          <span>80</span>
          <span>40</span>
          <span>00</span>
        </div>

        {/* SVG Canvas + Hatched bands */}
        <div className="relative flex-1 flex flex-col">
          <div className="relative flex-1 min-h-[195px]">
            {/* Hatched vertical bands matching Botrix screenshot */}
            <div className="absolute inset-y-0 left-[2%] w-[24%] bx-hatch rounded-lg pointer-events-none" />
            <div className="absolute inset-y-0 left-[55%] w-[26%] bx-hatch rounded-lg pointer-events-none" />

            <svg
              key={range}
              viewBox="0 0 660 215"
              preserveAspectRatio="none"
              className="relative z-10 w-full h-full overflow-visible"
            >
              {/* Horizontal dashed gridlines */}
              {[22, 68, 114, 160, 204].map((y) => (
                <line
                  key={y}
                  x1="0"
                  y1={y}
                  x2="660"
                  y2={y}
                  stroke="rgba(17, 19, 21, 0.08)"
                  strokeDasharray="4 4"
                  strokeWidth="1"
                />
              ))}

              {/* Neutral Gray Line */}
              <path
                d={data.gray}
                fill="none"
                stroke="#B5BCB8"
                strokeWidth="1.8"
                strokeLinecap="round"
                className="bx-line-draw"
              />
              {/* Electric Violet Line */}
              <path
                d={data.violet}
                fill="none"
                stroke="#5B21F6"
                strokeWidth="2.4"
                strokeLinecap="round"
                className="bx-line-draw"
                style={{ animationDelay: "120ms" }}
              />
              {/* Amber Orange Primary Line */}
              <path
                d={data.orange}
                fill="none"
                stroke="#F08519"
                strokeWidth="2.6"
                strokeLinecap="round"
                className="bx-line-draw"
                style={{ animationDelay: "60ms" }}
              />

              {/* Active vertical orange marker line */}
              <line
                x1={data.markerX}
                y1={data.markerY}
                x2={data.markerX}
                y2="205"
                stroke="#F08519"
                strokeWidth="1.8"
                opacity="0.9"
              />
              <circle
                cx={data.markerX}
                cy={data.markerY}
                r="6.5"
                fill="#F08519"
                stroke="#FFFFFF"
                strokeWidth="2"
              />
            </svg>

            {/* Floating Peak Callout Card */}
            {showCallout && (
              <div
                className="bx-tooltip absolute z-20 px-4 py-3 min-w-[170px] top-[20%] left-[38%] sm:left-[44%] bx-enter"
              >
                <button
                  type="button"
                  onClick={() => setShowCallout(false)}
                  aria-label="Close callout"
                  className="absolute top-2.5 right-2.5 text-[#7D8480] hover:text-[#111315] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
                <div className="text-[22px] font-semibold tracking-tight tabular text-[#111315] leading-tight">
                  {data.peak}
                </div>
                <div className="text-[11px] font-medium text-[#5C6360] mt-1">
                  {data.subtitle}
                </div>
              </div>
            )}
          </div>

          {/* X-Axis Labels */}
          <div className="flex justify-between text-[11px] font-medium text-[#7D8480] tabular pt-2.5 select-none">
            {data.labels.map((lbl) => (
              <span key={lbl}>{lbl}</span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
