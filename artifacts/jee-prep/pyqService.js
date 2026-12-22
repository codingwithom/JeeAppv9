import https from "https";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CACHE_DIR = path.join(__dirname, "data", "pyq_cache");

const SAFE_EXAMS = new Set(["jee-main", "jee-advanced"]);
const SAFE_SUBJECTS = new Set(["physics", "chemistry", "mathematics"]);
const SAFE_SEGMENT_RE = /^[a-zA-Z0-9_-]{1,200}$/;
const MAX_REDIRECTS = 3;
const MAX_RESPONSE_BYTES = 10 * 1024 * 1024; // 10 MB

if (!fs.existsSync(CACHE_DIR)) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
}

function assertSafeExam(exam) {
  if (!SAFE_EXAMS.has(exam)) throw new Error("Invalid exam parameter");
  return exam;
}

function assertSafeSubject(subject) {
  if (!SAFE_SUBJECTS.has(subject)) throw new Error("Invalid subject parameter");
  return subject;
}

function assertSafeSegment(val, label = "parameter") {
  if (typeof val !== "string" || !SAFE_SEGMENT_RE.test(val)) {
    throw new Error(`Invalid ${label}`);
  }
  return val;
}

// SvelteKit devalue unflatten implementation (guarded against prototype pollution)
export function unflatten(parsed) {
  if (!parsed || !Array.isArray(parsed)) return parsed;
  const values = parsed;
  const hydrated = new Array(values.length);
  function hydrate(index) {
    if (index === -1) return undefined;
    if (hydrated[index] !== undefined) return hydrated[index];
    const value = values[index];
    if (value === null || typeof value !== "object") return (hydrated[index] = value);
    if (Array.isArray(value)) {
      const array = new Array(value.length);
      hydrated[index] = array;
      for (let i = 0; i < value.length; i += 1) {
        if (value[i] !== -1) array[i] = hydrate(value[i]);
      }
      return array;
    }
    const object = Object.create(null);
    hydrated[index] = object;
    for (const key of Object.keys(value)) {
      if (key === "__proto__" || key === "constructor" || key === "prototype") continue;
      if (value[key] !== -1) object[key] = hydrate(value[key]);
    }
    return object;
  }
  return hydrate(0);
}

export function fetchExamSideJson(url, redirectCount = 0) {
  return new Promise((resolve, reject) => {
    if (redirectCount > MAX_REDIRECTS) {
      return reject(new Error("Too many redirects"));
    }

    let parsedUrl;
    try {
      parsedUrl = new URL(url);
    } catch {
      return reject(new Error("Invalid upstream URL"));
    }
    if (parsedUrl.protocol !== "https:" || parsedUrl.hostname !== "questions.examside.com") {
      return reject(new Error("Disallowed upstream host"));
    }

    const options = {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept": "application/json, text/plain, */*",
        "Accept-Language": "en-US,en;q=0.9",
        "Referer": "https://questions.examside.com/"
      },
      timeout: 12000
    };

    const req = https.get(parsedUrl.toString(), options, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        let redirectUrl = res.headers.location;
        if (redirectUrl.startsWith("/")) {
          redirectUrl = "https://questions.examside.com" + redirectUrl;
        }
        res.resume();
        return resolve(fetchExamSideJson(redirectUrl, redirectCount + 1));
      }

      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode} fetching upstream data`));
      }

      const chunks = [];
      let totalBytes = 0;
      res.on("data", (chunk) => {
        totalBytes += chunk.length;
        if (totalBytes > MAX_RESPONSE_BYTES) {
          req.destroy(new Error("Upstream response too large"));
          return;
        }
        chunks.push(chunk);
      });
      res.on("end", () => {
        try {
          const raw = Buffer.concat(chunks).toString("utf-8");
          const parsed = JSON.parse(raw);
          if (parsed && parsed.nodes && Array.isArray(parsed.nodes)) {
            let dataNode = null;
            for (let i = parsed.nodes.length - 1; i >= 0; i--) {
              if (parsed.nodes[i] && parsed.nodes[i].data) {
                dataNode = parsed.nodes[i];
                break;
              }
            }
            if (dataNode && dataNode.data) {
              const pageData = unflatten(dataNode.data);
              resolve(pageData);
            } else {
              resolve(parsed);
            }
          } else {
            resolve(parsed);
          }
        } catch (err) {
          reject(err);
        }
      });
    });

    req.on("error", reject);
    req.on("timeout", () => {
      req.destroy();
      reject(new Error("Timeout fetching upstream data"));
    });
  });
}

function getCachePath(key) {
  const hash = crypto.createHash("sha256").update(String(key)).digest("hex");
  return path.join(CACHE_DIR, `${hash}.json`);
}

export function getCached(key) {
  try {
    const p = getCachePath(key);
    if (fs.existsSync(p)) {
      const content = fs.readFileSync(p, "utf-8");
      return JSON.parse(content);
    }
  } catch (e) {
    console.error("Cache read error:", e);
  }
  return null;
}

export function setCached(key, data) {
  if (data === undefined || data === null) return;
  try {
    const p = getCachePath(key);
    fs.writeFileSync(p, JSON.stringify(data), "utf-8");
  } catch (e) {
    console.error("Cache write error:", e);
  }
}

// 1. Get papers list for an exam (jee-main or jee-advanced)
export async function getPapersList(exam = "jee-main") {
  const safeExam = assertSafeExam(exam);
  const cacheKey = `papers:${safeExam}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const url = `https://questions.examside.com/past-years/year-wise/jee/${safeExam}/__data.json`;
  const data = await fetchExamSideJson(url);

  const result = {
    exam: safeExam,
    title: data.title || (safeExam === "jee-main" ? "JEE Main" : "JEE Advanced"),
    papers: data.papers || []
  };

  setCached(cacheKey, result);
  return result;
}

// 2. Get questions list inside a specific paper
export async function getPaperQuestions(exam = "jee-main", paperKey) {
  const safeExam = assertSafeExam(exam);
  const safePaper = assertSafeSegment(paperKey, "paperKey");
  const cacheKey = `paper:${safeExam}:${safePaper}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const url = `https://questions.examside.com/past-years/year-wise/jee/${safeExam}/${encodeURIComponent(safePaper)}/__data.json`;
  const data = await fetchExamSideJson(url);

  const result = {
    exam: safeExam,
    paperKey: safePaper,
    title: data.title || safePaper,
    paper: data.paper || null,
    papers: data.papers || [],
    questions: data.questions || []
  };

  setCached(cacheKey, result);
  return result;
}

// 3. Get single paper question detail
export async function getPaperSingleQuestion(exam = "jee-main", paperKey, questionId) {
  const safeExam = assertSafeExam(exam);
  const safePaper = assertSafeSegment(paperKey, "paperKey");
  const safeQid = assertSafeSegment(questionId, "questionId");
  const cacheKey = `pq:${safeExam}:${safePaper}:${safeQid}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const url = `https://questions.examside.com/past-years/year-wise/jee/${safeExam}/${encodeURIComponent(safePaper)}/${encodeURIComponent(safeQid)}/__data.json`;
  const data = await fetchExamSideJson(url);

  setCached(cacheKey, data);
  return data;
}

// 4. Get chapters list for a subject
export async function getChaptersList(exam = "jee-main", subject = "physics") {
  const safeExam = assertSafeExam(exam);
  const safeSubject = assertSafeSubject(subject);
  const cacheKey = `chapters:${safeExam}:${safeSubject}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const url = `https://questions.examside.com/past-years/jee/${safeExam}/${safeSubject}/__data.json`;
  const data = await fetchExamSideJson(url);

  const result = {
    exam: safeExam,
    subject: safeSubject,
    title: data.title || safeSubject,
    chapterGroups: data.subject?.chapterGroups || [],
    chapters: data.subject?.chapters || []
  };

  setCached(cacheKey, result);
  return result;
}

// 5. Get chapter questions list
export async function getChapterQuestions(exam = "jee-main", subject = "physics", chapterKey) {
  const safeExam = assertSafeExam(exam);
  const safeSubject = assertSafeSubject(subject);
  const safeChapter = assertSafeSegment(chapterKey, "chapterKey");
  const cacheKey = `chapter_q:${safeExam}:${safeSubject}:${safeChapter}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const url = `https://questions.examside.com/past-years/jee/${safeExam}/${safeSubject}/${encodeURIComponent(safeChapter)}/__data.json`;
  const data = await fetchExamSideJson(url);

  const result = {
    exam: safeExam,
    subject: safeSubject,
    chapterKey: safeChapter,
    title: data.title || safeChapter,
    chapter: data.chapter || null,
    questions: data.questions || []
  };

  setCached(cacheKey, result);
  return result;
}

// 6. Get single question details by permalink
export async function getQuestionByPermalink(permalink) {
  const safePermalink = assertSafeSegment(permalink, "permalink");
  const cacheKey = `single_q:${safePermalink}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const url = `https://questions.examside.com/past-years/jee/question/${encodeURIComponent(safePermalink)}/__data.json`;
  const data = await fetchExamSideJson(url);

  setCached(cacheKey, data);
  return data;
}
