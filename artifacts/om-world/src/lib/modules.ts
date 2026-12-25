export type ToolCategory = "all" | "media" | "files" | "productivity" | "utilities" | "connected";

export type ToolStatus = "live" | "preview" | "planned";

export interface ToolModule {
  id: string;
  name: string;
  description: string;
  category: Exclude<ToolCategory, "all">;
  status: ToolStatus;
  offlineReady: boolean;
  icon:
    | "eraser"
    | "image"
    | "video"
    | "folder"
    | "cloud"
    | "book"
    | "weather"
    | "notes"
    | "todo"
    | "key"
    | "palette"
    | "calculator"
    | "timer"
    | "pdf"
    | "mic"
    | "qr";
  accent: string;
  interactiveId?: "file-opener" | "notes" | "todos" | "password-gen" | "image-editor" | "timer" | "calculator" | "color-picker";
}

export const INITIAL_MODULES: ToolModule[] = [
  {
    id: "stude",
    name: "StudE Prep Hub",
    description: "Manage study dashboard, lectures, AI quizzes, PYQs, and streak analytics.",
    category: "connected",
    status: "preview",
    offlineReady: false,
    icon: "book",
    accent: "from-sky-500 to-blue-600",
  },
  {
    id: "cloudupload",
    name: "CloudUpload Drive",
    description: "Browse My Drive, Public Library, shared links, and LocalSend v2 transfers.",
    category: "connected",
    status: "preview",
    offlineReady: false,
    icon: "cloud",
    accent: "from-indigo-500 to-violet-600",
  },
  {
    id: "bg-remover",
    name: "Background Remover",
    description: "Smart remove.bg / Canva-style cutout for people, animals, objects & logos offline.",
    category: "media",
    status: "live",
    offlineReady: true,
    icon: "eraser",
    accent: "from-fuchsia-500 to-pink-600",
  },
  {
    id: "image-editor",
    name: "Quick Image Editor",
    description: "Adjust brightness, contrast, blur, grayscale, and export edited images offline.",
    category: "media",
    status: "live",
    offlineReady: true,
    icon: "image",
    accent: "from-cyan-500 to-teal-600",
    interactiveId: "image-editor",
  },
  {
    id: "video-editor",
    name: "Video Editor Studio",
    description: "Trim, crop, mute, merge clips, and export using WebAssembly FFmpeg.",
    category: "media",
    status: "planned",
    offlineReady: true,
    icon: "video",
    accent: "from-rose-500 to-orange-500",
  },
  {
    id: "file-opener",
    name: "Universal File Opener",
    description: "Open images, PDFs, audio, video, JSON, and text files locally without uploading.",
    category: "files",
    status: "live",
    offlineReady: true,
    icon: "folder",
    accent: "from-amber-500 to-orange-600",
    interactiveId: "file-opener",
  },
  {
    id: "pdf-toolkit",
    name: "PDF Toolkit",
    description: "Merge, split, compress, rotate, and annotate PDF documents offline.",
    category: "files",
    status: "planned",
    offlineReady: true,
    icon: "pdf",
    accent: "from-red-500 to-rose-600",
  },
  {
    id: "notes",
    name: "Quick Notes & Vault",
    description: "Auto-saved offline scratchpad for ideas, snippets, and quick drafts.",
    category: "productivity",
    status: "live",
    offlineReady: true,
    icon: "notes",
    accent: "from-emerald-500 to-green-600",
    interactiveId: "notes",
  },
  {
    id: "todos",
    name: "Daily Focus Tasks",
    description: "Simple offline task tracker to plan priorities across your day.",
    category: "productivity",
    status: "live",
    offlineReady: true,
    icon: "todo",
    accent: "from-blue-500 to-indigo-600",
    interactiveId: "todos",
  },
  {
    id: "timer",
    name: "Focus Timer",
    description: "Pomodoro & countdown timer with quick presets for deep work.",
    category: "productivity",
    status: "live",
    offlineReady: true,
    icon: "timer",
    accent: "from-violet-500 to-purple-600",
    interactiveId: "timer",
  },
  {
    id: "weather",
    name: "Weather Station",
    description: "Live forecast via Open-Meteo with automatic offline caching.",
    category: "utilities",
    status: "live",
    offlineReady: true,
    icon: "weather",
    accent: "from-sky-400 to-cyan-600",
  },
  {
    id: "password-gen",
    name: "Password Generator",
    description: "Create strong cryptographic passwords locally in your browser.",
    category: "utilities",
    status: "live",
    offlineReady: true,
    icon: "key",
    accent: "from-slate-500 to-zinc-700",
    interactiveId: "password-gen",
  },
  {
    id: "calculator",
    name: "Quick Calculator",
    description: "Fast offline expression evaluator and unit conversion scratchpad.",
    category: "utilities",
    status: "live",
    offlineReady: true,
    icon: "calculator",
    accent: "from-teal-500 to-emerald-600",
    interactiveId: "calculator",
  },
  {
    id: "color-picker",
    name: "Color & Gradient Lab",
    description: "Inspect HEX/RGB/HSL values and copy CSS snippets instantly.",
    category: "utilities",
    status: "live",
    offlineReady: true,
    icon: "palette",
    accent: "from-pink-500 to-rose-500",
    interactiveId: "color-picker",
  },
  {
    id: "voice-memo",
    name: "Voice Recorder",
    description: "Record offline voice notes and transcribe locally when ready.",
    category: "media",
    status: "planned",
    offlineReady: true,
    icon: "mic",
    accent: "from-orange-500 to-amber-500",
  },
  {
    id: "qr-studio",
    name: "QR Code Studio",
    description: "Generate and scan QR codes for links, Wi-Fi, and files offline.",
    category: "utilities",
    status: "planned",
    offlineReady: true,
    icon: "qr",
    accent: "from-indigo-500 to-sky-600",
  },
];

export const MODULE_PREFS_KEY = "om_world_hidden_modules";

export function loadHiddenModules(): string[] {
  try {
    const raw = localStorage.getItem(MODULE_PREFS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveHiddenModules(ids: string[]): void {
  try {
    localStorage.setItem(MODULE_PREFS_KEY, JSON.stringify(ids));
  } catch {
    // Ignore
  }
}
