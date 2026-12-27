import { useEffect, useRef, useState } from "react";
import { Cpu, Send, Settings, Square, Trash2 } from "lucide-react";
import VisualizerFrame from "@/components/VisualizerFrame";
import ExplainerSettingsModal from "@/components/ExplainerSettingsModal";
import {
  DEFAULT_OPENROUTER_MODELS,
  DEMO_VISUAL_HTML,
  extractHtmlFromResponse,
  loadOpenRouterKeys,
  loadPreferredModel,
  maskApiKey,
  streamChatWithRotation,
  type ChatMessage,
  type OpenRouterStatus,
} from "@/services/openrouter";

export default function ExplainerTestPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      content:
        "Ready! Chat with me about any topic (physics, math, algorithms, solar system, circuits) and I’ll generate and update the live interactive visual on the right in real time.",
    },
  ]);
  const [input, setInput] = useState("");
  const [liveHtml, setLiveHtml] = useState(DEMO_VISUAL_HTML);
  const [isStreaming, setIsStreaming] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [keys, setKeys] = useState<string[]>(() => loadOpenRouterKeys());
  const [model, setModel] = useState<string>(() => loadPreferredModel());
  const [activeStatus, setActiveStatus] = useState<OpenRouterStatus | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  const sendMessage = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || isStreaming) return;

    setInput("");
    setErrorMsg(null);

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: text,
    };
    const assistantId = `a-${Date.now()}`;
    const assistantMsg: ChatMessage = {
      id: assistantId,
      role: "assistant",
      content: "Thinking…",
    };

    const nextHistory = [...messages, userMsg];
    setMessages([...nextHistory, assistantMsg]);
    setIsStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const apiMessages = nextHistory
        .filter((m) => m.id !== "welcome")
        .map((m) => ({
          role: m.role,
          content: m.htmlPreview
            ? `${m.content}\n\n\`\`\`html\n${m.htmlPreview}\n\`\`\``
            : m.content,
        }));

      const { fullText, status } = await streamChatWithRotation(
        apiMessages,
        {
          keys,
          preferredModel: model,
          fallbackModels: DEFAULT_OPENROUTER_MODELS,
        },
        {
          onStatus: (st) => setActiveStatus(st),
          onToken: (partial) => {
            const parsed = extractHtmlFromResponse(partial);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      content: parsed.replyText,
                      htmlPreview: parsed.html ?? m.htmlPreview,
                    }
                  : m
              )
            );
            if (parsed.html && parsed.isCompleteHtml) {
              setLiveHtml(parsed.html);
            }
          },
        },
        controller.signal
      );

      const finalParsed = extractHtmlFromResponse(fullText);
      if (finalParsed.html) {
        setLiveHtml(finalParsed.html);
      }
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                content: finalParsed.replyText,
                htmlPreview: finalParsed.html ?? undefined,
                model: status.model,
              }
            : m
        )
      );
    } catch (err: any) {
      if (err?.name !== "AbortError") {
        setErrorMsg(err?.message || "Failed to stream response");
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId ? { ...m, content: `Error: ${err?.message || "Failed"}` } : m
          )
        );
      }
    } finally {
      abortRef.current = null;
      setIsStreaming(false);
    }
  };

  const statusPill = activeStatus
    ? `Key #${activeStatus.keyIndex}/${activeStatus.totalKeys} (${activeStatus.maskedKey}) • ${activeStatus.model}`
    : keys.length > 0
    ? `Key #1/${keys.length} (${maskApiKey(keys[0])}) • ${model}`
    : "No API Key — Click Settings";

  return (
    <div className="h-screen bg-[#0A0A0A] text-white font-sans flex flex-col overflow-hidden selection:bg-[#00FF41]/30 selection:text-[#00FF41]">
      {/* TOP BAR */}
      <header className="border-b border-white/10 bg-white/[0.03] backdrop-blur-md px-4 sm:px-6 py-3 shrink-0">
        <div className="max-w-[1600px] mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-[#00FF41]/15 border border-[#00FF41]/40 flex items-center justify-center text-[#00FF41] shrink-0">
              <Cpu className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-[15px] font-semibold tracking-tight text-white truncate">
                Realtime <span className="text-[#00FF41]">Visual AI Chat</span>
              </h1>
              <p className="text-[10px] font-mono text-white/45 truncate">{statusPill}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                abortRef.current?.abort();
                setMessages([
                  {
                    id: "welcome",
                    role: "assistant",
                    content: "Chat cleared. Tell me what visual or simulation you want next!",
                  },
                ]);
                setLiveHtml(DEMO_VISUAL_HTML);
                setErrorMsg(null);
              }}
              title="Clear Chat"
              className="h-9 px-3 rounded-xl bg-white/[0.04] border border-white/12 hover:border-white/30 text-[11px] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5 text-white/70" />
              <span className="hidden sm:inline">Clear</span>
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="h-9 px-3 rounded-xl bg-white/[0.05] border border-white/12 hover:border-[#00FF41]/50 text-[12px] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Settings className="h-3.5 w-3.5 text-[#00FF41]" />
              <span>Settings</span>
            </button>
          </div>
        </div>
      </header>

      {errorMsg && (
        <div className="bg-red-500/10 border-b border-red-500/30 px-6 py-2 text-[11px] font-mono text-red-300 flex items-center justify-between shrink-0">
          <span className="truncate">{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} className="underline ml-3 cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* SPLIT WORKSPACE: LEFT CHAT + RIGHT LIVE VISUAL */}
      <main className="flex-1 min-h-0 max-w-[1600px] w-full mx-auto p-3 sm:p-4 grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* LEFT: REALTIME CHAT */}
        <section className="lg:col-span-5 rounded-2xl bg-white/[0.04] backdrop-blur-md border border-white/10 flex flex-col min-h-[340px] overflow-hidden">
          <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
              >
                <div
                  className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed ${
                    m.role === "user"
                      ? "bg-[#00FF41] text-black font-medium"
                      : "bg-white/[0.06] border border-white/10 text-white/90"
                  }`}
                >
                  <p className="whitespace-pre-wrap">{m.content}</p>
                  {m.htmlPreview && (
                    <button
                      type="button"
                      onClick={() => setLiveHtml(m.htmlPreview!)}
                      className="mt-2 px-2.5 py-1 rounded-lg bg-black/50 border border-[#00FF41]/40 text-[#00FF41] font-mono text-[10px] cursor-pointer hover:bg-black/75"
                    >
                      Load this visual in preview
                    </button>
                  )}
                </div>
                {m.model && (
                  <span className="mt-1 px-1 font-mono text-[9px] text-white/35">{m.model}</span>
                )}
              </div>
            ))}
          </div>

          {/* Quick Prompts */}
          <div className="px-3 pb-2 flex items-center gap-1.5 overflow-x-auto">
            {[
              "Simulate a double pendulum with trail",
              "Interactive projectile motion with gravity slider",
              "Visualize bubble sort step by step",
            ].map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => void sendMessage(q)}
                disabled={isStreaming}
                className="px-2.5 py-1 rounded-full bg-white/[0.04] border border-white/10 hover:border-[#00FF41]/50 text-[10px] font-mono text-white/70 whitespace-nowrap cursor-pointer disabled:opacity-40"
              >
                {q}
              </button>
            ))}
          </div>

          {/* Chat Input */}
          <div className="p-3 border-t border-white/10 bg-black/30 flex items-center gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void sendMessage();
                }
              }}
              placeholder="Ask AI to create or modify a visual in realtime…"
              className="flex-1 rounded-xl bg-white/[0.05] border border-white/12 px-3.5 py-2.5 text-[13px] text-white placeholder:text-white/35 focus:outline-none focus:border-[#00FF41]/60"
            />
            {isStreaming ? (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                title="Stop streaming"
                className="h-10 px-3.5 rounded-xl bg-red-500/20 border border-red-500/50 text-red-300 font-semibold text-[12px] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Square className="h-3.5 w-3.5" /> Stop
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void sendMessage()}
                disabled={!input.trim()}
                className="h-10 px-4 rounded-xl bg-[#00FF41] text-black font-semibold text-[12px] inline-flex items-center gap-1.5 hover:brightness-95 disabled:opacity-40 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" /> Send
              </button>
            )}
          </div>
        </section>

        {/* RIGHT: REALTIME VISUAL PREVIEW */}
        <section className="lg:col-span-7 min-h-[420px]">
          <VisualizerFrame interactiveHtml={liveHtml} isStreaming={isStreaming} />
        </section>
      </main>

      <ExplainerSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onConfigSaved={(newKeys, newModel) => {
          setKeys(newKeys);
          setModel(newModel);
        }}
      />
    </div>
  );
}
