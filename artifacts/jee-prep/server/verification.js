/**
 * Zero-Hallucination Source Tiering, Date/Freshness Validation, and Claim-Level Verification Engine.
 */

const TIER_1_DOMAINS = [
  "gov.in",
  "nic.in",
  "nta.ac.in",
  "pib.gov.in",
  "gov.uk",
  "usa.gov",
  "who.int",
  "un.org",
  "nasa.gov",
  "isro.gov.in",
  "rbi.org.in",
  "sebi.gov.in",
  "arxiv.org",
  "openai.com",
  "anthropic.com",
  "blog.google",
  "deepmind.google",
  "microsoft.com",
  "apple.com",
  "nvidia.com",
  "icc-cricket.com",
  "bcci.tv",
  "fifa.com",
  "uefa.com",
  "premierleague.com",
  "espncricinfo.com",
  "espn.com",
  "imd.gov.in",
];

const TIER_2_DOMAINS = [
  "reuters.com",
  "apnews.com",
  "bbc.com",
  "bbc.co.uk",
  "thehindu.com",
  "indianexpress.com",
  "hindustantimes.com",
  "livemint.com",
  "economictimes.indiatimes.com",
  "timesofindia.indiatimes.com",
  "ndtv.com",
  "ptinews.com",
  "ani.in",
  "aljazeera.com",
  "nytimes.com",
  "washingtonpost.com",
  "theguardian.com",
  "ft.com",
  "bloomberg.com",
  "cnbc.com",
  "wsj.com",
  "techcrunch.com",
  "theverge.com",
  "arstechnica.com",
  "nature.com",
  "science.org",
  "ieee.org",
];

export function extractDomain(url = "") {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function classifySourceTier(url = "", publisherHint = "") {
  const domain = extractDomain(url);
  const hint = (publisherHint || "").toLowerCase();

  const matchesList = (list) =>
    list.some(
      (d) =>
        domain === d ||
        domain.endsWith(`.${d}`) ||
        (hint && (hint.includes(d.split(".")[0]) && d.split(".")[0].length > 3))
    );

  if (
    domain.endsWith(".gov") ||
    domain.endsWith(".gov.in") ||
    domain.endsWith(".nic.in") ||
    domain.endsWith(".edu") ||
    matchesList(TIER_1_DOMAINS)
  ) {
    return { tier: 1, label: "Tier 1 (Official / Primary)", domain };
  }

  if (matchesList(TIER_2_DOMAINS)) {
    return { tier: 2, label: "Tier 2 (Established News / Specialist)", domain };
  }

  return { tier: 3, label: "Tier 3 (General / Unverified)", domain };
}

/**
 * Validates publication date against the requested freshness window using server clock.
 */
export function validateFreshness(dateStr, freshnessWindow = "today", nowMs = Date.now()) {
  if (!dateStr) {
    return { valid: false, reason: "Missing publication date", parsedIso: null, ageHours: null };
  }
  const parsedMs = Date.parse(dateStr);
  if (Number.isNaN(parsedMs)) {
    return { valid: false, reason: `Unparseable date: ${dateStr}`, parsedIso: null, ageHours: null };
  }

  // Reject dates far in the future (> 24h ahead of server time)
  if (parsedMs - nowMs > 24 * 3600 * 1000) {
    return {
      valid: false,
      reason: "Future/invalid timestamp",
      parsedIso: new Date(parsedMs).toISOString(),
      ageHours: null,
    };
  }

  const ageHours = Math.max(0, (nowMs - parsedMs) / (3600 * 1000));
  const maxHoursByWindow = {
    today: 36,
    "24h": 28,
    week: 24 * 7,
    month: 24 * 31,
    latest: 24 * 14,
  };
  const maxHours = maxHoursByWindow[freshnessWindow] ?? 24 * 7;

  if (ageHours > maxHours) {
    return {
      valid: false,
      reason: `Stale article (${Math.round(ageHours)}h old > ${maxHours}h limit for '${freshnessWindow}')`,
      parsedIso: new Date(parsedMs).toISOString(),
      ageHours: Math.round(ageHours * 10) / 10,
    };
  }

  return {
    valid: true,
    reason: "Within requested freshness window",
    parsedIso: new Date(parsedMs).toISOString(),
    ageHours: Math.round(ageHours * 10) / 10,
  };
}

function normalizeHeadlineForDedup(title = "") {
  return title
    .toLowerCase()
    .replace(/\([^)]*\)/g, "")
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 70);
}

/**
 * Breaks candidate articles/records into claim-level verified vs excluded items.
 */
export function verifyCandidateEvidence(candidates = [], options = {}) {
  const {
    freshnessWindow = "today",
    nowMs = Date.now(),
    requireDate = true,
  } = options;

  const retrievedAt = new Date(nowMs).toISOString();
  const verifiedClaims = [];
  const excludedClaims = [];
  const seenNormalized = new Set();

  for (const item of candidates) {
    const url = item.url || "";
    const title = (item.title || "").trim();
    const publisher = item.publisher || item.source || extractDomain(url) || "Unknown";

    if (!url || !title) {
      excludedClaims.push({
        headline: title || "(untitled)",
        url,
        reason: "Missing URL or headline",
      });
      continue;
    }

    const norm = normalizeHeadlineForDedup(title);
    if (norm && seenNormalized.has(norm)) {
      excludedClaims.push({
        headline: title,
        url,
        reason: "Duplicate/syndicated report (already covered)",
      });
      continue;
    }

    const tierInfo = classifySourceTier(url, publisher);
    const dateCheck = validateFreshness(item.publishedDate, freshnessWindow, nowMs);

    if (requireDate && !dateCheck.valid) {
      excludedClaims.push({
        headline: title,
        url,
        publisher,
        tier: tierInfo.tier,
        publishedDate: item.publishedDate || null,
        reason: dateCheck.reason,
      });
      continue;
    }

    if (norm) seenNormalized.add(norm);

    verifiedClaims.push({
      headline: title,
      claim: item.snippet || item.summary || title,
      url,
      publisher,
      tier: tierInfo.tier,
      tierLabel: tierInfo.label,
      publishedDate: dateCheck.parsedIso || item.publishedDate || null,
      ageHours: dateCheck.ageHours,
      retrievedAt,
      opened: Boolean(item.opened),
      extractedSummary: item.extractedSummary || null,
    });
  }

  // Sort by Tier (1 -> 2 -> 3) then freshest first
  verifiedClaims.sort((a, b) => {
    if (a.tier !== b.tier) return a.tier - b.tier;
    return (a.ageHours ?? 9999) - (b.ageHours ?? 9999);
  });

  return {
    verifiedClaims,
    excludedClaims,
  };
}
