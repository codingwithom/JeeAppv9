import { ChevronRight, Lock, Sparkles } from "lucide-react";

export const LIVE_OPENFILE_COUNT = 1;

/* ==================== MAIN TOOLS VIEW (BG REMOVER ONLY) ==================== */
export default function OpenFileSuite({ onOpenBgRemover }: { onOpenBgRemover: () => void }) {
  return (
    <div className="space-y-4 bx-enter">
      {/* Header */}
      <div className="bx-panel p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold text-[#111315]">Tools (1)</h2>
          <p className="text-[11px] text-[#7D8480]">
            100% local on-device AI — nothing is uploaded to any server.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold bg-[#DCFCE7] text-[#15803D]">
          <Lock className="h-3 w-3" />
          RMBG-1.4 Local Engine
        </span>
      </div>

      {/* Compact Row View — Background Remover */}
      <div className="bx-panel overflow-hidden">
        <button
          type="button"
          onClick={onOpenBgRemover}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-black/[0.03] transition-colors cursor-pointer group"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 rounded-xl bg-[#222426] text-white flex items-center justify-center shrink-0">
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[13px] font-semibold text-[#111315] truncate">
                SmartCut AI — Background Remover
              </div>
              <div className="text-[11px] text-[#7D8480] truncate">
                Remove image &amp; video backgrounds locally with BRIA RMBG-1.4, brush/smart click refine, and WebM export.
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <span className="hidden sm:inline-flex text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D]">
              Image &amp; Video
            </span>
            <span className="inline-flex items-center gap-1 rounded-lg bg-[#222426] text-white px-3 py-1.5 text-[11px] font-semibold group-hover:bg-black transition-colors">
              Open <ChevronRight className="h-3 w-3" />
            </span>
          </div>
        </button>
      </div>
    </div>
  );
}
