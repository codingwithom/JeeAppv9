import React from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Droplets } from "lucide-react";
import { useWaterContext } from "@/context/WaterContext";
import { Button } from "@/components/ui/button";

function WaterSplashOverlay() {
  const { isSplashing, splashCountdown } = useWaterContext();
  if (!isSplashing) return null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.35 }}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed inset-0 z-[10100] pointer-events-auto select-none cursor-wait overflow-hidden flex items-center justify-center"
    >
      {/* Heavy solid water pour flooding the ENTIRE screen so nothing behind is visible */}
      <motion.div
        initial={{ y: "-105%" }}
        animate={{ y: ["-105%", "0%", "0%"] }}
        exit={{ y: "105%" }}
        transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
        className="absolute inset-0 bg-gradient-to-b from-sky-400 via-cyan-600 to-blue-800"
      >
        {/* Top rippling wave crest while pouring */}
        <motion.div
          animate={{ x: ["-4%", "4%", "-4%"] }}
          transition={{ repeat: Infinity, duration: 2.2, ease: "easeInOut" }}
          className="absolute inset-x-[-10%] -top-12 h-24 opacity-40"
          style={{
            background:
              "radial-gradient(ellipse at 50% 100%, rgba(255,255,255,0.65), transparent 70%)",
          }}
        />

        {/* Falling water stream streaks & rising bubbles */}
        {Array.from({ length: 18 }, (_, i) => (
          <motion.div
            key={`streak-${i}`}
            initial={{ y: -80, opacity: 0.4 }}
            animate={{ y: [0, window.innerHeight + 80], opacity: [0.45, 0.2] }}
            transition={{
              repeat: Infinity,
              duration: 1.1 + (i % 4) * 0.25,
              delay: (i % 6) * 0.12,
              ease: "linear",
            }}
            style={{ left: `${(i * 5.8 + 2) % 98}%`, width: 3 + (i % 3) * 3 }}
            className="absolute top-0 h-32 rounded-full bg-white/25"
          />
        ))}

        {Array.from({ length: 16 }, (_, i) => (
          <motion.div
            key={`bubble-${i}`}
            initial={{ y: window.innerHeight + 20, opacity: 0.6 }}
            animate={{ y: -40, opacity: [0.65, 0.45, 0] }}
            transition={{
              repeat: Infinity,
              duration: 2.4 + (i % 4) * 0.5,
              delay: (i % 5) * 0.28,
              ease: "easeOut",
            }}
            style={{ left: `${(i * 6.4 + 3) % 94}%`, width: 10 + (i % 4) * 8, height: 10 + (i % 4) * 8 }}
            className="absolute top-0 rounded-full border border-white/50 bg-white/20"
          />
        ))}
      </motion.div>

      {/* Center Message */}
      <motion.div
        initial={{ scale: 0.85, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.9, opacity: 0 }}
        transition={{ delay: 0.25, duration: 0.3 }}
        className="relative z-10 text-center px-8 py-6 rounded-3xl bg-white/15 border border-white/35 text-white shadow-2xl"
      >
        <Droplets className="w-14 h-14 mx-auto mb-2 drop-shadow-md animate-bounce" />
        <h2 className="text-2xl sm:text-3xl font-black tracking-tight drop-shadow">
          Water Overflowed!
        </h2>
        <p className="text-sm font-semibold text-white/95 mt-1">
          Clearing in <span className="font-mono font-black text-lg">{splashCountdown}s</span>
        </p>
      </motion.div>
    </motion.div>
  );
}

function WaterBlockLockOverlay() {
  const { isBlocked, percentage, consumedLiters, settings, confirmDrink } = useWaterContext();
  if (!isBlocked) return null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[10000] flex items-center justify-center p-4 bg-slate-950/55"
      style={{ backdropFilter: "blur(20px)", WebkitBackdropFilter: "blur(20px)" }}
    >
      <motion.div
        initial={{ scale: 0.92, y: 18 }}
        animate={{ scale: 1, y: 0 }}
        className="w-full max-w-md rounded-3xl border border-sky-400/40 bg-card/95 p-7 text-center shadow-2xl space-y-5"
      >
        <div className="w-16 h-16 rounded-2xl bg-sky-500/15 border border-sky-500/30 text-sky-500 flex items-center justify-center mx-auto animate-bounce">
          <Droplets className="w-8 h-8" />
        </div>

        <div className="space-y-1.5">
          <h2 className="text-2xl font-black tracking-tight text-foreground">
            Drink Water First!
          </h2>
          <p className="text-sm text-muted-foreground leading-relaxed">
            You&apos;re only at <strong className="text-sky-500">{percentage}%</strong> ({consumedLiters.toFixed(2)} / {settings.targetLiters.toFixed(1)} L) of your daily water goal — below 50%. Drink water to unlock your workspace.
          </p>
        </div>

        <div className="space-y-1.5">
          <div className="h-3 rounded-full bg-muted overflow-hidden border border-border/60">
            <div
              className="h-full rounded-full bg-gradient-to-r from-rose-500 via-amber-400 to-sky-500 transition-all duration-300"
              style={{ width: `${percentage}%` }}
            />
          </div>
          <div className="flex justify-between text-[11px] font-semibold text-muted-foreground">
            <span>0%</span>
            <span className="text-sky-500">50% unlock mark</span>
            <span>100%</span>
          </div>
        </div>

        <Button
          onClick={confirmDrink}
          size="lg"
          className="w-full rounded-2xl bg-sky-500 hover:bg-sky-600 text-white font-bold gap-2 shadow-lg"
        >
          <Droplets className="w-5 h-5" />
          Drink Water (+{settings.servingMl} mL)
        </Button>
      </motion.div>
    </motion.div>
  );
}

export function WaterGlobalOverlays() {
  return (
    <AnimatePresence>
      <WaterBlockLockOverlay key="water-block" />
      <WaterSplashOverlay key="water-splash" />
    </AnimatePresence>
  );
}
