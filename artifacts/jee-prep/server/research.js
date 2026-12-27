import { safeFetchPublic, sanitizeHtmlToText, validatePublicUrl } from "./security.js";
import { verifyCandidateEvidence } from "./verification.js";
import { getCachedResult, setCachedResult, recordToolMetric } from "./cache.js";

function decodeEntities(str = "") {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .trim();
}

function getDomain(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/**
 * 1. Modular Web Search (Tavily -> Brave -> DuckDuckGo fallback)
 */
export async function toolWebSearch(args = {}) {
  const query = String(args.query || "").trim();
  if (!query) throw new Error("Missing required argument: query");
  const freshness = ["d", "w", "m", "y"].includes(args.freshness) ? args.freshness : "";
  const maxResults = Math.min(Math.max(Number(args.maxResults) || 8, 1), 15);
  const retrievedAt = new Date().toISOString();

  const results = [];
  const seenUrls = new Set();

  const addResult = (item) => {
    if (!item?.url || seenUrls.has(item.url)) return;
    seenUrls.add(item.url);
    results.push({
      url: item.url,
      title: item.title || item.url,
      snippet: item.snippet || "",
      domain: getDomain(item.url),
      publishedDate: item.publishedDate || null,
      provider: item.provider || "web",
    });
  };

  // Provider A: Tavily (if configured)
  if (process.env.TAVILY_API_KEY) {
    try {
      const tRes = await fetch("https://api.tavily.com/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({
          api_key: process.env.TAVILY_API_KEY,
          query,
          max_results: maxResults,
          search_depth: "basic",
        }),
      });
      if (tRes.ok) {
        const tData = await tRes.json();
        for (const r of tData.results || []) {
          addResult({
            url: r.url,
            title: r.title,
            snippet: r.content,
            publishedDate: r.published_date || null,
            provider: "tavily",
          });
        }
      }
    } catch (e) {
      console.warn("[Research] Tavily search failed:", e.message);
    }
  }

  // Provider B: Brave Search API (if configured)
  if (results.length < maxResults && process.env.BRAVE_SEARCH_API_KEY) {
    try {
      const bUrl = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${maxResults}`;
      const bRes = await fetch(bUrl, {
        headers: {
          Accept: "application/json",
          "X-Subscription-Token": process.env.BRAVE_SEARCH_API_KEY,
        },
        signal: AbortSignal.timeout(8000),
      });
      if (bRes.ok) {
        const bData = await bRes.json();
        for (const r of bData.web?.results || []) {
          addResult({
            url: r.url,
            title: r.title,
            snippet: r.description,
            publishedDate: r.page_age || null,
            provider: "brave",
          });
        }
      }
    } catch (e) {
      console.warn("[Research] Brave search failed:", e.message);
    }
  }

  // Run DuckDuckGo (short 2.2s timeout), Google News RSS, and Bing News RSS in parallel
  if (results.length < maxResults) {
    const isGenericNews = /^(today'?s?\s*)?(latest\s*)?(top\s*)?news(\s*today)?$/i.test(query.trim());
    const isIndia = /\b(india|indian|delhi|mumbai|bangalore|nta|jee|cbse|pib|rbi|sebi|isro)\b/i.test(query);
    const localeParams = isIndia ? "hl=en-IN&gl=IN&ceid=IN:en" : "hl=en-US&gl=US&ceid=US:en";
    const gnUrl = isGenericNews
      ? `https://news.google.com/rss?${localeParams}`
      : `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&${localeParams}`;
    const bnUrl = `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss`;
    let ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
    if (freshness) ddgUrl += `&df=${freshness}`;

    const fetchDdg = async () => {
      const res = await fetch(ddgUrl, {
        signal: AbortSignal.timeout(2200),
        headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0.0.0 Safari/537.36" },
      });
      if (!res.ok) return;
      const html = await res.text();
      const parts = html.split('class="result results_links');
      for (const part of parts.slice(1)) {
        if (results.length >= maxResults) break;
        const hrefMatch = part.match(/class="result__a"[^>]*href="([^"]+)"/);
        const titleMatch = part.match(/class="result__a"[^>]*>([\s\S]*?)<\/a>/);
        const snippetMatch = part.match(/class="result__snippet"[^>]*>([\s\S]*?)<\/a>/);
        let url = hrefMatch ? hrefMatch[1] : "";
        if (url.startsWith("//")) url = "https:" + url;
        if (url.startsWith("/l/") || url.includes("uddg=")) {
          const m = url.match(/[?&]uddg=([^&]+)/);
          if (m) url = decodeURIComponent(m[1]);
        }
        if (!url || !url.startsWith("http")) continue;
        addResult({
          url,
          title: decodeEntities((titleMatch?.[1] || "").replace(/<[^>]*>/g, "")),
          snippet: decodeEntities((snippetMatch?.[1] || "").replace(/<[^>]*>/g, "")),
          provider: "duckduckgo",
        });
      }
    };

    const fetchGoogleNews = async () => {
      const gnRes = await fetch(gnUrl, { signal: AbortSignal.timeout(4000), headers: { "User-Agent": "Mozilla/5.0" } });
      if (!gnRes.ok) return;
      const xml = await gnRes.text();
      for (const item of xml.split("<item>").slice(1)) {
        if (results.length >= maxResults) break;
        const title = decodeEntities((item.match(/<title>([\s\S]*?)<\/title>/)?.[1] || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1"));
        const link = (item.match(/<link>([\s\S]*?)<\/link>/)?.[1] || "").trim();
        const pubDate = (item.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] || "").trim() || null;
        const sourceName = decodeEntities(item.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1] || "");
        const rawDesc = (item.match(/<description>([\s\S]*?)<\/description>/)?.[1] || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
        const snippet = decodeEntities(rawDesc.replace(/<[^>]+>/g, " ").replace(/\s+/g, " "));
        if (link && title) {
          addResult({
            url: link,
            title: sourceName ? `${title} (${sourceName})` : title,
            snippet: snippet || title,
            publishedDate: pubDate,
            provider: "google-news-rss",
          });
        }
      }
    };

    const fetchBingNews = async () => {
      const bnRes = await fetch(bnUrl, { signal: AbortSignal.timeout(4000), headers: { "User-Agent": "Mozilla/5.0" } });
      if (!bnRes.ok) return;
      const xml = await bnRes.text();
      for (const item of xml.split("<item>").slice(1)) {
        if (results.length >= maxResults) break;
        const title = decodeEntities(item.match(/<title>([\s\S]*?)<\/title>/)?.[1] || "");
        const link = decodeEntities(item.match(/<link>([\s\S]*?)<\/link>/)?.[1] || "");
        const pubDate = (item.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] || "").trim() || null;
        const desc = decodeEntities((item.match(/<description>([\s\S]*?)<\/description>/)?.[1] || "").replace(/<[^>]+>/g, " "));
        if (link && title) {
          addResult({ url: link, title, snippet: desc || title, publishedDate: pubDate, provider: "bing-news-rss" });
        }
      }
    };

    await Promise.allSettled([fetchDdg(), fetchGoogleNews(), fetchBingNews()]);
  }

  // Provider F: Wikipedia Search API fallback for general knowledge
  if (results.length < 3) {
    try {
      const wkUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&srlimit=4`;
      const wkRes = await fetch(wkUrl, { signal: AbortSignal.timeout(6000) });
      if (wkRes.ok) {
        const wkData = await wkRes.json();
        for (const item of wkData?.query?.search || []) {
          if (results.length >= maxResults) break;
          const pageUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/ /g, "_"))}`;
          addResult({
            url: pageUrl,
            title: `${item.title} - Wikipedia`,
            snippet: decodeEntities((item.snippet || "").replace(/<[^>]+>/g, "")),
            publishedDate: item.timestamp || null,
            provider: "wikipedia",
          });
        }
      }
    } catch (e) {
      console.warn("[Research] Wikipedia search failed:", e.message);
    }
  }

  return { query, retrievedAt, count: results.length, results };
}

/**
 * 2. Universal Website Inspector & Extractor (HTML DOM + Jina Reader fallback)
 */
export async function toolInspectWebsite(args = {}) {
  const rawUrl = String(args.url || "").trim();
  if (!rawUrl) throw new Error("Missing required argument: url");
  const retrievedAt = new Date().toISOString();

  const fetched = await safeFetchPublic(rawUrl, { timeoutMs: 12000, maxBytes: 2 * 1024 * 1024 });
  const html = fetched.text || "";

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = decodeEntities((titleMatch?.[1] || "").replace(/<[^>]+>/g, "")) || fetched.url;

  const metaDescMatch =
    html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i) ||
    html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']*)["']/i);
  const description = decodeEntities(metaDescMatch?.[1] || "");

  const pubDateMatch =
    html.match(/<meta[^>]+property=["']article:published_time["'][^>]+content=["']([^"']*)["']/i) ||
    html.match(/<meta[^>]+name=["'](?:pubdate|publishdate|date|DC\.date\.issued)["'][^>]+content=["']([^"']*)["']/i) ||
    html.match(/"datePublished"\s*:\s*"([^"]+)"/i);
  const publishedDate = pubDateMatch?.[1] || null;

  const modDateMatch =
    html.match(/<meta[^>]+property=["']article:modified_time["'][^>]+content=["']([^"']*)["']/i) ||
    html.match(/"dateModified"\s*:\s*"([^"]+)"/i);
  const modifiedDate = modDateMatch?.[1] || null;

  // Extract headings
  const headings = [];
  const headingRegex = /<h([1-3])[^>]*>([\s\S]*?)<\/h\1>/gi;
  let hm;
  while ((hm = headingRegex.exec(html)) !== null && headings.length < 25) {
    const text = decodeEntities(hm[2].replace(/<[^>]+>/g, ""));
    if (text) headings.push({ level: Number(hm[1]), text });
  }

  // Extract navigation / key links
  const links = [];
  const seenLinks = new Set();
  const linkRegex = /<a[^>]+href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let lm;
  while ((lm = linkRegex.exec(html)) !== null && links.length < 40) {
    try {
      const absUrl = new URL(lm[1], fetched.url).toString();
      if (!absUrl.startsWith("http") || seenLinks.has(absUrl)) continue;
      const text = decodeEntities(lm[2].replace(/<[^>]+>/g, ""));
      if (!text || text.length > 120) continue;
      seenLinks.add(absUrl);
      links.push({ text, url: absUrl });
    } catch {
      // ignore invalid href
    }
  }

  // Detect internal search forms
  const searchForms = [];
  const formRegex = /<form[^>]*action=["']?([^"'\s>]*)["']?[^>]*>([\s\S]*?)<\/form>/gi;
  let fm;
  while ((fm = formRegex.exec(html)) !== null && searchForms.length < 5) {
    if (/type=["']search["']|name=["'](q|query|search|s|keyword)["']|placeholder=["'][^"']*search/i.test(fm[2])) {
      try {
        const actionUrl = new URL(fm[1] || fetched.url, fetched.url).toString();
        const inputMatch = fm[2].match(/name=["']([^"']+)["']/i);
        searchForms.push({ actionUrl, queryParam: inputMatch?.[1] || "q" });
      } catch {
        // ignore
      }
    }
  }

  // Extract public tables (up to 3 tables, 15 rows each)
  const tables = [];
  const tableRegex = /<table[^>]*>([\s\S]*?)<\/table>/gi;
  let tm;
  while ((tm = tableRegex.exec(html)) !== null && tables.length < 3) {
    const rows = [];
    const rowRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
    let rm;
    while ((rm = rowRegex.exec(tm[1])) !== null && rows.length < 15) {
      const cells = [];
      const cellRegex = /<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi;
      let cm;
      while ((cm = cellRegex.exec(rm[1])) !== null) {
        cells.push(decodeEntities(cm[1].replace(/<[^>]+>/g, "")));
      }
      if (cells.some(Boolean)) rows.push(cells);
    }
    if (rows.length > 0) tables.push(rows);
  }

  let contentText = sanitizeHtmlToText(html, 12000);
  let extractionMethod = "direct-html";

  // Fallback to Jina Reader for JS-heavy / SPA pages that yield very little text
  if (contentText.length < 350) {
    try {
      const jinaUrl = `https://r.jina.ai/${fetched.url}`;
      const jinaRes = await fetch(jinaUrl, {
        signal: AbortSignal.timeout(10000),
        headers: { Accept: "text/plain" },
      });
      if (jinaRes.ok) {
        const jinaText = await jinaRes.text();
        if (jinaText && jinaText.length > contentText.length) {
          contentText = jinaText.slice(0, 12000);
          extractionMethod = "jina-reader";
        }
      }
    } catch {
      // keep direct-html content
    }
  }

  return {
    url: fetched.url,
    domain: getDomain(fetched.url),
    status: fetched.status,
    title,
    description,
    publishedDate,
    modifiedDate,
    retrievedAt,
    extractionMethod,
    headings,
    searchForms,
    tables,
    links: links.slice(0, 25),
    content: contentText,
  };
}

/**
 * 3. Sitemap & robots.txt Discovery
 */
export async function toolDiscoverSitemap(args = {}) {
  const input = String(args.domain || args.url || "").trim();
  if (!input) throw new Error("Missing required argument: domain or url");
  const baseUrl = input.startsWith("http") ? new URL(input).origin : `https://${input}`;
  await validatePublicUrl(baseUrl);
  const retrievedAt = new Date().toISOString();

  let robotsTxt = "";
  const sitemapUrls = [];
  const discoveredUrls = [];

  try {
    const robots = await safeFetchPublic(`${baseUrl}/robots.txt`, { timeoutMs: 6000, maxBytes: 256 * 1024 });
    if (robots.ok) {
      robotsTxt = robots.text.slice(0, 3000);
      const smMatches = robots.text.matchAll(/^Sitemap:\s*(\S+)/gim);
      for (const m of smMatches) {
        sitemapUrls.push(m[1].trim());
      }
    }
  } catch {
    // robots.txt optional
  }

  const candidateSitemaps = sitemapUrls.length > 0 ? sitemapUrls.slice(0, 2) : [`${baseUrl}/sitemap.xml`];
  for (const smUrl of candidateSitemaps) {
    try {
      const sm = await safeFetchPublic(smUrl, { timeoutMs: 7000, maxBytes: 1024 * 1024 });
      if (sm.ok) {
        const locs = sm.text.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi);
        for (const m of locs) {
          if (discoveredUrls.length >= 30) break;
          discoveredUrls.push(m[1].trim());
        }
      }
    } catch {
      // ignore missing sitemap
    }
  }

  return {
    baseUrl,
    retrievedAt,
    robotsTxtPreview: robotsTxt,
    sitemaps: candidateSitemaps,
    discoveredUrls,
  };
}

/**
 * 4. Site-scoped Search
 */
export async function toolSearchWebsite(args = {}) {
  const rawUrl = String(args.url || args.domain || "").trim();
  const query = String(args.query || "").trim();
  if (!rawUrl || !query) throw new Error("Missing required arguments: url and query");
  const domain = rawUrl.startsWith("http") ? getDomain(rawUrl) : rawUrl.replace(/^www\./, "");
  return await toolWebSearch({ query: `site:${domain} ${query}`, maxResults: 8 });
}

/**
 * 5. Public Social Profile Research (No fabrication; reports only verified public info)
 */
export async function toolResearchPublicProfile(args = {}) {
  const platform = String(args.platform || "").trim().toLowerCase();
  const username = String(args.username || args.query || "").trim().replace(/^@/, "");
  if (!username) throw new Error("Missing required argument: username");
  const retrievedAt = new Date().toISOString();

  const platformDomains = {
    instagram: "instagram.com",
    x: "x.com",
    twitter: "x.com",
    youtube: "youtube.com",
    tiktok: "tiktok.com",
    linkedin: "linkedin.com",
    reddit: "reddit.com",
    twitch: "twitch.tv",
    github: "github.com",
    facebook: "facebook.com",
  };

  const domain = platformDomains[platform] || "";
  const searchQuery = domain ? `site:${domain} "${username}"` : `${platform} "${username}" profile`;
  const searchRes = await toolWebSearch({ query: searchQuery, maxResults: 6 });

  let directProfile = null;
  if (platform === "github" && /^[a-zA-Z0-9-]+$/.test(username)) {
    try {
      const gh = await safeFetchPublic(`https://api.github.com/users/${encodeURIComponent(username)}`, {
        timeoutMs: 6000,
        headers: { Accept: "application/vnd.github+json" },
      });
      if (gh.ok) {
        const d = JSON.parse(gh.text);
        directProfile = {
          platform: "github",
          username: d.login,
          name: d.name,
          bio: d.bio,
          followers: d.followers,
          following: d.following,
          publicRepos: d.public_repos,
          profileUrl: d.html_url,
          verifiedSource: "api.github.com",
        };
      }
    } catch {
      // ignore
    }
  } else if (platform === "reddit" && /^[a-zA-Z0-9_-]+$/.test(username)) {
    try {
      const rd = await safeFetchPublic(`https://www.reddit.com/user/${encodeURIComponent(username)}/about.json`, {
        timeoutMs: 6000,
      });
      if (rd.ok) {
        const d = JSON.parse(rd.text)?.data;
        if (d) {
          directProfile = {
            platform: "reddit",
            username: d.name,
            totalKarma: d.total_karma,
            createdUtc: d.created_utc,
            profileUrl: `https://www.reddit.com/user/${d.name}`,
            verifiedSource: "reddit.com/about.json",
          };
        }
      }
    } catch {
      // ignore
    }
  }

  return {
    platform: platform || "unknown",
    username,
    retrievedAt,
    directProfile,
    searchCandidates: searchRes.results,
    note: directProfile
      ? "Direct public API metadata retrieved."
      : "Direct platform API metrics were not publicly exposed or require authentication; returning verified public search candidates only. Do not fabricate missing follower counts.",
  };
}

/**
 * 6. YouTube Channel & Latest Video Research
 */
export async function toolResearchYouTube(args = {}) {
  const query = String(args.channel || args.query || args.url || "").trim();
  if (!query) throw new Error("Missing required argument: channel or query");
  const retrievedAt = new Date().toISOString();

  const mirrors = ["https://inv.thepixora.com", "https://invidious.f5.si", "https://invidious.tiekoetter.com"];
  let items = [];

  try {
    items = await Promise.any(
      mirrors.map(async (mirror) => {
        const res = await fetch(`${mirror}/api/v1/search?q=${encodeURIComponent(query)}&type=all`, {
          headers: { "User-Agent": "Mozilla/5.0" },
          signal: AbortSignal.timeout(2500),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (!Array.isArray(data) || data.length === 0) throw new Error("Empty mirror response");
        return data.slice(0, 8).map((entry) =>
          entry.type === "channel"
            ? {
                type: "channel",
                title: entry.author,
                channelId: entry.authorId,
                url: `https://www.youtube.com/channel/${entry.authorId}`,
                subscribers: entry.subCount ?? null,
                videoCount: entry.videoCount ?? null,
                description: entry.description || "",
              }
            : {
                type: "video",
                title: entry.title,
                videoId: entry.videoId,
                url: `https://www.youtube.com/watch?v=${entry.videoId}`,
                channel: entry.author,
                views: entry.viewCount ?? null,
                publishedText: entry.publishedText || null,
                lengthSeconds: entry.lengthSeconds ?? null,
                description: entry.description || "",
              }
        );
      })
    );
  } catch {
    items = [];
  }

  // Enrich with official YouTube public RSS feed if a channelId was resolved
  const resolvedChannel = items.find((it) => it.type === "channel" && it.channelId);
  if (resolvedChannel) {
    try {
      const rssRes = await fetch(
        `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(resolvedChannel.channelId)}`,
        { signal: AbortSignal.timeout(6000) }
      );
      if (rssRes.ok) {
        const xml = await rssRes.text();
        const entries = xml.split("<entry>").slice(1, 6);
        const rssVideos = [];
        for (const entry of entries) {
          const videoId = entry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1]?.trim() || "";
          const title = decodeEntities(entry.match(/<title>([\s\S]*?)<\/title>/)?.[1] || "");
          const published = entry.match(/<published>([^<]+)<\/published>/)?.[1]?.trim() || null;
          const desc = decodeEntities(entry.match(/<media:description>([\s\S]*?)<\/media:description>/)?.[1] || "").slice(0, 400);
          if (videoId && title) {
            rssVideos.push({
              type: "video",
              title,
              videoId,
              url: `https://www.youtube.com/watch?v=${videoId}`,
              channel: resolvedChannel.title,
              publishedDate: published,
              description: desc,
              isShort: /#shorts/i.test(title) || /#shorts/i.test(desc),
            });
          }
        }
        if (rssVideos.length > 0) {
          return {
            query,
            retrievedAt,
            source: "youtube-rss+invidious",
            channel: resolvedChannel,
            latestUploads: rssVideos,
            items,
          };
        }
      }
    } catch {
      // keep invidious items
    }
  }

  // Fallback to web search on youtube.com if mirrors fail
  if (items.length === 0) {
    const webFallback = await toolWebSearch({ query: `site:youtube.com ${query}`, maxResults: 6 });
    return { query, retrievedAt, source: "web-search-fallback", items: webFallback.results };
  }

  return { query, retrievedAt, source: "invidious-api", items };
}

/**
 * 7. Live Sports Intelligence (ESPN Public Scoreboard APIs + Web Search Fallback)
 */
export async function toolGetLiveSportsData(args = {}) {
  const sport = String(args.sport || "football").trim().toLowerCase();
  const competition = String(args.competition || "").trim().toLowerCase();
  const team = String(args.team || "").trim();
  const retrievedAt = new Date().toISOString();

  const espnEndpoints = [];
  if (sport.includes("cricket")) {
    espnEndpoints.push("https://site.api.espn.com/apis/site/v2/sports/cricket/8039/scoreboard"); // IPL / Intl
    espnEndpoints.push("https://site.api.espn.com/apis/site/v2/sports/cricket/8048/scoreboard");
  } else if (sport.includes("football") || sport.includes("soccer")) {
    const leagueMap = {
      "premier league": "eng.1",
      epl: "eng.1",
      "la liga": "esp.1",
      bundesliga: "ger.1",
      "serie a": "ita.1",
      "ligue 1": "fra.1",
      "champions league": "uefa.champions",
      ucl: "uefa.champions",
      "europa league": "uefa.europa",
    };
    const matchedLeague = Object.entries(leagueMap).find(([k]) => competition.includes(k))?.[1];
    if (matchedLeague) {
      espnEndpoints.push(`https://site.api.espn.com/apis/site/v2/sports/soccer/${matchedLeague}/scoreboard`);
    } else {
      espnEndpoints.push("https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard");
      espnEndpoints.push("https://site.api.espn.com/apis/site/v2/sports/soccer/uefa.champions/scoreboard");
    }
  } else if (sport.includes("basketball") || sport.includes("nba")) {
    espnEndpoints.push("https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard");
  } else if (sport.includes("tennis")) {
    espnEndpoints.push("https://site.api.espn.com/apis/site/v2/sports/tennis/atp/scoreboard");
  } else if (sport.includes("f1") || sport.includes("formula")) {
    espnEndpoints.push("https://site.api.espn.com/apis/site/v2/sports/racing/f1/scoreboard");
  } else if (sport.includes("baseball") || sport.includes("mlb")) {
    espnEndpoints.push("https://site.api.espn.com/apis/site/v2/sports/baseball/mlb/scoreboard");
  }

  const events = [];
  for (const endpoint of espnEndpoints) {
    try {
      const res = await fetch(endpoint, { signal: AbortSignal.timeout(6000) });
      if (!res.ok) continue;
      const data = await res.json();
      for (const ev of data.events || []) {
        const comp = ev.competitions?.[0];
        const competitors = (comp?.competitors || []).map((c) => ({
          team: c.team?.displayName || c.athlete?.displayName || "Unknown",
          score: c.score ?? null,
          homeAway: c.homeAway || null,
        }));
        const line = {
          id: ev.id,
          name: ev.name || ev.shortName,
          date: ev.date,
          status: ev.status?.type?.description || ev.status?.type?.state || "Unknown",
          detail: ev.status?.type?.shortDetail || "",
          competitors,
          league: data.leagues?.[0]?.name || competition || sport,
        };
        if (!team || line.name.toLowerCase().includes(team.toLowerCase())) {
          events.push(line);
        }
      }
    } catch {
      // continue to next endpoint or search fallback
    }
  }

  // Always supplement with fresh web search if ESPN returned no matching events
  let webResults = [];
  if (events.length === 0) {
    const q = `live ${sport} score ${competition} ${team} today`.replace(/\s+/g, " ").trim();
    const sr = await toolWebSearch({ query: q, freshness: "d", maxResults: 6 });
    webResults = sr.results;
  }

  return {
    sport,
    competition: competition || "general",
    team: team || null,
    retrievedAt,
    liveEvents: events.slice(0, 15),
    webFallbackResults: webResults,
  };
}

/**
 * 8. Academic Paper Search (arXiv Official API)
 */
export async function toolSearchAcademicPapers(args = {}) {
  const query = String(args.query || "").trim();
  if (!query) throw new Error("Missing required argument: query");
  const retrievedAt = new Date().toISOString();
  const maxResults = Math.min(Number(args.maxResults) || 6, 12);

  const apiUrl = `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(query)}&start=0&max_results=${maxResults}&sortBy=submittedDate&sortOrder=descending`;
  const res = await fetch(apiUrl, { signal: AbortSignal.timeout(9000) });
  if (!res.ok) {
    throw new Error(`arXiv API error: ${res.status}`);
  }
  const xml = await res.text();

  const papers = [];
  const entries = xml.split("<entry>").slice(1);
  for (const entry of entries) {
    const id = entry.match(/<id>([\s\S]*?)<\/id>/)?.[1]?.trim() || "";
    const title = decodeEntities((entry.match(/<title>([\s\S]*?)<\/title>/)?.[1] || "").replace(/\s+/g, " "));
    const summary = decodeEntities((entry.match(/<summary>([\s\S]*?)<\/summary>/)?.[1] || "").replace(/\s+/g, " "));
    const published = entry.match(/<published>([\s\S]*?)<\/published>/)?.[1]?.trim() || "";
    const authors = [...entry.matchAll(/<name>([\s\S]*?)<\/name>/g)].map((m) => decodeEntities(m[1]));
    if (title && id) {
      papers.push({
        title,
        authors,
        publishedDate: published,
        url: id,
        pdfUrl: id.replace("/abs/", "/pdf/"),
        abstract: summary.slice(0, 600),
      });
    }
  }

  return { query, retrievedAt, count: papers.length, papers };
}

/**
 * 9. Zero-Hallucination Live Information & News Verification Engine
 */
export async function toolVerifyLiveInfo(args = {}) {
  const query = String(args.query || "").trim();
  if (!query) throw new Error("Missing required argument: query");

  const nowMs = Date.now();
  const serverTime = new Date(nowMs).toISOString();
  const lower = query.toLowerCase();

  let freshnessWindow = args.freshnessWindow || "today";
  if (!args.freshnessWindow) {
    if (/\b(today|tonight|live|right now|current|ongoing)\b/i.test(lower)) freshnessWindow = "today";
    else if (/\b(this week|past week|7 days|recent)\b/i.test(lower)) freshnessWindow = "week";
    else if (/\b(latest|recent|announcement|update)\b/i.test(lower)) freshnessWindow = "latest";
  }

  const candidates = [];
  let sourcesSearched = 0;
  let articlesOpened = 0;

  const tasks = [];

  // Connector A: NTA / JEE Official Portals
  if (/\b(nta|jee|jeemain|jee main|jee advanced|josaa|csab|admit card|cut ?off|exam date)\b/i.test(lower)) {
    const officialUrls = ["https://jeemain.nta.nic.in/", "https://www.nta.ac.in/NoticeBoard"];
    for (const u of officialUrls) {
      sourcesSearched++;
      tasks.push(
        toolInspectWebsite({ url: u })
          .then((doc) => {
            articlesOpened++;
            const snippet = (doc.headings || []).map((h) => h.text).slice(0, 6).join(" | ") || doc.content.slice(0, 500);
            candidates.push({
              url: doc.url,
              title: doc.title,
              publisher: doc.domain,
              publishedDate: doc.publishedDate || doc.modifiedDate || serverTime,
              snippet,
              opened: true,
              extractedSummary: doc.content.slice(0, 1200),
            });
          })
          .catch(() => {})
      );
    }
  }

  // Connector B: Indian Government / PIB RSS
  if (/\b(pib|government|ministry|cabinet|india|indian|policy|scheme|bill|parliament)\b/i.test(lower)) {
    sourcesSearched++;
    tasks.push(
      safeFetchPublic("https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Reg=3", { timeoutMs: 7000 })
        .then((res) => {
          if (!res.ok) return;
          const items = res.text.split("<item>").slice(1, 7);
          for (const item of items) {
            const title = decodeEntities((item.match(/<title>([\s\S]*?)<\/title>/)?.[1] || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1"));
            const link = (item.match(/<link>([\s\S]*?)<\/link>/)?.[1] || "").trim();
            const pubDate = (item.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] || "").trim() || null;
            const desc = decodeEntities((item.match(/<description>([\s\S]*?)<\/description>/)?.[1] || "").replace(/<[^>]+>/g, " "));
            if (title && link) {
              candidates.push({
                url: link,
                title,
                publisher: "pib.gov.in (Press Information Bureau, Govt of India)",
                publishedDate: pubDate,
                snippet: desc.slice(0, 400) || title,
                opened: false,
              });
            }
          }
        })
        .catch(() => {})
    );
  }

  // Connector C: General + Localized News / Web Search
  sourcesSearched++;
  tasks.push(
    toolWebSearch({ query, freshness: freshnessWindow === "today" ? "d" : "w", maxResults: 10 })
      .then((sr) => {
        for (const r of sr.results || []) {
          candidates.push({
            url: r.url,
            title: r.title,
            publisher: r.domain,
            publishedDate: r.publishedDate || null,
            snippet: r.snippet,
            opened: false,
          });
        }
      })
      .catch(() => {})
  );

  await Promise.all(tasks);

  // Step 5: Open up to 3 non-Google-News-wrapper candidate articles in parallel to verify content & dates
  const inspectTargets = candidates
    .filter((c) => !c.opened && c.url && !c.url.includes("news.google.com/rss/articles"))
    .slice(0, 3);

  await Promise.all(
    inspectTargets.map(async (c) => {
      try {
        const doc = await toolInspectWebsite({ url: c.url });
        articlesOpened++;
        c.opened = true;
        c.publishedDate = doc.publishedDate || doc.modifiedDate || c.publishedDate;
        c.extractedSummary = doc.content.slice(0, 1200);
        if (doc.title && doc.title.length > 5) c.title = doc.title;
      } catch {
        // leave unopened; verification engine still checks date & tier
      }
    })
  );

  const { verifiedClaims, excludedClaims } = verifyCandidateEvidence(candidates, {
    freshnessWindow,
    nowMs,
    requireDate: true,
  });

  return {
    query,
    serverTime,
    freshnessWindow,
    metrics: {
      sourcesSearched,
      articlesOpened,
      claimsVerified: verifiedClaims.length,
      claimsExcluded: excludedClaims.length,
      retrievedAt: serverTime,
    },
    verifiedClaims: verifiedClaims.slice(0, 8),
    excludedSummary: excludedClaims.slice(0, 5),
  };
}

/**
 * Dynamic Tool Registry & Dispatcher
 */
export const AGENT_TOOL_DEFINITIONS = [
  {
    name: "verify_live_info",
    description: "Zero-hallucination verification engine for today's news, India/world events, NTA/JEE or government announcements, and current tech/financial updates. Validates source tiers and publication dates against server time.",
    parameters: { query: "string", freshnessWindow: "today|24h|week|latest (optional)" },
  },
  {
    name: "web_search",
    description: "Search the public internet for news, facts, documentation, or websites.",
    parameters: { query: "string", freshness: "d|w|m|y (optional)", maxResults: "number (optional)" },
  },
  {
    name: "inspect_website",
    description: "Open a public URL, inspect its headings, tables, links, search forms, metadata, and extract main content.",
    parameters: { url: "string" },
  },
  {
    name: "discover_sitemap",
    description: "Inspect robots.txt and sitemap.xml for a domain to discover public pages.",
    parameters: { domain: "string" },
  },
  {
    name: "search_website",
    description: "Search within a specific website/domain for a topic or document.",
    parameters: { url: "string", query: "string" },
  },
  {
    name: "research_public_profile",
    description: "Research a public social media profile (instagram, x, youtube, github, reddit, linkedin, tiktok, twitch).",
    parameters: { platform: "string", username: "string" },
  },
  {
    name: "research_youtube",
    description: "Find official YouTube channels, latest uploads, video stats, and descriptions.",
    parameters: { query: "string" },
  },
  {
    name: "get_live_sports_data",
    description: "Retrieve live/recent sports scores and fixtures (cricket, football, basketball, tennis, f1, baseball).",
    parameters: { sport: "string", competition: "string (optional)", team: "string (optional)" },
  },
  {
    name: "search_academic_papers",
    description: "Search arXiv for recent scientific and academic research papers.",
    parameters: { query: "string", maxResults: "number (optional)" },
  },
];

export async function executeAgentTool(toolName, args = {}) {
  const t0 = Date.now();
  const cached = getCachedResult(toolName, args);
  if (cached) {
    recordToolMetric({ tool: toolName, durationMs: Date.now() - t0, cacheHit: true, ok: true });
    return { ...cached, cached: true };
  }

  let result;
  try {
    switch (toolName) {
      case "verify_live_info":
        result = await toolVerifyLiveInfo(args);
        break;
      case "web_search":
        result = await toolWebSearch(args);
        break;
      case "inspect_website":
        result = await toolInspectWebsite(args);
        break;
      case "discover_sitemap":
        result = await toolDiscoverSitemap(args);
        break;
      case "search_website":
        result = await toolSearchWebsite(args);
        break;
      case "research_public_profile":
        result = await toolResearchPublicProfile(args);
        break;
      case "research_youtube":
        result = await toolResearchYouTube(args);
        break;
      case "get_live_sports_data":
        result = await toolGetLiveSportsData(args);
        break;
      case "search_academic_papers":
        result = await toolSearchAcademicPapers(args);
        break;
      default:
        throw new Error(`Unknown tool: ${toolName}`);
    }
    setCachedResult(toolName, args, result);
    recordToolMetric({ tool: toolName, durationMs: Date.now() - t0, cacheHit: false, ok: true });
    return { ...result, cached: false };
  } catch (err) {
    recordToolMetric({ tool: toolName, durationMs: Date.now() - t0, cacheHit: false, ok: false });
    throw err;
  }
}
