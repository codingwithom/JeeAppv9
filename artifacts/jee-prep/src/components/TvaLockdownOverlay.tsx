import React, { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { AlertTriangle, Volume2, VolumeX } from "lucide-react";
import { useScreenTimeContext } from "@/context/ScreenTimeContext";
import { useAppContext } from "@/context/AppContext";

const HAZARD_STRIPE =
  "repeating-linear-gradient(-45deg, #c25e0a 0px, #c25e0a 26px, #0b0806 26px, #0b0806 52px)";
const BANNER_STRIPE =
  "repeating-linear-gradient(-45deg, #eab308 0px, #eab308 12px, #09090b 12px, #09090b 24px)";

/** Realistic deep industrial facility klaxon / blast horn using layered Web Audio synthesis */
function playIndustrialHorn(ctx: AudioContext) {
  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.001, now);
  master.gain.linearRampToValueAtTime(0.24, now + 0.18);
  master.gain.exponentialRampToValueAtTime(0.18, now + 1.05);
  master.gain.exponentialRampToValueAtTime(0.001, now + 1.55);

  const lowpass = ctx.createBiquadFilter();
  lowpass.type = "lowpass";
  lowpass.frequency.setValueAtTime(520, now);
  lowpass.frequency.linearRampToValueAtTime(760, now + 0.45);
  lowpass.frequency.exponentialRampToValueAtTime(360, now + 1.5);
  lowpass.Q.value = 3.2;

  // Sub-bass body + detuned brassy sawtooths for heavy TVA bunker horn feel
  const freqs = [
    { type: "sine" as OscillatorType, f0: 55, f1: 52, gain: 0.55 },
    { type: "sawtooth" as OscillatorType, f0: 110, f1: 103.8, gain: 0.28 },
    { type: "sawtooth" as OscillatorType, f0: 111.6, f1: 105.2, gain: 0.26 },
    { type: "triangle" as OscillatorType, f0: 164.8, f1: 155.5, gain: 0.2 },
  ];

  // Subtle metallic delay/reverb tail
  const delay = ctx.createDelay(0.5);
  delay.delayTime.value = 0.24;
  const feedback = ctx.createGain();
  feedback.gain.value = 0.32;
  delay.connect(feedback);
  feedback.connect(delay);
  delay.connect(ctx.destination);

  master.connect(lowpass);
  lowpass.connect(ctx.destination);
  lowpass.connect(delay);

  freqs.forEach(({ type, f0, f1, gain }) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.linearRampToValueAtTime(f1, now + 1.45);
    g.gain.value = gain;
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 1.6);
  });
}

function playHeavyDoorThud(ctx: AudioContext) {
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(92, now);
  osc.frequency.exponentialRampToValueAtTime(24, now + 0.55);
  gain.gain.setValueAtTime(0.45, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.7);
}

const DOOR_CLOSE_DURATION_SEC = 3.8;
const MESSAGE_DELAY_AFTER_CLOSE_MS = 7500; // 7.5 seconds after doors finish closing

export function TvaLockdownOverlay() {
  const { isLocked, isTestLock, dismissLockReset } = useScreenTimeContext();
  const { user } = useAppContext();
  const [soundOn, setSoundOn] = useState(true);
  const [doorsClosed, setDoorsClosed] = useState(false);
  const [showMessage, setShowMessage] = useState(false);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const getAudioCtx = () => {
    if (!audioCtxRef.current) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) audioCtxRef.current = new AC();
    }
    const ctx = audioCtxRef.current;
    if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
  };

  useEffect(() => {
    if (!isLocked) {
      setDoorsClosed(false);
      setShowMessage(false);
      return;
    }

    const closeTimer = setTimeout(() => {
      setDoorsClosed(true);
      if (soundOn) {
        try {
          const ctx = getAudioCtx();
          if (ctx) playHeavyDoorThud(ctx);
        } catch {}
      }
    }, DOOR_CLOSE_DURATION_SEC * 1000);

    const msgTimer = setTimeout(
      () => setShowMessage(true),
      DOOR_CLOSE_DURATION_SEC * 1000 + MESSAGE_DELAY_AFTER_CLOSE_MS
    );

    return () => {
      clearTimeout(closeTimer);
      clearTimeout(msgTimer);
    };
  }, [isLocked, soundOn]);

  // Deep pulsing industrial blast horn while locked
  useEffect(() => {
    if (!isLocked || !soundOn) return;
    const beep = () => {
      try {
        const ctx = getAudioCtx();
        if (ctx) playIndustrialHorn(ctx);
      } catch {}
    };
    beep();
    const interval = setInterval(beep, 2900);
    return () => clearInterval(interval);
  }, [isLocked, soundOn]);

  return (
    <AnimatePresence>
      {isLocked && (
        <motion.div
          key="tva-lockdown"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
          className="fixed inset-0 z-[10500] overflow-hidden select-none flex flex-col justify-between bg-black"
          style={{ fontFamily: "'Oswald', Impact, 'Arial Narrow', sans-serif" }}
        >
          {/* Heavy subtle film vignette & darkness */}
          <div
            className="pointer-events-none fixed inset-0 z-20"
            style={{
              background:
                "radial-gradient(ellipse at center, transparent 35%, rgba(0,0,0,0.72) 100%)",
            }}
          />

          {/* ── UPPER BLAST DOOR (Slowly closes TOP → DOWN) ─────────────── */}
          <motion.div
            initial={{ y: "-100%" }}
            animate={{ y: "0%" }}
            exit={{ y: "-100%" }}
            transition={{ duration: DOOR_CLOSE_DURATION_SEC, ease: [0.42, 0.04, 0.58, 1] }}
            className="relative w-full h-1/2 flex flex-col items-center justify-end overflow-hidden border-b-[5px] border-black"
            style={{
              background:
                "linear-gradient(180deg, #060403 0%, #100b08 55%, #180f0a 100%)",
              boxShadow: "inset 0 -40px 100px rgba(0,0,0,0.95), 0 18px 45px rgba(0,0,0,0.95)",
            }}
          >
            {/* Steel vertical brushed grain + recessed structural ribs */}
            <div
              className="pointer-events-none absolute inset-0 opacity-20"
              style={{
                backgroundImage:
                  "repeating-linear-gradient(90deg, rgba(255,255,255,0.03) 0px, rgba(255,255,255,0.03) 1px, transparent 1px, transparent 4px)",
              }}
            />
            <div className="pointer-events-none absolute inset-x-0 top-[28%] h-[3px] bg-black shadow-[0_2px_0_rgba(249,115,22,0.08)]" />
            <div className="pointer-events-none absolute inset-x-0 top-[56%] h-[3px] bg-black shadow-[0_2px_0_rgba(249,115,22,0.08)]" />
            {/* Rivet bolts */}
            <div className="pointer-events-none absolute inset-x-0 bottom-[16%] flex justify-between px-8 opacity-45">
              {Array.from({ length: 14 }, (_, i) => (
                <span
                  key={i}
                  className="w-2.5 h-2.5 rounded-full bg-[#090705] border border-orange-500/20 shadow-[inset_0_1px_1px_rgba(255,255,255,0.12)]"
                />
              ))}
            </div>

            {/* Pulsing Red / Orange Emergency Strobe Glow from center seam */}
            <motion.div
              animate={{ opacity: [0.18, 0.85, 0.22] }}
              transition={{ repeat: Infinity, duration: 1.8, ease: "easeInOut" }}
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  "radial-gradient(ellipse at 50% 100%, rgba(239,68,68,0.62), rgba(234,88,12,0.24) 38%, transparent 68%)",
              }}
            />

            {/* Top Hazard Warning Marquee Banner */}
            <div className="absolute top-0 inset-x-0 z-30 shadow-2xl">
              <div className="h-2.5 w-full" style={{ backgroundImage: BANNER_STRIPE }} />
              <div className="bg-[#5f1111] px-4 py-1.5 flex items-center justify-between text-amber-100 border-y border-black/80">
                <div className="flex-1" />
                <div
                  className="flex items-center gap-2 text-xs sm:text-sm tracking-[0.22em] uppercase font-bold"
                  style={{ fontFamily: "'Share Tech Mono', monospace" }}
                >
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 animate-pulse" />
                  <span>TIME LIMIT EXCEEDED — TVA FACILITY CLOSING</span>
                </div>
                <div className="flex-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setSoundOn((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-black/55 border border-amber-500/40 text-[10px] font-bold tracking-widest uppercase cursor-pointer hover:bg-black/80"
                    style={{ fontFamily: "'Share Tech Mono', monospace" }}
                  >
                    {soundOn ? <Volume2 className="w-3 h-3 text-amber-300" /> : <VolumeX className="w-3 h-3 text-red-400" />}
                    {soundOn ? "SOUND ON" : "SOUND OFF"}
                  </button>
                </div>
              </div>
              <div className="h-2.5 w-full" style={{ backgroundImage: BANNER_STRIPE }} />
            </div>

            {/* Engraved Blast Door Title: STUDE / LOCKED */}
            <div className="relative z-10 w-full max-w-5xl px-6 sm:px-10 pb-8 flex items-end justify-between gap-4">
              <span
                className="text-6xl sm:text-8xl md:text-9xl font-bold tracking-[0.05em] uppercase leading-none"
                style={{
                  color: "#d95b0f",
                  textShadow:
                    "0 0 38px rgba(234,88,12,0.48), 0 6px 0 #050302, 0 -1px 0 rgba(255,180,90,0.22)",
                }}
              >
                STUDE
              </span>
              <span
                className="text-6xl sm:text-8xl md:text-9xl font-bold tracking-[0.05em] uppercase leading-none"
                style={{
                  color: "#d95b0f",
                  textShadow:
                    "0 0 38px rgba(234,88,12,0.48), 0 6px 0 #050302, 0 -1px 0 rgba(255,180,90,0.22)",
                }}
              >
                LOCKED
              </span>
            </div>

            {/* Center Hazard Stripe Band */}
            <div
              className="w-full h-6 shrink-0 shadow-[0_-6px_22px_rgba(0,0,0,0.9)]"
              style={{ backgroundImage: HAZARD_STRIPE }}
            />
          </motion.div>

          {/* ── LOWER BLAST DOOR (Slowly closes BOTTOM → UP) ─────────────── */}
          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: "0%" }}
            exit={{ y: "100%" }}
            transition={{ duration: DOOR_CLOSE_DURATION_SEC, ease: [0.42, 0.04, 0.58, 1] }}
            className="relative w-full h-1/2 flex flex-col items-center justify-start overflow-hidden border-t-[5px] border-black"
            style={{
              background:
                "linear-gradient(0deg, #060403 0%, #100b08 55%, #180f0a 100%)",
              boxShadow: "inset 0 40px 100px rgba(0,0,0,0.95), 0 -18px 45px rgba(0,0,0,0.95)",
            }}
          >
            {/* Center Hazard Stripe Band */}
            <div
              className="w-full h-6 shrink-0 shadow-[0_6px_22px_rgba(0,0,0,0.9)]"
              style={{ backgroundImage: HAZARD_STRIPE }}
            />

            {/* Steel grain + structural seams */}
            <div
              className="pointer-events-none absolute inset-0 opacity-20"
              style={{
                backgroundImage:
                  "repeating-linear-gradient(90deg, rgba(255,255,255,0.03) 0px, rgba(255,255,255,0.03) 1px, transparent 1px, transparent 4px)",
              }}
            />
            <div className="pointer-events-none absolute inset-x-0 bottom-[28%] h-[3px] bg-black shadow-[0_2px_0_rgba(249,115,22,0.08)]" />
            <div className="pointer-events-none absolute inset-x-0 bottom-[56%] h-[3px] bg-black shadow-[0_2px_0_rgba(249,115,22,0.08)]" />

            {/* Rivet bolts */}
            <div className="pointer-events-none absolute inset-x-0 top-[16%] flex justify-between px-8 opacity-45">
              {Array.from({ length: 14 }, (_, i) => (
                <span
                  key={i}
                  className="w-2.5 h-2.5 rounded-full bg-[#090705] border border-orange-500/20 shadow-[inset_0_1px_1px_rgba(255,255,255,0.12)]"
                />
              ))}
            </div>

            {/* Pulsing Red / Orange Emergency Strobe Glow */}
            <motion.div
              animate={{ opacity: [0.18, 0.85, 0.22] }}
              transition={{ repeat: Infinity, duration: 1.8, ease: "easeInOut", delay: 0.25 }}
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  "radial-gradient(ellipse at 50% 0%, rgba(239,68,68,0.62), rgba(234,88,12,0.24) 38%, transparent 68%)",
              }}
            />

            {/* Engraved Blast Door Text: SECTOR 25 / CODE 11 */}
            <div className="relative z-10 w-full max-w-5xl px-6 sm:px-10 pt-8 flex items-start justify-between gap-4">
              <span
                className="text-3xl sm:text-5xl md:text-6xl tracking-[0.18em] uppercase leading-none"
                style={{
                  fontFamily: "'Share Tech Mono', monospace",
                  color: "#c26c2d",
                  textShadow: "0 0 22px rgba(234,88,12,0.4), 0 4px 0 #050302",
                }}
              >
                SECTOR 25
              </span>
              <span
                className="text-3xl sm:text-5xl md:text-6xl tracking-[0.18em] uppercase leading-none"
                style={{
                  fontFamily: "'Share Tech Mono', monospace",
                  color: "#c26c2d",
                  textShadow: "0 0 22px rgba(234,88,12,0.4), 0 4px 0 #050302",
                }}
              >
                CODE 11
              </span>
            </div>

            {/* Subtle waiting indicator after close before message */}
            {doorsClosed && !showMessage && (
              <div
                className="relative z-10 mt-10 text-xs sm:text-sm uppercase tracking-[0.28em] text-red-400/80 animate-pulse"
                style={{ fontFamily: "'Share Tech Mono', monospace" }}
              >
                SEALING TIMELINE...
              </div>
            )}

            {/* Exit button ONLY shown during Preview mode — real limit lock has NO exit until next day! */}
            {isTestLock && (
              <div className="absolute bottom-6 inset-x-0 flex justify-center z-30">
                <button
                  type="button"
                  onClick={dismissLockReset}
                  className="px-5 py-2 rounded border border-orange-500/50 bg-black/75 hover:bg-orange-950/80 text-orange-300 hover:text-orange-100 text-xs tracking-[0.22em] uppercase cursor-pointer transition-colors shadow-lg"
                  style={{ fontFamily: "'Share Tech Mono', monospace" }}
                >
                  EXIT PREVIEW
                </button>
              </div>
            )}
          </motion.div>

          {/* ── CENTER LOCKED MESSAGE (Appears 7.5s AFTER doors slam shut) ─ */}
          <AnimatePresence>
            {showMessage && (
              <motion.div
                initial={{ opacity: 0, scale: 0.88 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.92 }}
                transition={{ duration: 0.45, ease: "easeOut" }}
                className="fixed inset-0 z-30 pointer-events-none flex items-center justify-center px-6"
              >
                <div
                  className="max-w-2xl w-full rounded-xl border-2 border-orange-500/85 px-7 py-6 sm:px-10 sm:py-9 text-center"
                  style={{
                    background: "rgba(12, 6, 4, 0.96)",
                    boxShadow:
                      "0 0 80px rgba(234,88,12,0.72), 0 0 140px rgba(220,38,38,0.5), inset 0 0 28px rgba(249,115,22,0.28)",
                  }}
                >
                  <p
                    className="text-3xl sm:text-5xl font-bold uppercase tracking-[0.06em] leading-tight text-amber-400"
                    style={{
                      textShadow: "0 0 26px rgba(245,158,11,0.8), 0 4px 0 #000",
                    }}
                  >
                    {user} You Exceeds your Time limit
                  </p>
                  <p
                    className="mt-4 text-base sm:text-xl uppercase tracking-[0.16em] text-red-400 font-bold"
                    style={{
                      fontFamily: "'Share Tech Mono', monospace",
                      textShadow: "0 0 16px rgba(239,68,68,0.75)",
                    }}
                  >
                    TVA have arrive to prune Your Timeline.
                  </p>
                  {!isTestLock && (
                    <p
                      className="mt-4 text-[11px] uppercase tracking-[0.22em] text-orange-300/60"
                      style={{ fontFamily: "'Share Tech Mono', monospace" }}
                    >
                      LOCKED UNTIL NEXT DAY
                    </p>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
