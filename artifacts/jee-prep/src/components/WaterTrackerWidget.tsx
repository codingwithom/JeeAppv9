import React from "react";
import { motion } from "framer-motion";
import { RotateCcw } from "lucide-react";
import { useWaterContext } from "@/context/WaterContext";
import { useAppContext } from "@/context/AppContext";

export function WaterTrackerWidget() {
  const { percentage, isReminderDue, confirmDrink, resetToday } = useWaterContext();
  const { theme } = useAppContext();
  const isDark = theme === "dark";

  // SVG glass coordinates: liquid fills bottom y=118 up to top y=18
  const fillHeight = Math.max(0, Math.min(100, percentage));
  const waveY = 118 - (fillHeight / 100) * 96;

  return (
    <div className="relative flex flex-col items-center justify-center gap-1.5 mx-auto">
      <motion.button
        type="button"
        onClick={confirmDrink}
        whileHover={{ scale: 1.07, y: -3 }}
        whileTap={{ scale: 0.93 }}
        aria-label="Water glass — tap to fill"
        className="relative flex items-center justify-center cursor-pointer bg-transparent border-0 p-1 outline-none focus:outline-none select-none"
      >
      <svg
        viewBox="0 0 100 130"
        className={`w-24 h-28 sm:w-28 sm:h-32 transition-all duration-300 ${
          isReminderDue
            ? "drop-shadow-[0_0_18px_rgba(14,165,233,0.75)]"
            : "drop-shadow-[0_10px_18px_rgba(14,165,233,0.2)]"
        }`}
      >
        <defs>
          <clipPath id="water-glass-only-clip">
            <path d="M18 14 L82 14 L74 118 Q73 122 69 122 L31 122 Q27 122 26 118 Z" />
          </clipPath>
          <linearGradient id="water-only-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={percentage >= 100 ? "#34d399" : "#38bdf8"} />
            <stop offset="100%" stopColor={percentage >= 100 ? "#059669" : "#0284c7"} />
          </linearGradient>
          <linearGradient id="water-only-wave-back" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={percentage >= 100 ? "#6ee7b7" : "#7dd3fc"} stopOpacity="0.6" />
            <stop offset="100%" stopColor={percentage >= 100 ? "#10b981" : "#0369a1"} stopOpacity="0.7" />
          </linearGradient>
        </defs>

        {/* Glass interior tint */}
        <path
          d="M16 12 L84 12 L76 119 Q75 124 70 124 L30 124 Q25 124 24 119 Z"
          fill={isDark ? "rgba(255,255,255,0.06)" : "rgba(186,230,253,0.22)"}
        />

        {/* Animated Liquid */}
        <g clipPath="url(#water-glass-only-clip)">
          <motion.path
            animate={{
              d: [
                `M0 ${waveY} Q25 ${waveY - 6} 50 ${waveY} T100 ${waveY} L100 130 L0 130 Z`,
                `M0 ${waveY} Q25 ${waveY + 6} 50 ${waveY} T100 ${waveY} L100 130 L0 130 Z`,
                `M0 ${waveY} Q25 ${waveY - 6} 50 ${waveY} T100 ${waveY} L100 130 L0 130 Z`,
              ],
            }}
            transition={{ repeat: Infinity, duration: 2.8, ease: "easeInOut" }}
            fill="url(#water-only-wave-back)"
          />
          <motion.path
            animate={{
              d: [
                `M0 ${waveY + 2} Q25 ${waveY + 7} 50 ${waveY + 2} T100 ${waveY + 2} L100 130 L0 130 Z`,
                `M0 ${waveY + 2} Q25 ${waveY - 5} 50 ${waveY + 2} T100 ${waveY + 2} L100 130 L0 130 Z`,
                `M0 ${waveY + 2} Q25 ${waveY + 7} 50 ${waveY + 2} T100 ${waveY + 2} L100 130 L0 130 Z`,
              ],
            }}
            transition={{ repeat: Infinity, duration: 2.2, ease: "easeInOut" }}
            fill="url(#water-only-grad)"
          />
          {percentage > 8 &&
            [
              { cx: 36, r: 2.5, delay: 0 },
              { cx: 52, r: 3.2, delay: 0.7 },
              { cx: 64, r: 2.1, delay: 1.4 },
            ].map((b, i) => (
              <motion.circle
                key={i}
                cx={b.cx}
                r={b.r}
                fill="rgba(255,255,255,0.68)"
                initial={{ cy: 120, opacity: 0 }}
                animate={{ cy: Math.max(waveY + 4, 24), opacity: [0, 0.85, 0] }}
                transition={{ repeat: Infinity, duration: 2.5 + i * 0.4, delay: b.delay, ease: "easeOut" }}
              />
            ))}
        </g>

        {/* Glass Outline */}
        <path
          d="M16 12 L84 12 L76 119 Q75 124 70 124 L30 124 Q25 124 24 119 Z"
          fill="none"
          stroke={isDark ? "rgba(226,232,240,0.5)" : "rgba(71,85,105,0.38)"}
          strokeWidth="3"
          strokeLinejoin="round"
        />

        {/* Reflection highlight */}
        <path
          d="M25 22 L30 108"
          stroke="rgba(255,255,255,0.58)"
          strokeWidth="3"
          strokeLinecap="round"
        />

        {/* Top Rim */}
        <ellipse
          cx="50"
          cy="12"
          rx="34"
          ry="3.5"
          fill="none"
          stroke={isDark ? "rgba(226,232,240,0.45)" : "rgba(71,85,105,0.3)"}
          strokeWidth="1.5"
        />
      </svg>
      </motion.button>

      {/* Minimal Reset Glass Button */}
      <button
        type="button"
        onClick={resetToday}
        title="Reset glass"
        aria-label="Reset water glass"
        className="p-1.5 rounded-full text-muted-foreground hover:text-foreground hover:bg-muted/70 transition-colors cursor-pointer"
      >
        <RotateCcw className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
