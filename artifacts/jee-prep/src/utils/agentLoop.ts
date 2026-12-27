import { fetchOpenRouterChatWithFailover } from "./openrouter";
import type { AgentSourceItem, ResearchStep } from "./agentResearch";
import { APP_TOOL_SCHEMAS, executeAppOrBackendTool } from "./appAgentTools";

export interface AgentDevLogEntry {
  requestId: string;
  iteration: number;
  model: string;
  toolCallId?: string;
  toolName?: string;
  args?: Record<string, any>;
  startedAt: string;
  completedAt: string;
  durationMs: number;
  status: "ok" | "error" | "deduped" | "final" | "fallback";
  detail?: string;
}

export const OPENROUTER_TOOL_SCHEMAS = [
  {
    type: "function",
    function: {
      name: "verify_live_info",
      description:
        "Zero-hallucination verification engine for today's news, India/world events, NTA/JEE or government announcements, and current tech/financial updates.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Search query" },
          freshnessWindow: {
            type: "string",
            enum: ["today", "24h", "week", "latest"],
            description: "Requested freshness period",
          },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "web_search",
      description: "Search the public internet for documentation, facts, or websites.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string" },
          freshness: { type: "string", enum: ["d", "w", "m", "y"] },
          maxResults: { type: "number" },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "inspect_website",
      description: "Open a public URL and extract headings, tables, links, search forms, metadata, and main text.",
      parameters: {
        type: "object",
        properties: {
          url: { type: "string" },
        },
        required: ["url"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "discover_sitemap",
      description: "Inspect robots.txt and sitemap.xml for a domain.",
      parameters: {
        type: "object",
        properties: {
          domain: { type: "string" },
        },
        required: ["domain"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_website",
      description: "Search within a specific website/domain.",
      parameters: {
        type: "object",
        properties: {
          url: { type: "string" },
          query: { type: "string" },
        },
        required: ["url", "query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "research_public_profile",
      description: "Research a public social profile (instagram, x, youtube, github, reddit, linkedin, tiktok, twitch).",
      parameters: {
        type: "object",
        properties: {
          platform: { type: "string" },
          username: { type: "string" },
        },
        required: ["platform", "username"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "research_youtube",
      description: "Find official YouTube channels and newest video uploads.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string" },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_live_sports_data",
      description: "Retrieve live or recent sports scores and fixtures.",
      parameters: {
        type: "object",
        properties: {
          sport: { type: "string" },
          competition: { type: "string" },
          team: { type: "string" },
        },
        required: ["sport"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_academic_papers",
      description: "Search arXiv for recent scientific and academic papers.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string" },
          maxResults: { type: "number" },
        },
        required: ["query"],
      },
    },
  },
];

const ALL_TOOL_SCHEMAS = [...APP_TOOL_SCHEMAS, ...OPENROUTER_TOOL_SCHEMAS];
const VALID_TOOL_NAMES = new Set(ALL_TOOL_SCHEMAS.map((t) => t.function.name));

/**
 * Strips any leaked pseudo-tool-call text (e.g. <tool_call>SEARCH(...)</tool_call>)
 * so raw internal tool syntax is NEVER displayed to the user.
 */
export function sanitizePseudoToolText(text: string): string {
  if (!text || typeof text !== "string") return "";
  return text
    .replace(/<tool_call>[\s\S]*?<\/tool_call>/gi, "")
    .replace(/<\/?tool_call>/gi, "")
    .replace(/<function=[^>]*>[\s\S]*?<\/function>/gi, "")
    .replace(/^\s*(?:SEARCH|BROWSE|CLICK|OPEN|SCRAPE|TOOL)\s*\([^)]*\)\s*$/gim, "")
    .trim();
}

function getFavicon(uri: string): string {
  try {
    const host = new URL(uri).hostname;
    return host ? `https://www.google.com/s2/favicons?domain=${host}` : "";
  } catch {
    return "";
  }
}

export interface StructuredLoopParams {
  model: string;
  messages: any[];
  enableTools: boolean;
  enableAppTools?: boolean;
  searchCapable?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
  maxIterations?: number;
  onStep?: (step: Omit<ResearchStep, "id" | "timestamp">) => void;
  onSource?: (source: AgentSourceItem) => void;
  toolRunner?: (tool: string, args: Record<string, any>, signal?: AbortSignal) => Promise<any>;
  chatCaller?: (payload: Record<string, any>, options: { signal?: AbortSignal; timeoutMs?: number }) => Promise<any>;
}

export interface StructuredLoopResult {
  content: string;
  attachments: { url: string; type: string; name: string }[];
  citations: AgentSourceItem[];
  devLogs: AgentDevLogEntry[];
}

async function defaultToolRunner(tool: string, args: Record<string, any>, signal?: AbortSignal) {
  const res = await fetch("/api/agent/tool", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tool, args }),
    signal,
  });
  return await res.json();
}

/**
 * Executes a proper OpenRouter Chat Completions structured tool-calling loop:
 * assistant(tool_calls) -> parallel backend execution -> role="tool"(tool_call_id) -> final answer.
 */
export async function runStructuredAgentLoop(params: StructuredLoopParams): Promise<StructuredLoopResult> {
  const {
    model,
    messages,
    enableTools,
    enableAppTools = true,
    searchCapable = false,
    signal,
    timeoutMs = 30000,
    maxIterations = 6,
    onStep,
    onSource,
    toolRunner = executeAppOrBackendTool,
    chatCaller = (payload, opts) => fetchOpenRouterChatWithFailover(payload, opts),
  } = params;

  const requestId = `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const conversation = [...messages];
  const executedCallCache = new Map<string, any>();
  const devLogs: AgentDevLogEntry[] = [];
  const attachments: { url: string; type: string; name: string }[] = [];
  const citations: AgentSourceItem[] = [];
  const activeToolSchemas =
    enableTools && enableAppTools
      ? ALL_TOOL_SCHEMAS
      : enableTools
      ? OPENROUTER_TOOL_SCHEMAS
      : enableAppTools
      ? APP_TOOL_SCHEMAS
      : [];
  let toolsDisabledForModel = activeToolSchemas.length === 0;

  for (let iteration = 1; iteration <= maxIterations; iteration++) {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");

    const reqBody: Record<string, any> = {
      model,
      messages: conversation,
    };

    if (!toolsDisabledForModel) {
      reqBody.tools = activeToolSchemas;
      reqBody.tool_choice = "auto";
    }
    if (searchCapable) {
      reqBody.plugins = [{ id: "web", max_results: 5 }];
    }

    const iterStart = Date.now();
    let result: any;
    try {
      result = await chatCaller(reqBody, { signal, timeoutMs });
    } catch (err: any) {
      // If provider rejects `tools` schema on this model, retry this iteration without `tools`
      if (!toolsDisabledForModel && err?.status === 400) {
        toolsDisabledForModel = true;
        devLogs.push({
          requestId,
          iteration,
          model,
          startedAt: new Date(iterStart).toISOString(),
          completedAt: new Date().toISOString(),
          durationMs: Date.now() - iterStart,
          status: "fallback",
          detail: "Model rejected tools schema; retrying without tools.",
        });
        result = await chatCaller({ model, messages: conversation }, { signal, timeoutMs });
      } else {
        throw err;
      }
    }

    const data = result?.data;
    const choice = data?.choices?.[0];
    const messageObj = choice?.message;
    const toolCalls = Array.isArray(messageObj?.tool_calls) ? messageObj.tool_calls : [];

    if (messageObj?.images?.length) {
      for (const img of messageObj.images) {
        attachments.push({
          url: img.image_url?.url || img.url || "",
          type: "image",
          name: "Generated Image",
        });
      }
    }

    if (Array.isArray(messageObj?.citations)) {
      for (const cit of messageObj.citations) {
        const uri = cit.url || cit.uri;
        if (uri) {
          citations.push({
            uri,
            title: cit.title || uri,
            favicon: getFavicon(uri),
          });
        }
      }
    }

    // Case 1: Structured tool calls returned by OpenRouter
    if (toolCalls.length > 0 && !toolsDisabledForModel) {
      conversation.push({
        role: "assistant",
        content: messageObj?.content || null,
        tool_calls: toolCalls,
      });

      const toolResults = await Promise.all(
        toolCalls.map(async (tc: any) => {
          const toolCallId = tc?.id || `call_${Math.random().toString(36).slice(2, 8)}`;
          const toolName = tc?.function?.name || "";
          const rawArgs = tc?.function?.arguments;
          const startedAt = new Date().toISOString();
          const t0 = Date.now();

          if (!VALID_TOOL_NAMES.has(toolName)) {
            const errPayload = { ok: false, error: `Unknown tool: ${toolName}` };
            devLogs.push({
              requestId,
              iteration,
              model,
              toolCallId,
              toolName,
              startedAt,
              completedAt: new Date().toISOString(),
              durationMs: Date.now() - t0,
              status: "error",
              detail: errPayload.error,
            });
            return { toolCallId, payload: errPayload };
          }

          let parsedArgs: Record<string, any> = {};
          try {
            parsedArgs = typeof rawArgs === "string" ? JSON.parse(rawArgs || "{}") : rawArgs || {};
          } catch {
            const errPayload = { ok: false, error: "Malformed JSON arguments in tool call." };
            devLogs.push({
              requestId,
              iteration,
              model,
              toolCallId,
              toolName,
              startedAt,
              completedAt: new Date().toISOString(),
              durationMs: Date.now() - t0,
              status: "error",
              detail: errPayload.error,
            });
            return { toolCallId, payload: errPayload };
          }

          const cacheKey = `${toolName}:${JSON.stringify(parsedArgs)}`;
          if (executedCallCache.has(cacheKey)) {
            const cached = executedCallCache.get(cacheKey);
            devLogs.push({
              requestId,
              iteration,
              model,
              toolCallId,
              toolName,
              args: parsedArgs,
              startedAt,
              completedAt: new Date().toISOString(),
              durationMs: 0,
              status: "deduped",
            });
            return { toolCallId, payload: cached };
          }

          onStep?.({
            stage: toolName.replace(/_/g, " "),
            detail: `Executing ${toolName}...`,
            status: "running",
          });

          try {
            const toolRes = await toolRunner(toolName, parsedArgs, signal);
            executedCallCache.set(cacheKey, toolRes);

            // Collect any URLs returned as sources
            const d = toolRes?.data;
            if (Array.isArray(d?.verifiedClaims)) {
              d.verifiedClaims.forEach((c: any) =>
                onSource?.({
                  uri: c.url,
                  title: c.headline,
                  favicon: getFavicon(c.url),
                  snippet: c.claim,
                  retrievedAt: c.retrievedAt,
                  publishedDate: c.publishedDate,
                })
              );
            } else if (Array.isArray(d?.results)) {
              d.results.forEach((r: any) =>
                onSource?.({
                  uri: r.url,
                  title: r.title,
                  favicon: getFavicon(r.url),
                  snippet: r.snippet,
                  retrievedAt: d.retrievedAt,
                })
              );
            } else if (d?.url) {
              onSource?.({
                uri: d.url,
                title: d.title || d.url,
                favicon: getFavicon(d.url),
                snippet: d.description,
                retrievedAt: d.retrievedAt,
              });
            }

            devLogs.push({
              requestId,
              iteration,
              model,
              toolCallId,
              toolName,
              args: parsedArgs,
              startedAt,
              completedAt: new Date().toISOString(),
              durationMs: Date.now() - t0,
              status: toolRes?.ok === false ? "error" : "ok",
            });
            return { toolCallId, payload: toolRes };
          } catch (err: any) {
            if (err?.name === "AbortError" && signal?.aborted) throw err;
            const errPayload = { ok: false, error: err?.message || "Tool execution failed" };
            devLogs.push({
              requestId,
              iteration,
              model,
              toolCallId,
              toolName,
              args: parsedArgs,
              startedAt,
              completedAt: new Date().toISOString(),
              durationMs: Date.now() - t0,
              status: "error",
              detail: errPayload.error,
            });
            return { toolCallId, payload: errPayload };
          }
        })
      );

      for (const tr of toolResults) {
        conversation.push({
          role: "tool",
          tool_call_id: tr.toolCallId,
          content: JSON.stringify(tr.payload).slice(0, 14000),
        });
      }
      continue;
    }

    // Case 2: Normal assistant response — sanitize any leaked pseudo-tool syntax
    const cleanedContent = sanitizePseudoToolText(messageObj?.content || "");
    if (!cleanedContent && attachments.length === 0) {
      throw new Error(`Model ${model} returned empty or pseudo-tool-only response.`);
    }

    devLogs.push({
      requestId,
      iteration,
      model,
      startedAt: new Date(iterStart).toISOString(),
      completedAt: new Date().toISOString(),
      durationMs: Date.now() - iterStart,
      status: "final",
    });

    return {
      content: cleanedContent || "Here is your generated image.",
      attachments,
      citations,
      devLogs,
    };
  }

  throw new Error(`Model ${model} exceeded maximum tool-call iterations (${maxIterations}).`);
}
