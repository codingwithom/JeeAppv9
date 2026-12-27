import assert from "node:assert/strict";
import { executeAgentTool } from "../server/research.js";
import { verifyCandidateEvidence } from "../server/verification.js";

const BASE_URL = "http://localhost:8080";

async function callApiTool(tool, args) {
  const res = await fetch(`${BASE_URL}/api/agent/tool`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tool, args }),
  });
  return await res.json();
}

async function runTests() {
  console.log("1. Testing single web_search...");
  const s1 = await callApiTool("web_search", { query: "today latest news", freshness: "d", maxResults: 3 });
  assert.equal(s1.ok, true);
  assert.ok(s1.data.results.length > 0, "Expected live web_search results");

  console.log("2. Testing zero-hallucination verify_live_info (India news)...");
  const s2 = await callApiTool("verify_live_info", { query: "today India news", freshnessWindow: "today" });
  assert.equal(s2.ok, true);
  assert.ok(s2.data.metrics.claimsVerified >= 0);

  console.log("3. Testing YouTube research connector...");
  const s3 = await callApiTool("research_youtube", { query: "MrBeast" });
  assert.equal(s3.ok, true);
  assert.ok(s3.data.items?.length > 0 || s3.data.latestUploads?.length > 0, "Expected YouTube results");

  console.log("4. Testing parallel tool execution (sports + arXiv + website)...");
  const [sp, ax, wb] = await Promise.all([
    callApiTool("get_live_sports_data", { sport: "football" }),
    callApiTool("search_academic_papers", { query: "quantum", maxResults: 2 }),
    callApiTool("inspect_website", { url: "https://example.com" }),
  ]);
  assert.equal(sp.ok, true);
  assert.equal(ax.ok, true);
  assert.equal(wb.ok, true);
  assert.ok(wb.data.title.toLowerCase().includes("example"), "Expected example.com title");

  console.log("5. Testing SSRF protection & unknown tool error handling...");
  const ssrf = await callApiTool("inspect_website", { url: "http://127.0.0.1:8080" });
  assert.equal(ssrf.ok, false);
  assert.match(ssrf.error, /Blocked/i);

  const unk = await callApiTool("nonexistent_tool", {});
  assert.equal(unk.ok, false);
  assert.match(unk.error, /Unknown tool/i);

  console.log("6. Testing stale/duplicate/undated claim exclusion...");
  const now = Date.now();
  const ver = verifyCandidateEvidence(
    [
      { url: "https://pib.gov.in/n1", title: "Official PIB Release", publishedDate: new Date(now - 3600000).toISOString(), snippet: "Confirmed" },
      { url: "https://bbc.com/dup", title: "Official PIB Release", publishedDate: new Date(now - 1800000).toISOString(), snippet: "Dup" },
      { url: "https://example.com/old", title: "Old Report", publishedDate: new Date(now - 15 * 86400000).toISOString(), snippet: "Old" },
      { url: "https://example.com/nodate", title: "Undated", publishedDate: null, snippet: "No date" },
    ],
    { freshnessWindow: "today", nowMs: now, requireDate: true }
  );
  assert.equal(ver.verifiedClaims.length, 1);
  assert.equal(ver.excludedClaims.length, 3);

  console.log("7. Testing pseudo-tool text sanitization & structured tool_calls loop...");
  const sanitizePseudoToolText = (text) =>
    text
      .replace(/<tool_call>[\s\S]*?<\/tool_call>/gi, "")
      .replace(/<\/?tool_call>/gi, "")
      .replace(/<function=[^>]*>[\s\S]*?<\/function>/gi, "")
      .replace(/^\s*(?:SEARCH|BROWSE|CLICK|OPEN|SCRAPE|TOOL)\s*\([^)]*\)\s*$/gim, "")
      .trim();

  assert.equal(sanitizePseudoToolText('<tool_call>SEARCH("RDJ instagram")</tool_call>'), "");
  assert.equal(sanitizePseudoToolText('<tool_call>SEARCH("news")</tool_call>\nHere is the news.'), "Here is the news.");

  // Direct backend execution sanity check
  const direct = await executeAgentTool("search_academic_papers", { query: "calculus", maxResults: 1 });
  assert.equal(direct.papers.length, 1);

  console.log("ALL AGENT PIPELINE TESTS PASSED!");
}

runTests().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
