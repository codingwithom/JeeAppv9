import { useEffect, useState } from "react";
import { KeyRound, Plus, RefreshCw, X } from "lucide-react";
import {
  DEFAULT_OPENROUTER_MODELS,
  fetchLiveFreeModels,
  loadOpenRouterKeys,
  loadPreferredModel,
  maskApiKey,
  saveOpenRouterKeys,
  savePreferredModel,
} from "@/services/openrouter";

interface ExplainerSettingsModalProps {
  open: boolean;
  onClose: () => void;
  onConfigSaved: (keys: string[], model: string) => void;
}

export default function ExplainerSettingsModal({
  open,
  onClose,
  onConfigSaved,
}: ExplainerSettingsModalProps) {
  const [keysText, setKeysText] = useState(() => loadOpenRouterKeys().join("\n"));
  const [model, setModel] = useState(() => loadPreferredModel());
  const [customModel, setCustomModel] = useState("");
  const [freeModels, setFreeModels] = useState<string[]>(DEFAULT_OPENROUTER_MODELS);
  const [syncingModels, setSyncingModels] = useState(false);

  const syncModels = async () => {
    setSyncingModels(true);
    const live = await fetchLiveFreeModels();
    setFreeModels(live);
    setSyncingModels(false);
  };

  useEffect(() => {
    if (open) void syncModels();
  }, [open]);

  if (!open) return null;

  const parsedKeys = keysText
    .split(/\r?\n/)
    .map((k) => k.trim())
    .filter(Boolean);

  const handleSave = () => {
    const finalKeys = saveOpenRouterKeys(keysText);
    const finalModel = customModel.trim() || model;
    savePreferredModel(finalModel);
    onConfigSaved(finalKeys, finalModel);
    onClose();
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-2xl bg-[#0F1110] border border-white/15 text-white p-5 sm:p-6 space-y-5 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-[18px] font-semibold tracking-tight text-white">
              OpenRouter Settings
            </h2>
            <p className="text-[11px] font-mono text-white/50">
              Multi-key rotation • Stored locally in browser localStorage
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-xl bg-white/[0.06] border border-white/10 hover:border-white/25 flex items-center justify-center cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-[12px] font-semibold inline-flex items-center gap-1.5 text-[#00FF41]">
              <KeyRound className="h-3.5 w-3.5" /> OpenRouter API Keys (one per line)
            </label>
            <span className="text-[10px] font-mono text-white/50">
              {parsedKeys.length} key{parsedKeys.length === 1 ? "" : "s"}
            </span>
          </div>
          <textarea
            rows={4}
            value={keysText}
            onChange={(e) => setKeysText(e.target.value)}
            placeholder={"sk-or-v1-...\nsk-or-v1-..."}
            className="w-full rounded-xl bg-black/60 border border-white/12 px-3 py-2.5 text-[12px] font-mono text-white placeholder:text-white/25 focus:outline-none focus:border-[#00FF41]/60"
          />
          {parsedKeys.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {parsedKeys.map((k, idx) => (
                <span
                  key={`${k}-${idx}`}
                  className="px-2 py-0.5 rounded-full bg-white/[0.05] border border-white/10 font-mono text-[10px] text-white/70"
                >
                  #{idx + 1}: {maskApiKey(k)}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-medium text-white/70">
                Primary Free Model ({freeModels.length} live)
              </label>
              <button
                type="button"
                onClick={() => void syncModels()}
                disabled={syncingModels}
                className="text-[10px] font-mono text-[#00FF41] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`h-2.5 w-2.5 ${syncingModels ? "animate-spin" : ""}`} />
                Sync
              </button>
            </div>
            <select
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="w-full rounded-xl bg-black/60 border border-white/12 px-3 py-2 text-[12px] font-mono text-white focus:outline-none focus:border-[#00FF41]/60"
            >
              {freeModels.map((m) => (
                <option key={m} value={m} className="bg-[#0F1110]">
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-white/70">Or Custom Model Slug</label>
            <input
              type="text"
              value={customModel}
              onChange={(e) => setCustomModel(e.target.value)}
              placeholder="e.g. anthropic/claude-3.5-sonnet"
              className="w-full rounded-xl bg-black/60 border border-white/12 px-3 py-2 text-[12px] font-mono text-white placeholder:text-white/25 focus:outline-none focus:border-[#00FF41]/60"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-[12px] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="px-4 py-2 rounded-xl bg-[#00FF41] text-black font-semibold text-[12px] inline-flex items-center gap-1.5 cursor-pointer hover:brightness-95"
          >
            <Plus className="h-3.5 w-3.5" /> Save Settings
          </button>
        </div>
      </div>
    </div>
  );
}
