import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Atom,
  Activity,
  GraduationCap,
  Landmark,
  Award,
  ArrowLeft,
  ChevronRight,
  Check,
  Sparkles,
  X,
} from "lucide-react";
import { useAppContext, SelectedGoal } from "@/context/AppContext";

interface GoalSelectionProps {
  canClose?: boolean;
}

type Step = "root" | "sub_options" | "stream_selection" | "board_selection";

interface GoalCardDef {
  id: string;
  label: string;
  subtitle: string;
  badge: string;
  icon: React.ComponentType<{ className?: string }>;
  gradient: string;
  border: string;
  glow: string;
  iconBg: string;
  iconColor: string;
  badgeStyle: string;
  hoverRing: string;
}

const GOAL_OPTIONS: GoalCardDef[] = [
  {
    id: "JEE",
    label: "IIT JEE",
    subtitle: "Main & Advanced · Physics, Chem & Maths",
    badge: "Engineering",
    icon: Atom,
    gradient:
      "from-blue-500/12 via-sky-500/6 to-transparent dark:from-blue-500/20 dark:via-sky-500/8 dark:to-transparent",
    border: "border-blue-500/25 dark:border-blue-400/25",
    glow: "hover:shadow-[0_18px_40px_-14px_rgba(59,130,246,0.4)]",
    iconBg: "bg-blue-500/15 dark:bg-blue-400/20 border-blue-500/25",
    iconColor: "text-blue-600 dark:text-blue-300",
    badgeStyle: "bg-blue-500/12 text-blue-700 dark:text-blue-300",
    hoverRing: "hover:border-blue-500/55 dark:hover:border-blue-400/60",
  },
  {
    id: "NEET",
    label: "NEET",
    subtitle: "UG Medical · Biology, Physics & Chem",
    badge: "Medical",
    icon: Activity,
    gradient:
      "from-emerald-500/12 via-teal-500/6 to-transparent dark:from-emerald-500/20 dark:via-teal-500/8 dark:to-transparent",
    border: "border-emerald-500/25 dark:border-emerald-400/25",
    glow: "hover:shadow-[0_18px_40px_-14px_rgba(16,185,129,0.4)]",
    iconBg: "bg-emerald-500/15 dark:bg-emerald-400/20 border-emerald-500/25",
    iconColor: "text-emerald-600 dark:text-emerald-300",
    badgeStyle: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
    hoverRing: "hover:border-emerald-500/55 dark:hover:border-emerald-400/60",
  },
  {
    id: "School",
    label: "SCHOOL",
    subtitle: "Classes 1–12 · All Streams & Boards",
    badge: "Academics",
    icon: GraduationCap,
    gradient:
      "from-violet-500/12 via-purple-500/6 to-transparent dark:from-violet-500/20 dark:via-purple-500/8 dark:to-transparent",
    border: "border-violet-500/25 dark:border-violet-400/25",
    glow: "hover:shadow-[0_18px_40px_-14px_rgba(139,92,246,0.4)]",
    iconBg: "bg-violet-500/15 dark:bg-violet-400/20 border-violet-500/25",
    iconColor: "text-violet-600 dark:text-violet-300",
    badgeStyle: "bg-violet-500/12 text-violet-700 dark:text-violet-300",
    hoverRing: "hover:border-violet-500/55 dark:hover:border-violet-400/60",
  },
  {
    id: "UPSC",
    label: "UPSE",
    subtitle: "Civil Services · GS, CSAT & Optional",
    badge: "Services",
    icon: Landmark,
    gradient:
      "from-amber-500/14 via-yellow-500/6 to-transparent dark:from-amber-500/22 dark:via-yellow-500/8 dark:to-transparent",
    border: "border-amber-500/25 dark:border-amber-400/25",
    glow: "hover:shadow-[0_18px_40px_-14px_rgba(245,158,11,0.42)]",
    iconBg: "bg-amber-500/15 dark:bg-amber-400/20 border-amber-500/25",
    iconColor: "text-amber-600 dark:text-amber-300",
    badgeStyle: "bg-amber-500/14 text-amber-700 dark:text-amber-300",
    hoverRing: "hover:border-amber-500/55 dark:hover:border-amber-400/60",
  },
  {
    id: "Govt Exam",
    label: "Govt Exam",
    subtitle: "SSC, Banking, Railway, Defence & GATE",
    badge: "Competitive",
    icon: Award,
    gradient:
      "from-rose-500/12 via-orange-500/6 to-transparent dark:from-rose-500/20 dark:via-orange-500/8 dark:to-transparent",
    border: "border-rose-500/25 dark:border-rose-400/25",
    glow: "hover:shadow-[0_18px_40px_-14px_rgba(244,63,94,0.4)]",
    iconBg: "bg-rose-500/15 dark:bg-rose-400/20 border-rose-500/25",
    iconColor: "text-rose-600 dark:text-rose-300",
    badgeStyle: "bg-rose-500/12 text-rose-700 dark:text-rose-300",
    hoverRing: "hover:border-rose-500/55 dark:hover:border-rose-400/60",
  },
];

const BOARDS_LIST = [
  "CBSE",
  "ICSE",
  "UP Board",
  "Bihar Board",
  "Maharashtra Board",
  "MP State Board",
  "Rajasthan State Board",
  "West Bengal Board",
  "J&K State Board",
  "Karnataka Board",
  "Gujarat Board",
  "Jharkhand State Board",
  "Odisha Board",
  "Tamil Nadu Board",
  "Assam Board",
  "Kerala Board",
  "Telangana Board",
  "Andhra Pradesh Board",
];

export function GoalSelection({ canClose = false }: GoalSelectionProps) {
  const { selectGoal, setGoalSelectionOpen, selectedGoal } = useAppContext();

  const [currentStep, setCurrentStep] = useState<Step>("root");
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedSubOption, setSelectedSubOption] = useState<string | null>(null);
  const [selectedStream, setSelectedStream] = useState<string | null>(null);
  const [history, setHistory] = useState<
    Array<{
      step: Step;
      category: string | null;
      subOption: string | null;
      stream: string | null;
    }>
  >([]);

  const navigateTo = (
    step: Step,
    category: string | null = selectedCategory,
    subOption: string | null = selectedSubOption,
    stream: string | null = selectedStream
  ) => {
    setHistory((prev) => [
      ...prev,
      {
        step: currentStep,
        category: selectedCategory,
        subOption: selectedSubOption,
        stream: selectedStream,
      },
    ]);
    setCurrentStep(step);
    setSelectedCategory(category);
    setSelectedSubOption(subOption);
    setSelectedStream(stream);
  };

  const handleBack = () => {
    if (history.length === 0) {
      if (canClose) setGoalSelectionOpen(false);
      return;
    }
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setCurrentStep(prev.step);
    setSelectedCategory(prev.category);
    setSelectedSubOption(prev.subOption);
    setSelectedStream(prev.stream);
  };

  const handleComplete = (displayName: string, path: string[], overrideCategory?: string | null) => {
    const finalCategory = overrideCategory || selectedCategory;
    if (!finalCategory) return;
    const goal: SelectedGoal = {
      category: finalCategory,
      path,
      displayName,
    };
    selectGoal(goal);
    setGoalSelectionOpen(false);
  };

  const getSubOptions = () => {
    switch (selectedCategory) {
      case "JEE":
      case "NEET":
        return ["11th", "12th", "Dropper"];
      case "Govt Exam":
        return [
          "SSC",
          "Polytechnic",
          "Defence",
          "PSC",
          "Banking",
          "Judiciary",
          "Teaching",
          "Railway",
          "Nursing Exams",
          "AE/JE",
          "ESE + GATE",
          "GATE",
        ];
      case "School":
        return Array.from({ length: 12 }, (_, i) => `Class ${i + 1}`);
      default:
        return [];
    }
  };

  const handleCategoryClick = (catId: string) => {
    if (catId === "UPSC") {
      handleComplete("UPSE", ["UPSC"], "UPSC");
      return;
    }
    navigateTo("sub_options", catId);
  };

  const handleSubOptionClick = (option: string) => {
    if (!selectedCategory) return;

    if (selectedCategory === "JEE" || selectedCategory === "NEET") {
      const label = selectedCategory === "JEE" ? "IIT JEE" : "NEET";
      handleComplete(`${label} - ${option}`, [selectedCategory, option]);
    } else if (selectedCategory === "Govt Exam") {
      handleComplete(option, [selectedCategory, option]);
    } else if (selectedCategory === "School") {
      const classNum = parseInt(option.replace("Class ", ""), 10);
      if (classNum >= 1 && classNum <= 10) {
        navigateTo("board_selection", selectedCategory, option);
      } else {
        navigateTo("stream_selection", selectedCategory, option);
      }
    }
  };

  const handleStreamClick = (stream: string) => {
    navigateTo("board_selection", selectedCategory, selectedSubOption, stream);
  };

  const handleBoardClick = (board: string) => {
    if (!selectedCategory || !selectedSubOption) return;
    const classNum = parseInt(selectedSubOption.replace("Class ", ""), 10);
    const is11or12 = classNum === 11 || classNum === 12;

    let displayClass = `${classNum}th`;
    if (classNum === 1) displayClass = "1st";
    else if (classNum === 2) displayClass = "2nd";
    else if (classNum === 3) displayClass = "3rd";

    const displayName = `${displayClass} - ${board}`;
    const path = is11or12
      ? [selectedCategory, selectedSubOption, selectedStream || "", board]
      : [selectedCategory, selectedSubOption, board];

    handleComplete(displayName, path);
  };

  const getHeaderTitle = () => {
    switch (currentStep) {
      case "root":
        return "Choose Your Goal";
      case "sub_options":
        if (selectedCategory === "School") return "Select Your Class";
        if (selectedCategory === "JEE") return "IIT JEE Target";
        return `Select ${selectedCategory} Track`;
      case "stream_selection":
        return "Select Your Stream";
      case "board_selection":
        return "Select Your Board";
    }
  };

  const getHeaderSubtitle = () => {
    switch (currentStep) {
      case "root":
        return "Pick your exam or academic focus to personalize your workspace";
      case "sub_options":
        return "Choose the stage that best matches your current preparation";
      case "stream_selection":
        return `${selectedSubOption} · Pick your core academic stream`;
      case "board_selection":
        return [selectedSubOption, selectedStream].filter(Boolean).join(" · ") + " · Choose your education board";
    }
  };

  const stepVariants = {
    initial: { opacity: 0, y: 12, scale: 0.985 },
    animate: { opacity: 1, y: 0, scale: 1 },
    exit: { opacity: 0, y: -10, scale: 0.985 },
  };
  const stepTransition = { duration: 0.22, ease: [0.22, 1, 0.36, 1] as const };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[9999] flex items-center justify-center p-4 overflow-y-auto bg-slate-950/55 dark:bg-black/75 backdrop-blur-md"
    >
      {/* Ambient decorative glow */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute top-1/4 left-1/4 h-72 w-72 rounded-full bg-blue-500/20 blur-[110px]" />
        <div className="absolute bottom-1/4 right-1/4 h-72 w-72 rounded-full bg-violet-500/20 blur-[110px]" />
      </div>

      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 18 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 14 }}
        transition={{ type: "spring", stiffness: 320, damping: 28 }}
        className="relative w-full max-w-3xl rounded-3xl border border-white/40 dark:border-white/10 bg-white/92 dark:bg-zinc-950/92 backdrop-blur-2xl shadow-[0_32px_90px_-20px_rgba(0,0,0,0.45)] overflow-hidden flex flex-col my-6 max-h-[90vh]"
      >
        {/* Top subtle gradient hairline */}
        <div className="h-1 w-full bg-gradient-to-r from-blue-500 via-violet-500 to-rose-500" />

        {/* Header */}
        <div className="relative flex items-center justify-center px-6 pt-6 pb-5 border-b border-border/60 shrink-0">
          {currentStep !== "root" && (
            <motion.button
              whileHover={{ scale: 1.08 }}
              whileTap={{ scale: 0.92 }}
              onClick={handleBack}
              className="absolute left-5 p-2.5 rounded-full bg-muted/70 hover:bg-muted text-foreground transition-colors cursor-pointer"
              aria-label="Go back"
            >
              <ArrowLeft className="h-4 w-4" />
            </motion.button>
          )}

          <div className="text-center px-10">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 mb-2 rounded-full bg-primary/10 text-primary text-[11px] font-bold uppercase tracking-wider">
              <Sparkles className="h-3 w-3" /> Study Focus
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
              {getHeaderTitle()}
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1">
              {getHeaderSubtitle()}
            </p>
          </div>

          {canClose && selectedGoal && (
            <motion.button
              whileHover={{ rotate: 90, scale: 1.08 }}
              whileTap={{ scale: 0.92 }}
              onClick={() => setGoalSelectionOpen(false)}
              className="absolute right-5 p-2 rounded-full bg-muted/70 hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </motion.button>
          )}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 sm:p-7">
          <AnimatePresence mode="wait">
            {currentStep === "root" && (
              <motion.div
                key="root-step"
                variants={stepVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                transition={stepTransition}
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4"
              >
                {GOAL_OPTIONS.map((goal, idx) => {
                  const Icon = goal.icon;
                  const isActive = selectedGoal?.category === goal.id;
                  // Balanced 3-on-top, 2-centered-on-bottom layout on desktop
                  const spanClass =
                    idx < 3 ? "lg:col-span-2" : idx === 3 ? "lg:col-span-2 lg:col-start-2" : "lg:col-span-2";

                  return (
                    <motion.button
                      key={goal.id}
                      initial={{ opacity: 0, y: 16 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: idx * 0.055, duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                      whileHover={{ y: -5, scale: 1.02 }}
                      whileTap={{ scale: 0.97 }}
                      onClick={() => handleCategoryClick(goal.id)}
                      className={`group relative ${spanClass} text-left rounded-2xl border p-5 bg-gradient-to-br ${goal.gradient} bg-card/90 ${goal.border} ${goal.hoverRing} ${goal.glow} transition-all duration-300 overflow-hidden cursor-pointer flex flex-col justify-between min-h-[148px]`}
                    >
                      {/* Shimmer sweep on hover */}
                      <div className="pointer-events-none absolute inset-0 -translate-x-full group-hover:translate-x-full transition-transform duration-700 bg-gradient-to-r from-transparent via-white/25 dark:via-white/10 to-transparent" />

                      <div className="flex items-start justify-between gap-3">
                        <div
                          className={`p-3 rounded-2xl border ${goal.iconBg} ${goal.iconColor} shadow-sm transition-transform duration-300 group-hover:scale-110 group-hover:rotate-3`}
                        >
                          <Icon className="h-6 w-6" />
                        </div>
                        <div className="flex items-center gap-1.5">
                          {isActive && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary text-primary-foreground text-[10px] font-bold shadow-sm">
                              <Check className="h-2.5 w-2.5" /> Active
                            </span>
                          )}
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${goal.badgeStyle}`}>
                            {goal.badge}
                          </span>
                        </div>
                      </div>

                      <div className="mt-5 flex items-end justify-between gap-2">
                        <div>
                          <h3 className="text-lg font-extrabold tracking-tight text-foreground leading-tight">
                            {goal.label}
                          </h3>
                          <p className="text-xs text-muted-foreground mt-1 leading-snug">
                            {goal.subtitle}
                          </p>
                        </div>
                        <ChevronRight className="h-4 w-4 text-muted-foreground/60 group-hover:text-foreground group-hover:translate-x-1 transition-all shrink-0 mb-0.5" />
                      </div>
                    </motion.button>
                  );
                })}
              </motion.div>
            )}

            {currentStep === "sub_options" && (
              <motion.div
                key="sub-options-step"
                variants={stepVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                transition={stepTransition}
                className="space-y-5"
              >
                <div className="flex items-center justify-center gap-2">
                  <span className="px-3 py-1 rounded-full bg-primary/12 text-primary text-xs font-bold">
                    {selectedCategory === "JEE" ? "IIT JEE" : selectedCategory}
                  </span>
                  <span className="text-xs text-muted-foreground">Select option to continue</span>
                </div>

                <div
                  className={`grid gap-3 ${
                    selectedCategory === "JEE" || selectedCategory === "NEET"
                      ? "grid-cols-1 sm:grid-cols-3"
                      : "grid-cols-2 sm:grid-cols-3 md:grid-cols-4"
                  }`}
                >
                  {getSubOptions().map((opt, idx) => (
                    <motion.button
                      key={opt}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: idx * 0.03 }}
                      whileHover={{ y: -2, scale: 1.02 }}
                      whileTap={{ scale: 0.96 }}
                      onClick={() => handleSubOptionClick(opt)}
                      className="p-4 rounded-2xl border border-border/80 bg-card/80 hover:bg-primary/8 hover:border-primary/45 hover:shadow-md transition-all font-bold text-sm text-center text-foreground cursor-pointer"
                    >
                      {opt}
                    </motion.button>
                  ))}
                </div>
              </motion.div>
            )}

            {currentStep === "stream_selection" && (
              <motion.div
                key="stream-step"
                variants={stepVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                transition={stepTransition}
                className="grid grid-cols-1 sm:grid-cols-3 gap-4"
              >
                {[
                  { name: "Science", desc: "PCM / PCB / CS" },
                  { name: "Commerce", desc: "Accounts, Econ, Business" },
                  { name: "Arts", desc: "History, Polity, Geo" },
                ].map((stream, idx) => (
                  <motion.button
                    key={stream.name}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: idx * 0.05 }}
                    whileHover={{ y: -3, scale: 1.02 }}
                    whileTap={{ scale: 0.96 }}
                    onClick={() => handleStreamClick(stream.name)}
                    className="p-6 rounded-2xl border border-border/80 bg-card/80 hover:bg-primary/8 hover:border-primary/45 hover:shadow-lg text-center transition-all cursor-pointer"
                  >
                    <div className="font-extrabold text-lg text-foreground">{stream.name}</div>
                    <div className="text-xs text-muted-foreground mt-1">{stream.desc}</div>
                  </motion.button>
                ))}
              </motion.div>
            )}

            {currentStep === "board_selection" && (
              <motion.div
                key="board-step"
                variants={stepVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                transition={stepTransition}
                className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3"
              >
                {BOARDS_LIST.map((board, idx) => (
                  <motion.button
                    key={board}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: idx * 0.015 }}
                    whileHover={{ y: -2, scale: 1.02 }}
                    whileTap={{ scale: 0.96 }}
                    onClick={() => handleBoardClick(board)}
                    className="p-3.5 rounded-xl border border-border/80 bg-card/80 hover:bg-primary/8 hover:border-primary/45 hover:shadow-sm text-center font-semibold text-xs sm:text-sm text-foreground transition-all cursor-pointer"
                  >
                    {board}
                  </motion.button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </motion.div>
  );
}
