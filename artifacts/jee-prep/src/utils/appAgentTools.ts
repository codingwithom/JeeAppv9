/**
 * StudE App Agent Tools — Universal Real-Time Control & Analytics Bridge
 *
 * Gives the AI assistant direct, real-time read/write/delete access to all
 * StudE sections (Calendar, Tasks/Todos, Music Playlists + YouTube scraper,
 * Saves, PDFs, Videos & Notes, Tags, Timers/Alarms, Water Tracker, Admin
 * Analytics / Time Tracking / Screen Time / Streak, and Navigation/Settings).
 *
 * Every mutation updates localStorage, broadcasts same-tab & storage sync
 * events so live React UI updates immediately, and triggers WorkspaceContext
 * to flush to the user's local folder (jee-data.json) or browser IndexedDB
 * snapshot.
 */

import { fetchPlaylistClientSide } from "./search";

export const SAME_TAB_STORAGE_EVENT = "jee-local-storage-sync";
export const APP_DATA_CHANGED_EVENT = "jee-app-data-changed";
export const WORKSPACE_FLUSH_EVENT = "jee-workspace-flush";
export const APP_NAVIGATE_EVENT = "jee-app-navigate";
export const MUSIC_CONTROL_EVENT = "jee-music-control";
const LAST_PLAYLIST_SESSION_KEY = "jee_ai_last_playlist";

const PROTECTED_KEYS = new Set<string>([
  "jee_local_users",
  "jee_openrouter_api_key",
  "jee_openrouter_api_keys",
  "jee_openrouter_active_key_idx",
  "jee_workspace_bypassed",
  "jee_workspace_mode",
  "jee_workspace_handle",
  "jee_session_active",
]);

function safeParse<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null || raw === "") return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function setAppStorage(key: string, value: any): void {
  const serialized = typeof value === "string" ? value : JSON.stringify(value);
  window.localStorage.setItem(key, serialized);
  window.dispatchEvent(
    new CustomEvent(SAME_TAB_STORAGE_EVENT, {
      detail: { key, value: serialized },
    })
  );
  window.dispatchEvent(
    new CustomEvent(APP_DATA_CHANGED_EVENT, {
      detail: { key, value },
    })
  );
  window.dispatchEvent(new Event("storage"));
  window.dispatchEvent(new Event(WORKSPACE_FLUSH_EVENT));
}

export function removeAppStorage(key: string): void {
  if (PROTECTED_KEYS.has(key)) {
    throw new Error(`Key "${key}" is protected and cannot be deleted.`);
  }
  window.localStorage.removeItem(key);
  window.dispatchEvent(
    new CustomEvent(APP_DATA_CHANGED_EVENT, {
      detail: { key, deleted: true },
    })
  );
  window.dispatchEvent(new Event("storage"));
  window.dispatchEvent(new Event(WORKSPACE_FLUSH_EVENT));
}

function getLocalDateStr(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function parseDateInput(dateInput?: string): string {
  const now = new Date();
  if (!dateInput || dateInput.toLowerCase() === "today") {
    return getLocalDateStr(now);
  }
  if (dateInput.toLowerCase() === "tomorrow") {
    const t = new Date(now);
    t.setDate(t.getDate() + 1);
    return getLocalDateStr(t);
  }
  if (dateInput.toLowerCase() === "yesterday") {
    const y = new Date(now);
    y.setDate(y.getDate() - 1);
    return getLocalDateStr(y);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateInput.trim())) {
    return dateInput.trim();
  }
  const parsed = new Date(dateInput);
  if (!isNaN(parsed.getTime())) {
    return getLocalDateStr(parsed);
  }
  return getLocalDateStr(now);
}

/**
 * Converts a date ("YYYY-MM-DD") + time string ("09:00", "9 am", "9:30 PM", "14:00")
 * into a local ISO string compatible with CalendarPage & CalendarWidget.
 */
function buildLocalIsoDateTime(dateStr: string, timeStr: string): string {
  const cleanDate = parseDateInput(dateStr);
  const [year, month, day] = cleanDate.split("-").map(Number);
  let hours = 9;
  let minutes = 0;

  if (timeStr) {
    const m = timeStr.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);
    if (m) {
      hours = parseInt(m[1], 10);
      minutes = m[2] ? parseInt(m[2], 10) : 0;
      const meridiem = m[3]?.toLowerCase();
      if (meridiem === "pm" && hours < 12) hours += 12;
      if (meridiem === "am" && hours === 12) hours = 0;
    }
  }

  const d = new Date(year, (month || 1) - 1, day || 1, hours, minutes, 0, 0);
  // Format as local YYYY-MM-DDTHH:mm:ss so new Date(iso) parses in local timezone consistently
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
}

function genId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

// ─── Tool Schemas for OpenRouter Function Calling ────────────────────────────

export const APP_TOOL_SCHEMAS = [
  {
    type: "function",
    function: {
      name: "get_app_overview",
      description:
        "Read real-time data from StudE app sections and the Admin Panel: total & per-page time spent (jee_time_tracking), screen time, study streak & session history, calendar events, tasks/todos, music playlists, PDFs, videos, saves, tags, timers, alarms, water intake, quiz results, and storage mode.",
      parameters: {
        type: "object",
        properties: {
          sections: {
            type: "array",
            items: {
              type: "string",
              enum: [
                "all",
                "analytics",
                "calendar",
                "tasks",
                "music",
                "saves",
                "pdf",
                "video",
                "tags",
                "timers",
                "water",
                "quizzes",
              ],
            },
            description: "Which sections to inspect. Defaults to ['all'].",
          },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "manage_calendar_events",
      description:
        "List, add, batch-add multiple events, update, delete, clear/delete-matching, or mark done/cancelled events in the StudE Calendar (jee_cal_events & jee_today_marked).",
      parameters: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: ["list", "add", "add_batch", "update", "delete", "delete_matching", "clear", "mark_status"],
          },
          events: {
            type: "array",
            description: "For add_batch: array of events ({ title, date, startTime, endTime, color, recurrence, description, tags })",
            items: {
              type: "object",
              properties: {
                title: { type: "string" },
                date: { type: "string" },
                startTime: { type: "string" },
                endTime: { type: "string" },
                startIso: { type: "string" },
                endIso: { type: "string" },
                color: { type: "string" },
                description: { type: "string" },
                recurrence: { type: "string", enum: ["none", "daily", "weekly"] },
                tags: { type: "array", items: { type: "string" } },
              },
            },
          },
          eventId: { type: "string", description: "Event ID for update/delete/mark_status" },
          matchTitle: { type: "string", description: "Case-insensitive title match if eventId is unknown" },
          title: { type: "string" },
          description: { type: "string" },
          date: { type: "string", description: "YYYY-MM-DD, 'today', or 'tomorrow'" },
          startTime: { type: "string", description: "e.g. '09:00', '9:00 AM', '14:30'" },
          endTime: { type: "string", description: "e.g. '10:00', '10:00 AM', '15:30'" },
          startIso: { type: "string", description: "Optional full ISO start datetime" },
          endIso: { type: "string", description: "Optional full ISO end datetime" },
          color: { type: "string", description: "Hex color e.g. '#3b82f6'" },
          recurrence: { type: "string", enum: ["none", "daily", "weekly"] },
          tags: { type: "array", items: { type: "string" } },
          status: { type: "string", enum: ["done", "cancel"] },
        },
        required: ["action"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "manage_tasks",
      description:
        "List, add, update, toggle completion, or delete tasks/todos in StudE (jee_tasks).",
      parameters: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: ["list", "add", "update", "toggle_complete", "delete"],
          },
          taskId: { type: "string" },
          matchTitle: { type: "string" },
          title: { type: "string" },
          priority: { type: "string", enum: ["High", "Medium", "Low"] },
          completed: { type: "boolean" },
          progress: { type: "number", description: "0 to 100" },
          deadlineMonth: { type: "string", description: "YYYY-MM" },
          recurrence: { type: "string", enum: ["none", "daily", "weekly"] },
          tags: { type: "array", items: { type: "string" } },
        },
        required: ["action"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "manage_music",
      description:
        "Control StudE Music playlists, songs, YouTube playlist scraping, and the music player. Supports listing, creating/renaming/updating cover+description/auto-describing/reordering/deleting playlists, importing entire YouTube playlists or channel playlists, searching YouTube to add songs, editing song title/artist/description/tags, moving/reordering songs, and full player controls (play/pause/stop/next/prev/volume/mute/shuffle/repeat/loop A-B/seek +5s or -5s/expand/minimize).",
      parameters: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: [
              "list",
              "create_playlist",
              "rename_playlist",
              "update_playlist",
              "auto_describe_playlist",
              "reorder_playlists",
              "delete_playlist",
              "import_yt_playlist",
              "search_and_add_song",
              "add_song",
              "remove_song",
              "update_song",
              "move_song",
              "reorder_song",
              "play_song",
              "player_control",
            ],
          },
          playlistId: { type: "string" },
          playlistName: { type: "string", description: "Source/target playlist name (case-insensitive match, or 'last'/'that' for most recent)" },
          targetPlaylistId: { type: "string" },
          targetPlaylistName: { type: "string", description: "Destination playlist name for move_song" },
          deleteSourcePlaylist: { type: "boolean" },
          newName: { type: "string" },
          newTitle: { type: "string" },
          description: { type: "string" },
          tags: { type: "array", items: { type: "string" } },
          addTags: { type: "array", items: { type: "string" } },
          position: { description: "1-based index or 'top'|'bottom'|'up'|'down'" },
          autoPlay: { type: "boolean" },
          playbackCommand: {
            type: "string",
            enum: [
              "play", "toggle", "pause", "stop", "next", "prev",
              "set_volume", "volume_delta", "mute", "shuffle", "repeat",
              "loop_ab", "seek_delta", "seek_to", "expand", "minimize"
            ],
          },
          volume: { type: "number", description: "0 to 1 (or 0 to 100)" },
          delta: { type: "number", description: "Volume delta or seek seconds delta (e.g. 5 or -5)" },
          positionSec: { type: "number" },
          loopAB: { type: "array", items: { type: "number" }, description: "[startSec, endSec] or null to clear" },
          repeatMode: { type: "string", enum: ["none", "one", "all"] },
          shuffle: { type: "boolean" },
          createIfMissing: { type: "boolean" },
          query: { type: "string", description: "YouTube song or playlist search query or URL" },
          songId: { type: "string" },
          title: { type: "string" },
          artist: { type: "string" },
          youtubeId: { type: "string" },
          url: { type: "string" },
          coverUrl: { type: "string" },
          duration: { type: "number" },
        },
        required: ["action"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "manage_saves",
      description:
        "List, create, update, or delete subjects, chapters, sources, saved questions, and bookmark folders in StudE Saves.",
      parameters: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: [
              "list",
              "create_subject",
              "create_chapter",
              "create_source",
              "add_question",
              "update_question",
              "delete_question",
              "create_bookmark_folder",
              "delete_subject",
            ],
          },
          subjectId: { type: "string" },
          subjectName: { type: "string" },
          chapterId: { type: "string" },
          chapterName: { type: "string" },
          sourceId: { type: "string" },
          sourceName: { type: "string" },
          questionId: { type: "string" },
          questionText: { type: "string" },
          answerText: { type: "string" },
          status: { type: "string", enum: ["solved", "unsolved", "review"] },
          folderName: { type: "string" },
        },
        required: ["action"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "manage_pdf_and_video",
      description:
        "Manage nested folders (sections -> subsections -> subsubsections), files, descriptions, PDF text extraction, YouTube playlist import into Video section (e.g. 'JEE Wallah 2027 Manzil series playlist'), and video timestamped notes.",
      parameters: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: [
              "list",
              "search",
              "add_pdf_section",
              "add_pdf_subsection",
              "add_pdf_subsubsection",
              "rename_pdf_item",
              "delete_pdf_item",
              "extract_pdf_text",
              "add_video_section",
              "add_video_subsection",
              "add_video_subsubsection",
              "open_video_file",
              "rename_video_item",
              "delete_video_item",
              "import_yt_playlist_to_video",
              "add_video_note",
              "add_video_timestamp",
            ],
          },
          sectionId: { type: "string" },
          sectionName: { type: "string" },
          subId: { type: "string" },
          subName: { type: "string" },
          subSubId: { type: "string" },
          matchName: { type: "string", description: "Case-insensitive file/folder name to search/open/rename" },
          title: { type: "string" },
          newName: { type: "string" },
          description: { type: "string" },
          url: { type: "string", description: "PDF URL, YouTube video URL, or YouTube playlist URL" },
          query: { type: "string", description: "Search query for PDF/Video items or YouTube playlist search" },
          asSinglePlaylistFile: { type: "boolean", description: "For import_yt_playlist_to_video: true (default) creates 1 video file holding the whole playlist; false adds separate video files." },
          noteText: { type: "string" },
          timestampSec: { type: "number", description: "Video timestamp in seconds" },
        },
        required: ["action"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "manage_tags_and_timers",
      description:
        "List, add, update, or delete Tags (jee_tags), Countdown Timers (jee_tm_timers), and Alarms (jee_tm_alarms).",
      parameters: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: [
              "list",
              "add_tag",
              "update_tag",
              "delete_tag",
              "add_timer",
              "delete_timer",
              "add_alarm",
              "toggle_alarm",
              "delete_alarm",
            ],
          },
          id: { type: "string" },
          name: { type: "string" },
          color: { type: "string" },
          minutes: { type: "number", description: "Timer duration in minutes" },
          hour: { type: "number", description: "Alarm hour (1-12)" },
          minute: { type: "number", description: "Alarm minute (0-59)" },
          isPM: { type: "boolean" },
        },
        required: ["action"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "manage_water_and_settings",
      description:
        "Fill water glass, update Hydration & Water Reminder settings (target, serving ml, reminder interval, enabled), set Dashboard countdown target date, change Weather/Temperature location city or season/performance settings, switch theme, set screen time limit, change view layouts, or navigate to any StudE page.",
      parameters: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: [
              "get_water",
              "log_water",
              "reset_water_today",
              "set_water_goal",
              "update_water_settings",
              "set_countdown_date",
              "manage_weather_season",
              "set_theme",
              "set_screen_time_limit",
              "set_view_layout",
              "navigate_to",
              "scroll_page",
              "open_ai_tab",
            ],
          },
          scrollDirection: { type: "string", enum: ["down", "up", "top", "bottom"] },
          scrollAmount: { type: "number", description: "Pixels to scroll (default 350)" },
          aiTab: { type: "string", enum: ["select", "chat", "quiz", "engin"], description: "Tab inside AI (/quiz) page" },
          amountMl: { type: "number", description: "Milliliters to log (defaults to configured servingMl)" },
          targetLiters: { type: "number" },
          servingMl: { type: "number" },
          reminderValue: { type: "number" },
          reminderUnit: { type: "string", enum: ["minutes", "hours"] },
          enabled: { type: "boolean" },
          date: { type: "string", description: "YYYY-MM-DD for countdown target date" },
          cityQuery: { type: "string", description: "City name for weather/temperature location" },
          clearManualCity: { type: "boolean" },
          weatherEnabled: { type: "boolean" },
          season: { type: "string", enum: ["auto", "off", "spring", "summer", "monsoon", "autumn", "winter"] },
          festival: { type: "string", enum: ["auto", "off", "diwali", "holi", "christmas", "newyear"] },
          perfMode: { type: "string", enum: ["auto", "high", "low"] },
          theme: { type: "string", enum: ["light", "dark"] },
          limitEnabled: { type: "boolean" },
          limitValue: { type: "number" },
          limitUnit: { type: "string", enum: ["minutes", "hours"] },
          section: { type: "string", enum: ["saves", "pdf", "video", "home"] },
          layoutMode: { type: "string", description: "e.g. 'grid', 'list', 'folder', 'tree'" },
          route: {
            type: "string",
            description: "Route path such as '/', '/calendar', '/music', '/pdf', '/video', '/saves', '/quiz', '/questions', '/admin', '/others', '/ambient'",
          },
        },
        required: ["action"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "manage_zen_mixer",
      description:
        "Control Zen Mixer (AmbientMixer): list tracks, turn tracks on/off, set/adjust volume, stop all, search online & add custom audio/YouTube track, edit or delete custom tracks.",
      parameters: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: ["list", "play_track", "pause_track", "toggle_track", "stop_all", "set_volume", "volume_delta", "add_custom_track", "update_track", "delete_track"],
          },
          trackId: { type: "string" },
          trackName: { type: "string" },
          volume: { type: "number", description: "0 to 100" },
          delta: { type: "number", description: "Volume change e.g. +20 or -20" },
          query: { type: "string", description: "Online search query to find ambient track" },
          url: { type: "string" },
          color: { type: "string" },
        },
        required: ["action"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "manage_admin_panel",
      description:
        "Full Admin Panel control: read all stats/settings/storage, add/delete/switch OpenRouter API keys, export backup JSON, import backup JSON, and toggle/update any site setting.",
      parameters: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: ["get_full_report", "list_api_keys", "add_api_key", "delete_api_key", "set_active_api_key", "export_data", "import_data"],
          },
          apiKey: { type: "string" },
          index: { type: "number" },
          data: { type: "object", description: "Backup JSON object for import_data" },
        },
        required: ["action"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "raw_app_storage",
      description:
        "Inspect or modify any non-protected StudE localStorage key directly when a specialized tool does not cover it.",
      parameters: {
        type: "object",
        properties: {
          action: { type: "string", enum: ["list_keys", "get", "set", "delete"] },
          key: { type: "string" },
          value: { description: "JSON value or string to store" },
        },
        required: ["action"],
      },
    },
  },
];

export const APP_TOOL_NAMES = new Set(APP_TOOL_SCHEMAS.map((t) => t.function.name));

// ─── Tool Implementations ────────────────────────────────────────────────────

function buildAnalyticsOverview() {
  const timeTracking = safeParse<Record<string, any>>("jee_time_tracking", {});
  const screenTimeData = safeParse<any>("jee_screentime_data_v1", { todaySeconds: 0, totalSeconds: 0 });
  const screenTimeSettings = safeParse<any>("jee_screentime_settings_v1", {});
  const streakData = safeParse<any>("jee_streak_data", { currentStreak: 0, records: [] });
  const streakToday = safeParse<any>("jee_streak_today", { seconds: 0 });
  const sessionHistory = safeParse<any[]>("jee_session_history", []);
  const quizResults = safeParse<any[]>("jee_quiz_results", []);
  const lockdownRecords = safeParse<any[]>("jee_lockdown_records", []);
  const adminTimeline = safeParse<any[]>("jee_admin_timeline", []);

  // Aggregate overall time spent per page/section across all recorded days
  const pageTotalsSeconds: Record<string, number> = {};
  let totalTrackedSeconds = 0;
  const dailyBreakdown: { date: string; totalSeconds: number; sections: Record<string, number> }[] = [];

  for (const [date, rec] of Object.entries(timeTracking)) {
    const dayTotal = Number(rec?.totalSeconds) || 0;
    totalTrackedSeconds += dayTotal;
    const sections = rec?.sections && typeof rec.sections === "object" ? rec.sections : {};
    for (const [secName, secs] of Object.entries(sections)) {
      const s = Number(secs) || 0;
      pageTotalsSeconds[secName] = (pageTotalsSeconds[secName] || 0) + s;
    }
    dailyBreakdown.push({ date, totalSeconds: dayTotal, sections });
  }
  dailyBreakdown.sort((a, b) => b.date.localeCompare(a.date));

  const pageBreakdown = Object.entries(pageTotalsSeconds)
    .map(([page, seconds]) => ({
      page,
      seconds,
      minutes: Number((seconds / 60).toFixed(1)),
      hours: Number((seconds / 3600).toFixed(2)),
      percentage: totalTrackedSeconds > 0 ? Number(((seconds / totalTrackedSeconds) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.seconds - a.seconds);

  const todayStr = getLocalDateStr();
  const todayTracking = timeTracking[todayStr] || { totalSeconds: 0, sections: {} };

  return {
    todayDate: todayStr,
    storageMode: window.localStorage.getItem("jee_workspace_mode") || "browser",
    studySessionTodaySeconds: Number(streakToday?.seconds) || 0,
    streakCurrentDays: Number(streakData?.currentStreak) || 0,
    streakEarnedDays: Array.isArray(streakData?.records)
      ? streakData.records.filter((r: any) => r.type === "earned").length
      : 0,
    screenTimeTodaySeconds: Number(screenTimeData?.todaySeconds) || 0,
    screenTimeTotalSeconds: Number(screenTimeData?.totalSeconds) || 0,
    screenTimeSettings,
    totalTrackedSecondsAllDays: totalTrackedSeconds,
    todayTrackedSeconds: Number(todayTracking?.totalSeconds) || 0,
    todayPageSectionsSeconds: todayTracking?.sections || {},
    overallPageBreakdown: pageBreakdown,
    recentDaysBreakdown: dailyBreakdown.slice(0, 14),
    sessionHistoryCount: sessionHistory.length,
    recentSessions: sessionHistory.slice(-10),
    quizResultsCount: quizResults.length,
    recentQuizResults: quizResults.slice(-10),
    lockdownCompleted: lockdownRecords.filter((r) => r.status === "completed").length,
    lockdownBroken: lockdownRecords.filter((r) => r.status === "broken").length,
    adminTimelineCount: adminTimeline.length,
  };
}

function handleGetAppOverview(args: Record<string, any>) {
  const requested = Array.isArray(args?.sections) && args.sections.length > 0 ? args.sections : ["all"];
  const want = (s: string) => requested.includes("all") || requested.includes(s);
  const out: Record<string, any> = {
    todayDate: getLocalDateStr(),
    storageMode: window.localStorage.getItem("jee_workspace_mode") || "browser",
    theme: safeParse("jee_theme", "dark"),
    selectedGoal: safeParse("jee_selected_goal", null),
  };

  if (want("analytics")) {
    out.analytics = buildAnalyticsOverview();
  }
  if (want("calendar")) {
    out.calendar = {
      events: safeParse<any[]>("jee_cal_events", []),
      todayMarked: safeParse<any[]>("jee_today_marked", []),
    };
  }
  if (want("tasks")) {
    out.tasks = {
      items: safeParse<any[]>("jee_tasks", []),
      dailyRecords: safeParse<Record<string, any>>("jee_daily_records", {}),
    };
  }
  if (want("music")) {
    const playlists = safeParse<any[]>("jee_playlists", []);
    out.music = {
      playlistCount: playlists.length,
      playlists: playlists.map((p) => ({
        id: p.id,
        name: p.name,
        songCount: (p.songs || []).length,
        songs: (p.songs || []).map((s: any) => ({
          id: s.id,
          title: s.title,
          artist: s.artist,
          youtubeId: s.youtubeId,
          url: s.url,
          duration: s.duration,
        })),
      })),
    };
  }
  if (want("saves")) {
    const subjects = safeParse<any[]>("jee_saves_subjects_v1", []);
    const questions = safeParse<Record<string, any[]>>("jee_saves_questions_v1", {});
    const bookmarks = safeParse<any[]>("jee_saves_bookmarks_v1", []);
    out.saves = { subjects, questionsBySource: questions, bookmarkFolders: bookmarks };
  }
  if (want("pdf")) {
    out.pdfSections = safeParse<any[]>("jee_pdf_sections_v3", []);
  }
  if (want("video")) {
    const vidSections = safeParse<any[]>("vid_sections_v1", []);
    const legacyVid = safeParse<any[]>("jee_vid_sections_v1", []);
    out.video = {
      sections: vidSections.length > 0 ? vidSections : legacyVid,
      notesKeys: Object.keys(safeParse<Record<string, any>>("vid_notes_v1", {})),
    };
  }
  if (want("tags")) {
    out.tags = safeParse<any[]>("jee_tags", []);
  }
  if (want("timers")) {
    out.timers = safeParse<any[]>("jee_tm_timers", []);
    out.alarms = safeParse<any[]>("jee_tm_alarms", []);
  }
  if (want("water")) {
    out.water = {
      day: safeParse<any>("jee_water_day_v1", {}),
      settings: safeParse<any>("jee_water_settings_v1", {}),
    };
  }
  if (want("quizzes")) {
    out.quizzes = {
      results: safeParse<any[]>("jee_quiz_results", []),
      savedQuizzes: safeParse<any[]>("jee_saved_quizzes_v1", []),
    };
  }
  return out;
}

function handleManageCalendar(args: Record<string, any>) {
  const action = args.action;
  const events = safeParse<any[]>("jee_cal_events", []);
  const marked = safeParse<any[]>("jee_today_marked", []);

  if (action === "list") {
    return { count: events.length, events, markedToday: marked };
  }

  if (action === "add") {
    if (!args.title) throw new Error("Missing event title");
    const dateStr = parseDateInput(args.date);
    const start = args.startIso || buildLocalIsoDateTime(dateStr, args.startTime || "09:00");
    const end = args.endIso || buildLocalIsoDateTime(dateStr, args.endTime || "10:00");
    const newEvent = {
      id: genId("ev"),
      title: String(args.title).trim(),
      description: args.description || "",
      start,
      end,
      color: args.color || "#3b82f6",
      recurrence: args.recurrence || "none",
      tags: Array.isArray(args.tags) ? args.tags : [],
    };
    const next = [...events, newEvent];
    setAppStorage("jee_cal_events", next);
    return { added: newEvent, totalEvents: next.length };
  }

  if (action === "add_batch") {
    const batch = Array.isArray(args.events) ? args.events : [];
    if (batch.length === 0) throw new Error("Missing events array for add_batch");
    const palette = ["#3b82f6", "#10b981", "#f59e0b", "#ec4899", "#8b5cf6", "#06b6d4", "#f43f5e", "#84cc16"];
    const created = batch.map((item: any, idx: number) => {
      const dateStr = parseDateInput(item.date || args.date);
      const start = item.startIso || buildLocalIsoDateTime(dateStr, item.startTime || "09:00");
      const end = item.endIso || buildLocalIsoDateTime(dateStr, item.endTime || "10:00");
      return {
        id: genId("ev"),
        title: String(item.title || `Event ${idx + 1}`).trim(),
        description: item.description || "",
        start,
        end,
        color: item.color || palette[idx % palette.length],
        recurrence: item.recurrence || "none",
        tags: Array.isArray(item.tags) ? item.tags : [],
      };
    });
    const next = [...events, ...created];
    setAppStorage("jee_cal_events", next);
    return { addedCount: created.length, added: created, totalEvents: next.length };
  }

  if (action === "clear") {
    const removedCount = events.length;
    setAppStorage("jee_cal_events", []);
    setAppStorage("jee_today_marked", []);
    return { deletedCount: removedCount, remainingEvents: 0 };
  }

  if (action === "delete_matching") {
    const targetDate = args.date ? parseDateInput(args.date) : null;
    const matchTitle = args.matchTitle ? String(args.matchTitle).toLowerCase() : null;
    const kept: any[] = [];
    const removed: any[] = [];
    for (const ev of events) {
      const matchesDate = targetDate ? (ev.start || "").startsWith(targetDate) : true;
      const matchesTitle = matchTitle ? (ev.title || "").toLowerCase().includes(matchTitle) : true;
      if (matchesDate && matchesTitle && (targetDate || matchTitle)) {
        removed.push(ev);
      } else {
        kept.push(ev);
      }
    }
    setAppStorage("jee_cal_events", kept);
    return { deletedCount: removed.length, deleted: removed, remainingEvents: kept.length };
  }

  const findIndex = () => {
    if (args.eventId) return events.findIndex((e) => e.id === args.eventId);
    if (args.matchTitle) {
      const q = String(args.matchTitle).toLowerCase();
      return events.findIndex((e) => (e.title || "").toLowerCase().includes(q));
    }
    return -1;
  };

  if (action === "update") {
    const idx = findIndex();
    if (idx === -1) throw new Error("Calendar event not found.");
    const existing = events[idx];
    const dateStr = args.date ? parseDateInput(args.date) : (existing.start || "").slice(0, 10) || getLocalDateStr();
    const updated = {
      ...existing,
      ...(args.title !== undefined ? { title: String(args.title) } : {}),
      ...(args.description !== undefined ? { description: String(args.description) } : {}),
      ...(args.color !== undefined ? { color: String(args.color) } : {}),
      ...(args.recurrence !== undefined ? { recurrence: args.recurrence } : {}),
      ...(args.tags !== undefined ? { tags: args.tags } : {}),
      ...(args.startIso ? { start: args.startIso } : args.startTime ? { start: buildLocalIsoDateTime(dateStr, args.startTime) } : {}),
      ...(args.endIso ? { end: args.endIso } : args.endTime ? { end: buildLocalIsoDateTime(dateStr, args.endTime) } : {}),
    };
    const next = [...events];
    next[idx] = updated;
    setAppStorage("jee_cal_events", next);
    return { updated };
  }

  if (action === "delete") {
    const idx = findIndex();
    if (idx === -1) throw new Error("Calendar event not found.");
    const [removed] = events.splice(idx, 1);
    setAppStorage("jee_cal_events", events);
    return { deleted: removed, remainingEvents: events.length };
  }

  if (action === "mark_status") {
    const idx = findIndex();
    if (idx === -1) throw new Error("Calendar event not found.");
    const target = events[idx];
    const today = getLocalDateStr();
    const filtered = marked.filter(
      (m) => !(m.eventId === target.id && getLocalDateStr(new Date(m.timestamp)) === today)
    );
    const nextMarked = [
      ...filtered,
      { eventId: target.id, status: args.status || "done", timestamp: Date.now() },
    ];
    setAppStorage("jee_today_marked", nextMarked);
    return { event: target.title, status: args.status || "done" };
  }

  throw new Error(`Unsupported calendar action: ${action}`);
}

function handleManageTasks(args: Record<string, any>) {
  const action = args.action;
  const tasks = safeParse<any[]>("jee_tasks", []);

  if (action === "list") {
    return { count: tasks.length, tasks };
  }

  if (action === "add") {
    if (!args.title) throw new Error("Missing task title");
    const newTask = {
      id: genId("task"),
      title: String(args.title).trim(),
      priority: args.priority || "Medium",
      completed: Boolean(args.completed),
      progress: typeof args.progress === "number" ? args.progress : args.completed ? 100 : 0,
      createdDate: getLocalDateStr(),
      recurrence: args.recurrence || "none",
      deadlineMonth: args.deadlineMonth || undefined,
      tags: Array.isArray(args.tags) ? args.tags : [],
    };
    const next = [...tasks, newTask];
    setAppStorage("jee_tasks", next);
    return { added: newTask, totalTasks: next.length };
  }

  const findIndex = () => {
    if (args.taskId) return tasks.findIndex((t) => t.id === args.taskId);
    if (args.matchTitle) {
      const q = String(args.matchTitle).toLowerCase();
      return tasks.findIndex((t) => (t.title || "").toLowerCase().includes(q));
    }
    return -1;
  };

  if (action === "update" || action === "toggle_complete") {
    const idx = findIndex();
    if (idx === -1) throw new Error("Task not found.");
    const existing = tasks[idx];
    const nextCompleted =
      action === "toggle_complete"
        ? args.completed !== undefined
          ? Boolean(args.completed)
          : !existing.completed
        : args.completed !== undefined
        ? Boolean(args.completed)
        : existing.completed;
    const updated = {
      ...existing,
      ...(args.title !== undefined ? { title: String(args.title) } : {}),
      ...(args.priority !== undefined ? { priority: args.priority } : {}),
      ...(args.deadlineMonth !== undefined ? { deadlineMonth: args.deadlineMonth } : {}),
      ...(args.recurrence !== undefined ? { recurrence: args.recurrence } : {}),
      ...(args.tags !== undefined ? { tags: args.tags } : {}),
      completed: nextCompleted,
      progress:
        typeof args.progress === "number"
          ? args.progress
          : nextCompleted
          ? 100
          : existing.progress === 100
          ? 0
          : existing.progress || 0,
    };
    const next = [...tasks];
    next[idx] = updated;
    setAppStorage("jee_tasks", next);
    return { updated };
  }

  if (action === "delete") {
    const idx = findIndex();
    if (idx === -1) throw new Error("Task not found.");
    const [removed] = tasks.splice(idx, 1);
    setAppStorage("jee_tasks", tasks);
    return { deleted: removed, remainingTasks: tasks.length };
  }

  throw new Error(`Unsupported tasks action: ${action}`);
}

async function resolveYouTubePlaylist(
  queryOrUrl: string,
  signal?: AbortSignal
): Promise<{
  playlistId: string;
  playlistUrl: string;
  name: string;
  tracks: { title: string; artist: string; thumbnail: string; duration: number; youtubeId: string }[];
}> {
  const q = String(queryOrUrl || "").trim();
  if (!q) throw new Error("Missing YouTube playlist URL or search query.");

  // 1. Primary: backend /api/yt-playlist-search
  try {
    const res = await fetch(`/api/yt-playlist-search?q=${encodeURIComponent(q)}`, { signal });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.tracks) && data.tracks.length > 0) {
        const listId =
          data.playlistId ||
          String(data.playlistUrl || "").match(/[?&]list=([a-zA-Z0-9_-]+)/)?.[1] ||
          `pl_${Date.now()}`;
        return {
          playlistId: listId,
          playlistUrl: data.playlistUrl || `https://www.youtube.com/playlist?list=${listId}`,
          name: data.name || q,
          tracks: data.tracks,
        };
      }
    }
  } catch {}

  // 2. Fallback: extract or web-search playlist ID, then scrape via /api/media-info or client-side CORS scraper
  let listId =
    q.match(/[?&]list=([a-zA-Z0-9_-]+)/)?.[1] ||
    (/^(PL|UU|LL|OL)[a-zA-Z0-9_-]{10,}$/.test(q) ? q : "");

  if (!listId) {
    try {
      const toolRes = await fetch("/api/agent/tool", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tool: "web_search",
          args: { query: `site:youtube.com/playlist ${q}`, maxResults: 5 },
        }),
        signal,
      });
      const json = await toolRes.json();
      const results = json?.data?.results || [];
      for (const r of results) {
        const m = String(r.url || "").match(/[?&]list=([a-zA-Z0-9_-]+)/);
        if (m) {
          listId = m[1];
          break;
        }
      }
    } catch {}
  }

  if (listId) {
    const playlistUrl = `https://www.youtube.com/playlist?list=${listId}`;
    try {
      const infoRes = await fetch(`/api/media-info?url=${encodeURIComponent(playlistUrl)}`, { signal });
      if (infoRes.ok) {
        const infoJson = await infoRes.json();
        if (Array.isArray(infoJson?.tracks) && infoJson.tracks.length > 0) {
          return {
            playlistId: listId,
            playlistUrl,
            name: infoJson.name || q,
            tracks: infoJson.tracks,
          };
        }
      }
    } catch {}

    try {
      const clientRes = await fetchPlaylistClientSide(listId);
      if (Array.isArray(clientRes?.tracks) && clientRes.tracks.length > 0) {
        return {
          playlistId: listId,
          playlistUrl,
          name: clientRes.name || q,
          tracks: clientRes.tracks,
        };
      }
    } catch {}
  }

  // 3. Final fallback: /api/yt-search for matching videos
  try {
    const ytRes = await fetch(`/api/yt-search?q=${encodeURIComponent(q)}`, { signal });
    if (ytRes.ok) {
      const ytData = await ytRes.json();
      if (Array.isArray(ytData?.results) && ytData.results.length > 0) {
        const tracks = ytData.results
          .filter((v: any) => v.videoId)
          .map((v: any) => ({
            title: v.title || "YouTube Video",
            artist: v.author || "YouTube",
            thumbnail: v.thumbnail || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
            duration: Number(v.length_seconds) || 0,
            youtubeId: v.videoId,
          }));
        if (tracks.length > 0) {
          return {
            playlistId: `search_${Date.now()}`,
            playlistUrl: `https://www.youtube.com/watch?v=${tracks[0].youtubeId}`,
            name: q,
            tracks,
          };
        }
      }
    }
  } catch {}

  throw new Error(`Could not find YouTube playlist or videos for "${q}".`);
}

function rememberLastPlaylist(pl: { id?: string; name?: string } | null | undefined) {
  if (!pl?.id) return;
  try {
    window.sessionStorage.setItem(LAST_PLAYLIST_SESSION_KEY, JSON.stringify({ id: pl.id, name: pl.name || "" }));
  } catch {}
}

function getRememberedPlaylist(): { id?: string; name?: string } | null {
  try {
    const raw = window.sessionStorage.getItem(LAST_PLAYLIST_SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

const PRONOUN_PLAYLIST_RE = /^(?:that|this|the|same|it|current|above|last)(?:\s+playlist|\s+folder)?$/i;

function resolvePlaylistIndex(playlists: any[], playlistId?: string, playlistName?: string): number {
  if (playlistId) {
    const idx = playlists.findIndex((p) => p.id === playlistId);
    if (idx !== -1) return idx;
  }
  if (playlistName) {
    const trimmed = String(playlistName).trim();
    if (PRONOUN_PLAYLIST_RE.test(trimmed)) {
      const rem = getRememberedPlaylist();
      if (rem?.id) {
        const idx = playlists.findIndex((p) => p.id === rem.id);
        if (idx !== -1) return idx;
      }
      return playlists.length > 0 ? playlists.length - 1 : -1;
    }
    const q = trimmed.toLowerCase();
    const exact = playlists.findIndex((p) => (p.name || "").trim().toLowerCase() === q);
    if (exact !== -1) return exact;
    const partial = playlists.findIndex((p) => (p.name || "").toLowerCase().includes(q));
    if (partial !== -1) return partial;
    return -1;
  }
  const rem = getRememberedPlaylist();
  if (rem?.id) {
    const idx = playlists.findIndex((p) => p.id === rem.id);
    if (idx !== -1) return idx;
  }
  return playlists.length > 0 ? 0 : -1;
}

function findSongIndex(songs: any[], songId?: string, title?: string): number {
  if (songId) {
    const idx = songs.findIndex((s) => s.id === songId);
    if (idx !== -1) return idx;
  }
  if (title) {
    const q = String(title).trim().toLowerCase();
    const exact = songs.findIndex((s) => (s.title || "").trim().toLowerCase() === q);
    if (exact !== -1) return exact;
    return songs.findIndex((s) => (s.title || "").toLowerCase().includes(q));
  }
  return -1;
}

async function handleManageMusic(args: Record<string, any>, signal?: AbortSignal) {
  const action = args.action;
  const playlists = safeParse<any[]>("jee_playlists", [{ id: "default", name: "Favorites", songs: [] }]);

  if (action === "list") {
    return {
      count: playlists.length,
      playlists: playlists.map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description || "",
        songs: p.songs || [],
      })),
    };
  }

  const findPlaylistIndex = () => resolvePlaylistIndex(playlists, args.playlistId, args.playlistName);

  if (action === "create_playlist") {
    const name = String(args.playlistName || args.newName || "New Playlist").trim();
    const existingIdx = playlists.findIndex((p) => (p.name || "").trim().toLowerCase() === name.toLowerCase());
    if (existingIdx !== -1) {
      rememberLastPlaylist(playlists[existingIdx]);
      return { created: playlists[existingIdx], alreadyExisted: true };
    }
    const newPl = { id: genId("pl"), name, description: args.description || undefined, songs: [] };
    const next = [...playlists, newPl];
    setAppStorage("jee_playlists", next);
    rememberLastPlaylist(newPl);
    return { created: newPl };
  }

  if (action === "rename_playlist" || action === "update_playlist") {
    const idx = findPlaylistIndex();
    if (idx === -1) throw new Error("Playlist not found.");
    const next = [...playlists];
    next[idx] = {
      ...next[idx],
      ...(args.newName ? { name: String(args.newName).trim() } : {}),
      ...(args.description !== undefined ? { description: String(args.description) } : {}),
      ...(args.coverUrl !== undefined ? { coverUrl: args.coverUrl } : {}),
    };
    setAppStorage("jee_playlists", next);
    rememberLastPlaylist(next[idx]);
    return { updatedPlaylist: next[idx] };
  }

  if (action === "auto_describe_playlist") {
    const idx = findPlaylistIndex();
    if (idx === -1) throw new Error("Playlist not found.");
    const pl = playlists[idx];
    const songs = pl.songs || [];
    const artists = Array.from(new Set(songs.map((s: any) => s.artist).filter(Boolean))).slice(0, 5);
    const titles = songs.slice(0, 4).map((s: any) => s.title).filter(Boolean);
    const desc =
      songs.length === 0
        ? `Empty playlist "${pl.name}" ready for tracks.`
        : `${songs.length} tracks featuring ${artists.length > 0 ? artists.join(", ") : "curated artists"} — including ${titles.join(", ")}${songs.length > 4 ? ", and more" : ""}.`;
    const next = [...playlists];
    next[idx] = { ...pl, description: desc };
    setAppStorage("jee_playlists", next);
    rememberLastPlaylist(next[idx]);
    return { playlist: pl.name, description: desc };
  }

  if (action === "reorder_playlists") {
    const idx = findPlaylistIndex();
    if (idx === -1) throw new Error("Playlist not found.");
    const next = [...playlists];
    const [pl] = next.splice(idx, 1);
    const pos = args.position;
    let targetPos = idx;
    if (pos === "top" || pos === "first") targetPos = 0;
    else if (pos === "bottom" || pos === "last") targetPos = next.length;
    else if (typeof pos === "number" || /^\d+$/.test(String(pos))) {
      targetPos = Math.max(0, Math.min(next.length, Number(pos) - 1));
    }
    next.splice(targetPos, 0, pl);
    setAppStorage("jee_playlists", next);
    rememberLastPlaylist(pl);
    return { playlist: pl.name, newPosition: targetPos + 1 };
  }

  if (action === "import_yt_playlist") {
    const q = String(args.url || args.query || "").trim();
    const data = await resolveYouTubePlaylist(q, signal);
    const targetName = String(args.playlistName || data.name || "Imported Playlist").trim();
    let idx = playlists.findIndex((p) => (p.name || "").trim().toLowerCase() === targetName.toLowerCase());
    if (idx === -1) {
      playlists.push({ id: genId("pl"), name: targetName, coverUrl: data.tracks[0]?.thumbnail, songs: [] });
      idx = playlists.length - 1;
    }
    const newSongs = data.tracks.map((t: any) => ({
      id: genId("song"),
      title: t.title || "YouTube Track",
      artist: t.artist || "YouTube",
      youtubeId: t.youtubeId,
      url: `yt:${t.youtubeId}`,
      coverUrl: t.thumbnail || `https://i.ytimg.com/vi/${t.youtubeId}/hqdefault.jpg`,
      duration: Number(t.duration) || undefined,
      isLocal: false,
    }));
    playlists[idx] = {
      ...playlists[idx],
      coverUrl: playlists[idx].coverUrl || newSongs[0]?.coverUrl,
      songs: [...(playlists[idx].songs || []), ...newSongs],
    };
    setAppStorage("jee_playlists", playlists);
    rememberLastPlaylist(playlists[idx]);
    return {
      playlist: playlists[idx].name,
      playlistUrl: data.playlistUrl,
      addedCount: newSongs.length,
      sampleTracks: newSongs.slice(0, 5).map((s: any) => s.title),
    };
  }

  if (action === "delete_playlist") {
    const idx = findPlaylistIndex();
    if (idx === -1) throw new Error("Playlist not found.");
    const [removed] = playlists.splice(idx, 1);
    setAppStorage("jee_playlists", playlists);
    return { deleted: removed };
  }

  if (action === "search_and_add_song") {
    const query = String(args.query || args.title || "").trim();
    if (!query) throw new Error("Missing search query for song.");

    let ytResult: any = null;
    try {
      const res = await fetch(`/api/yt-search?q=${encodeURIComponent(query)}`, { signal });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.results) && data.results.length > 0) {
          ytResult = data.results[0];
        }
      }
    } catch {}

    if (!ytResult) {
      const toolRes = await fetch("/api/agent/tool", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tool: "research_youtube", args: { query } }),
        signal,
      });
      const json = await toolRes.json();
      const first = json?.data?.videos?.[0] || json?.data?.results?.[0];
      if (first) {
        const vidMatch = String(first.url || first.videoId || "").match(/(?:v=|youtu\.be\/)([^&#]+)/);
        ytResult = {
          videoId: first.videoId || (vidMatch ? vidMatch[1] : ""),
          title: first.title || query,
          author: first.channel || first.author || "YouTube",
          thumbnail: first.thumbnail || "",
          length_seconds: first.length_seconds || 0,
        };
      }
    }

    if (!ytResult || !ytResult.videoId) {
      throw new Error(`Could not find YouTube track for "${query}".`);
    }

    let idx = findPlaylistIndex();
    const rawPlName = String(args.playlistName || "").trim();
    if (idx === -1 && args.createIfMissing !== false && rawPlName && !PRONOUN_PLAYLIST_RE.test(rawPlName)) {
      const newPl = { id: genId("pl"), name: rawPlName, songs: [] };
      playlists.push(newPl);
      idx = playlists.length - 1;
    } else if (idx === -1) {
      throw new Error(`Playlist "${args.playlistName || "target"}" not found.`);
    }

    const newSong = {
      id: genId("song"),
      title: ytResult.title || query,
      artist: ytResult.author || "YouTube",
      youtubeId: ytResult.videoId,
      url: `yt:${ytResult.videoId}`,
      coverUrl: ytResult.thumbnail || `https://i.ytimg.com/vi/${ytResult.videoId}/hqdefault.jpg`,
      duration: Number(ytResult.length_seconds) || undefined,
      tags: Array.isArray(args.tags) ? args.tags : undefined,
      description: args.description || undefined,
      isLocal: false,
    };

    const next = [...playlists];
    next[idx] = {
      ...next[idx],
      songs: [...(next[idx].songs || []), newSong],
    };
    setAppStorage("jee_playlists", next);
    rememberLastPlaylist(next[idx]);

    if (args.autoPlay) {
      window.dispatchEvent(
        new CustomEvent(MUSIC_CONTROL_EVENT, {
          detail: { command: "play", song: newSong, playlistId: next[idx].id },
        })
      );
    }

    return {
      playlist: next[idx].name,
      playlistId: next[idx].id,
      addedSong: newSong,
      autoPlayed: Boolean(args.autoPlay),
    };
  }

  if (action === "add_song") {
    let idx = findPlaylistIndex();
    const rawPlName = String(args.playlistName || "").trim();
    if (idx === -1 && args.createIfMissing !== false && rawPlName && !PRONOUN_PLAYLIST_RE.test(rawPlName)) {
      const newPl = { id: genId("pl"), name: rawPlName, songs: [] };
      playlists.push(newPl);
      idx = playlists.length - 1;
    }
    if (idx === -1) throw new Error("Playlist not found.");

    const ytId = args.youtubeId || (args.url?.match(/(?:v=|youtu\.be\/)([^&#]+)/)?.[1] ?? undefined);
    const newSong = {
      id: genId("song"),
      title: String(args.title || "Untitled Track"),
      artist: String(args.artist || "Unknown"),
      description: args.description || undefined,
      tags: Array.isArray(args.tags) ? args.tags : undefined,
      youtubeId: ytId,
      url: args.url || (ytId ? `yt:${ytId}` : ""),
      coverUrl: args.coverUrl || (ytId ? `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg` : undefined),
      duration: args.duration,
      isLocal: false,
    };
    const next = [...playlists];
    next[idx] = { ...next[idx], songs: [...(next[idx].songs || []), newSong] };
    setAppStorage("jee_playlists", next);
    rememberLastPlaylist(next[idx]);
    if (args.autoPlay) {
      window.dispatchEvent(
        new CustomEvent(MUSIC_CONTROL_EVENT, {
          detail: { command: "play", song: newSong, playlistId: next[idx].id },
        })
      );
    }
    return { playlist: next[idx].name, addedSong: newSong };
  }

  if (action === "remove_song") {
    const idx = findPlaylistIndex();
    if (idx === -1) throw new Error("Playlist not found.");
    const pl = playlists[idx];
    const songs = [...(pl.songs || [])];
    const sIdx = findSongIndex(songs, args.songId, args.title);
    if (sIdx === -1) throw new Error("Song not found in playlist.");
    const [removed] = songs.splice(sIdx, 1);
    const next = [...playlists];
    next[idx] = { ...pl, songs };
    setAppStorage("jee_playlists", next);
    return { playlist: pl.name, removedSong: removed };
  }

  if (action === "update_song") {
    let idx = findPlaylistIndex();
    let pl = idx !== -1 ? playlists[idx] : null;
    let sIdx = pl ? findSongIndex(pl.songs || [], args.songId, args.title) : -1;

    // Fallback: search across all playlists if not found in specified/default playlist
    if (sIdx === -1) {
      for (let i = 0; i < playlists.length; i++) {
        const foundIdx = findSongIndex(playlists[i].songs || [], args.songId, args.title);
        if (foundIdx !== -1) {
          idx = i;
          pl = playlists[i];
          sIdx = foundIdx;
          break;
        }
      }
    }
    if (idx === -1 || !pl || sIdx === -1) throw new Error("Song not found.");

    const songs = [...(pl.songs || [])];
    const existing = songs[sIdx];
    const mergedTags = Array.isArray(args.tags)
      ? args.tags
      : Array.isArray(args.addTags)
      ? Array.from(new Set([...(existing.tags || []), ...args.addTags]))
      : existing.tags;

    songs[sIdx] = {
      ...existing,
      ...(args.newTitle || args.newName ? { title: String(args.newTitle || args.newName).trim() } : {}),
      ...(args.artist !== undefined ? { artist: String(args.artist).trim() } : {}),
      ...(args.description !== undefined ? { description: String(args.description) } : {}),
      ...(mergedTags !== undefined ? { tags: mergedTags } : {}),
      ...(args.coverUrl ? { coverUrl: args.coverUrl } : {}),
    };
    const next = [...playlists];
    next[idx] = { ...pl, songs };
    setAppStorage("jee_playlists", next);
    rememberLastPlaylist(next[idx]);
    return { playlist: pl.name, updatedSong: songs[sIdx] };
  }

  if (action === "move_song") {
    let srcIdx = args.playlistName || args.playlistId
      ? resolvePlaylistIndex(playlists, args.playlistId, args.playlistName)
      : -1;
    let sIdx = -1;
    if (srcIdx !== -1) {
      sIdx = findSongIndex(playlists[srcIdx].songs || [], args.songId, args.title);
    }
    if (sIdx === -1) {
      for (let i = 0; i < playlists.length; i++) {
        const found = findSongIndex(playlists[i].songs || [], args.songId, args.title);
        if (found !== -1) {
          srcIdx = i;
          sIdx = found;
          break;
        }
      }
    }
    if (srcIdx === -1 || sIdx === -1) throw new Error("Source song not found.");

    let dstIdx = resolvePlaylistIndex(playlists, args.targetPlaylistId, args.targetPlaylistName);
    if (dstIdx === -1 && args.targetPlaylistName && !PRONOUN_PLAYLIST_RE.test(args.targetPlaylistName)) {
      const newPl = { id: genId("pl"), name: String(args.targetPlaylistName).trim(), songs: [] };
      playlists.push(newPl);
      dstIdx = playlists.length - 1;
    }
    if (dstIdx === -1) throw new Error("Destination playlist not found.");

    const srcPl = playlists[srcIdx];
    const [song] = srcPl.songs.splice(sIdx, 1);
    playlists[dstIdx].songs = [...(playlists[dstIdx].songs || []), song];

    let deletedSource: any = null;
    if (args.deleteSourcePlaylist && srcIdx !== dstIdx) {
      deletedSource = playlists.splice(srcIdx, 1)[0];
    }

    setAppStorage("jee_playlists", playlists);
    const finalDst = playlists.find((p) => p.id === (deletedSource ? playlists.find((x) => x.name === args.targetPlaylistName)?.id : playlists[dstIdx]?.id)) || playlists[0];
    rememberLastPlaylist(finalDst);

    return {
      movedSong: song,
      fromPlaylist: srcPl.name,
      toPlaylist: finalDst?.name || args.targetPlaylistName,
      deletedSourcePlaylist: deletedSource?.name || null,
    };
  }

  if (action === "reorder_song") {
    let idx = findPlaylistIndex();
    let sIdx = idx !== -1 ? findSongIndex(playlists[idx].songs || [], args.songId, args.title) : -1;
    if (sIdx === -1) {
      for (let i = 0; i < playlists.length; i++) {
        const found = findSongIndex(playlists[i].songs || [], args.songId, args.title);
        if (found !== -1) {
          idx = i;
          sIdx = found;
          break;
        }
      }
    }
    if (idx === -1 || sIdx === -1) throw new Error("Song not found in playlist.");

    const songs = [...(playlists[idx].songs || [])];
    const [song] = songs.splice(sIdx, 1);
    let targetPos = sIdx;
    const pos = args.position;
    if (pos === "top" || pos === "first") targetPos = 0;
    else if (pos === "bottom" || pos === "last") targetPos = songs.length;
    else if (pos === "up") targetPos = Math.max(0, sIdx - 1);
    else if (pos === "down") targetPos = Math.min(songs.length, sIdx + 1);
    else if (typeof pos === "number" || /^\d+$/.test(String(pos))) {
      targetPos = Math.max(0, Math.min(songs.length, Number(pos) - 1));
    }
    songs.splice(targetPos, 0, song);
    playlists[idx] = { ...playlists[idx], songs };
    setAppStorage("jee_playlists", playlists);
    rememberLastPlaylist(playlists[idx]);
    return { playlist: playlists[idx].name, song: song.title, newPosition: targetPos + 1 };
  }

  if (action === "play_song" || action === "player_control") {
    const cmd = args.playbackCommand || "play";
    if (cmd === "set_volume" && typeof args.volume === "number") {
      const normalized = args.volume > 1 ? args.volume / 100 : args.volume;
      window.dispatchEvent(new CustomEvent(MUSIC_CONTROL_EVENT, { detail: { command: "set_volume", volume: normalized } }));
      return { command: "set_volume", volume: normalized };
    }
    if (cmd === "volume_delta" && typeof args.delta === "number") {
      const normalizedDelta = Math.abs(args.delta) > 1 ? args.delta / 100 : args.delta;
      window.dispatchEvent(new CustomEvent(MUSIC_CONTROL_EVENT, { detail: { command: "volume_delta", delta: normalizedDelta } }));
      return { command: "volume_delta", delta: normalizedDelta };
    }
    if (cmd === "seek_delta" || cmd === "seek_to" || cmd === "loop_ab" || cmd === "repeat" || cmd === "shuffle" || cmd === "expand" || cmd === "minimize" || cmd === "mute" || cmd === "stop" || cmd === "pause" || cmd === "toggle" || cmd === "next" || cmd === "prev") {
      window.dispatchEvent(
        new CustomEvent(MUSIC_CONTROL_EVENT, {
          detail: {
            command: cmd,
            delta: args.delta,
            positionSec: args.positionSec,
            loopAB: args.loopAB ?? null,
            repeatMode: args.repeatMode,
            shuffle: args.shuffle,
          },
        })
      );
      return { command: cmd, applied: true };
    }
    if (!args.title && !args.songId) {
      window.dispatchEvent(new CustomEvent(MUSIC_CONTROL_EVENT, { detail: { command: "play" } }));
      return { command: "play" };
    }
    let idx = findPlaylistIndex();
    let sIdx = idx !== -1 ? findSongIndex(playlists[idx].songs || [], args.songId, args.title) : -1;
    if (sIdx === -1) {
      for (let i = 0; i < playlists.length; i++) {
        const found = findSongIndex(playlists[i].songs || [], args.songId, args.title);
        if (found !== -1) {
          idx = i;
          sIdx = found;
          break;
        }
      }
    }
    if (idx === -1 || sIdx === -1) throw new Error("Song not found to play.");
    const song = playlists[idx].songs[sIdx];
    window.dispatchEvent(
      new CustomEvent(MUSIC_CONTROL_EVENT, {
        detail: { command: "play", song, playlistId: playlists[idx].id },
      })
    );
    rememberLastPlaylist(playlists[idx]);
    return { playing: song.title, playlist: playlists[idx].name };
  }

  throw new Error(`Unsupported music action: ${action}`);
}

function handleManageSaves(args: Record<string, any>) {
  const action = args.action;
  const subjects = safeParse<any[]>("jee_saves_subjects_v1", []);
  const allQuestions = safeParse<Record<string, any[]>>("jee_saves_questions_v1", {});
  const bookmarks = safeParse<any[]>("jee_saves_bookmarks_v1", []);

  if (action === "list") {
    return { subjects, questionsBySource: allQuestions, bookmarkFolders: bookmarks };
  }

  if (action === "create_subject") {
    const subj = { id: genId("subj"), name: String(args.subjectName || "New Subject"), chapters: [] };
    const next = [...subjects, subj];
    setAppStorage("jee_saves_subjects_v1", next);
    return { createdSubject: subj };
  }

  if (action === "delete_subject") {
    const next = subjects.filter(
      (s) => s.id !== args.subjectId && s.name.toLowerCase() !== String(args.subjectName || "").toLowerCase()
    );
    setAppStorage("jee_saves_subjects_v1", next);
    return { remainingSubjects: next.length };
  }

  if (action === "create_chapter") {
    const sIdx = subjects.findIndex(
      (s) => s.id === args.subjectId || s.name.toLowerCase() === String(args.subjectName || "").toLowerCase()
    );
    if (sIdx === -1) throw new Error("Subject not found.");
    const chap = { id: genId("chap"), name: String(args.chapterName || "New Chapter"), sources: [] };
    const next = [...subjects];
    next[sIdx] = { ...next[sIdx], chapters: [...(next[sIdx].chapters || []), chap] };
    setAppStorage("jee_saves_subjects_v1", next);
    return { createdChapter: chap };
  }

  if (action === "create_source") {
    const sIdx = subjects.findIndex(
      (s) => s.id === args.subjectId || s.name.toLowerCase() === String(args.subjectName || "").toLowerCase()
    );
    if (sIdx === -1) throw new Error("Subject not found.");
    const chapters = [...(subjects[sIdx].chapters || [])];
    const cIdx = chapters.findIndex(
      (c) => c.id === args.chapterId || c.name.toLowerCase() === String(args.chapterName || "").toLowerCase()
    );
    if (cIdx === -1) throw new Error("Chapter not found.");
    const src = { id: genId("src"), name: String(args.sourceName || "New Source") };
    chapters[cIdx] = { ...chapters[cIdx], sources: [...(chapters[cIdx].sources || []), src] };
    const next = [...subjects];
    next[sIdx] = { ...next[sIdx], chapters };
    setAppStorage("jee_saves_subjects_v1", next);
    return { createdSource: src };
  }

  if (action === "add_question") {
    const sourceId = args.sourceId || "default";
    const list = allQuestions[sourceId] || [];
    const q = {
      id: genId("sq"),
      questionText: args.questionText || "",
      answerText: args.answerText || "",
      status: args.status || "unsolved",
      createdAt: Date.now(),
      correctCount: 0,
      wrongCount: 0,
    };
    const next = { ...allQuestions, [sourceId]: [...list, q] };
    setAppStorage("jee_saves_questions_v1", next);
    return { addedQuestion: q, sourceId };
  }

  if (action === "update_question") {
    const sourceId = args.sourceId;
    const next = { ...allQuestions };
    for (const [sid, qList] of Object.entries(next)) {
      if (sourceId && sid !== sourceId) continue;
      const qIdx = qList.findIndex((q) => q.id === args.questionId);
      if (qIdx !== -1) {
        const updatedList = [...qList];
        updatedList[qIdx] = {
          ...updatedList[qIdx],
          ...(args.questionText !== undefined ? { questionText: args.questionText } : {}),
          ...(args.answerText !== undefined ? { answerText: args.answerText } : {}),
          ...(args.status !== undefined ? { status: args.status } : {}),
        };
        next[sid] = updatedList;
        setAppStorage("jee_saves_questions_v1", next);
        return { updatedQuestion: updatedList[qIdx] };
      }
    }
    throw new Error("Question not found.");
  }

  if (action === "delete_question") {
    const next = { ...allQuestions };
    for (const [sid, qList] of Object.entries(next)) {
      if (args.sourceId && sid !== args.sourceId) continue;
      const filtered = qList.filter((q) => q.id !== args.questionId);
      if (filtered.length !== qList.length) {
        next[sid] = filtered;
        setAppStorage("jee_saves_questions_v1", next);
        return { deletedQuestionId: args.questionId };
      }
    }
    throw new Error("Question not found.");
  }

  if (action === "create_bookmark_folder") {
    const folder = { id: genId("bm"), name: String(args.folderName || "Bookmarks"), items: [] };
    const next = [...bookmarks, folder];
    setAppStorage("jee_saves_bookmarks_v1", next);
    return { createdBookmarkFolder: folder };
  }

  throw new Error(`Unsupported saves action: ${action}`);
}

async function handleManagePdfAndVideo(args: Record<string, any>, signal?: AbortSignal) {
  const action = args.action;
  const pdfSections = safeParse<any[]>("jee_pdf_sections_v3", []);
  const vidSections = safeParse<any[]>("vid_sections_v1", []);
  const vidNotes = safeParse<Record<string, any[]>>("vid_notes_v1", {});
  const itemName = (x: any): string => String(x?.name ?? x?.title ?? "");

  const rememberLastVideo = (info: { id: string; name: string; kind: string }) => {
    try {
      window.sessionStorage.setItem("jee_ai_last_video", JSON.stringify(info));
    } catch {}
  };
  const getRememberedVideo = (): { id?: string; name?: string; kind?: string } | null => {
    try {
      const raw = window.sessionStorage.getItem("jee_ai_last_video");
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  };

  if (action === "list") {
    return { pdfSections, vidSections, vidNotesKeys: Object.keys(vidNotes) };
  }

  if (action === "search") {
    const q = String(args.query || args.matchName || args.title || "").toLowerCase();
    const pdfMatches: any[] = [];
    for (const sec of pdfSections) {
      if (itemName(sec).toLowerCase().includes(q)) pdfMatches.push({ kind: "pdf_section", id: sec.id, name: itemName(sec) });
      for (const sub of sec.subsections || []) {
        if (itemName(sub).toLowerCase().includes(q)) pdfMatches.push({ kind: "pdf_subsection", id: sub.id, sectionId: sec.id, name: itemName(sub), pdfUrl: sub.pdfUrl, pdfKey: sub.pdfKey });
        for (const subsub of sub.subsubsections || []) {
          if (itemName(subsub).toLowerCase().includes(q)) pdfMatches.push({ kind: "pdf_subsubsection", id: subsub.id, subId: sub.id, sectionId: sec.id, name: itemName(subsub), pdfUrl: subsub.pdfUrl, pdfKey: subsub.pdfKey });
        }
      }
    }
    const vidMatches: any[] = [];
    for (const sec of vidSections) {
      if (itemName(sec).toLowerCase().includes(q)) vidMatches.push({ kind: "video_section", id: sec.id, name: itemName(sec) });
      for (const sub of sec.subsections || []) {
        if (itemName(sub).toLowerCase().includes(q)) vidMatches.push({ kind: "video_subsection", id: sub.id, sectionId: sec.id, name: itemName(sub), video: sub.video });
        for (const subsub of sub.subsubsections || []) {
          if (itemName(subsub).toLowerCase().includes(q)) vidMatches.push({ kind: "video_subsubsection", id: subsub.id, subId: sub.id, sectionId: sec.id, name: itemName(subsub), video: subsub.video });
        }
      }
    }
    return { pdfMatches, vidMatches };
  }

  if (action === "open_video_file") {
    const q = String(args.matchName || args.title || args.query || "").trim().toLowerCase();
    let matchedLeaf: { id: string; name: string; kind: string; hasVideo: boolean } | null = null;
    for (const sec of vidSections) {
      for (const sub of sec.subsections || []) {
        if ((args.subId && sub.id === args.subId) || (q && itemName(sub).toLowerCase().includes(q))) {
          if (sub.video || !sub.subsubsections?.length) {
            matchedLeaf = { id: sub.id, name: itemName(sub), kind: "video_subsection", hasVideo: Boolean(sub.video) };
            break;
          }
        }
        for (const ss of sub.subsubsections || []) {
          if ((args.subSubId && ss.id === args.subSubId) || (q && itemName(ss).toLowerCase().includes(q))) {
            matchedLeaf = { id: ss.id, name: itemName(ss), kind: "video_subsubsection", hasVideo: Boolean(ss.video) };
            break;
          }
        }
        if (matchedLeaf) break;
      }
      if (matchedLeaf) break;
    }
    if (!matchedLeaf) throw new Error(`Video file "${args.matchName || args.title || args.query}" not found.`);

    rememberLastVideo(matchedLeaf);
    try {
      window.sessionStorage.setItem("jee_pending_open_video", JSON.stringify({ leafId: matchedLeaf.id, autoPlay: true }));
    } catch {}
    window.dispatchEvent(new CustomEvent(APP_NAVIGATE_EVENT, { detail: { route: "/video" } }));
    window.location.hash = "#/video";
    setTimeout(() => {
      window.dispatchEvent(new CustomEvent("jee-video-open", { detail: { leafId: matchedLeaf!.id, autoPlay: true } }));
    }, 80);
    return { opened: matchedLeaf };
  }

  if (action === "add_pdf_section") {
    const label = String(args.title || args.sectionName || "New Section").trim();
    const existing = pdfSections.find((s) => itemName(s).trim().toLowerCase() === label.toLowerCase());
    if (existing) {
      return { createdPdfSection: existing, alreadyExisted: true };
    }
    const sec = { id: genId("pdfsec"), name: label, expanded: true, description: args.description || undefined, subsections: [] };
    const next = [...pdfSections, sec];
    setAppStorage("jee_pdf_sections_v3", next);
    return { createdPdfSection: sec };
  }

  if (action === "add_pdf_subsection") {
    let idx = pdfSections.findIndex(
      (s) => s.id === args.sectionId || itemName(s).toLowerCase() === String(args.sectionName || "").toLowerCase()
    );
    if (idx === -1 && args.sectionName) {
      const sec = { id: genId("pdfsec"), name: String(args.sectionName).trim(), expanded: true, subsections: [] };
      pdfSections.push(sec);
      idx = pdfSections.length - 1;
    }
    if (idx === -1) throw new Error("PDF section not found.");
    const label = String(args.title || "New PDF").trim();
    const sub = {
      id: genId("pdfsub"),
      name: label,
      expanded: false,
      description: args.description || undefined,
      pdfUrl: args.url || undefined,
      subsubsections: [],
    };
    const next = [...pdfSections];
    next[idx] = { ...next[idx], subsections: [...(next[idx].subsections || []), sub] };
    setAppStorage("jee_pdf_sections_v3", next);
    return { createdPdfSubsection: sub };
  }

  if (action === "add_pdf_subsubsection") {
    const sIdx = pdfSections.findIndex(
      (s) => s.id === args.sectionId || itemName(s).toLowerCase() === String(args.sectionName || "").toLowerCase()
    );
    if (sIdx === -1) throw new Error("PDF section not found.");
    const subs = [...(pdfSections[sIdx].subsections || [])];
    const subIdx = subs.findIndex(
      (sub: any) => sub.id === args.subId || itemName(sub).toLowerCase() === String(args.subName || "").toLowerCase()
    );
    if (subIdx === -1) throw new Error("PDF subsection not found.");
    const label = String(args.title || "New Item").trim();
    const subsub = {
      id: genId("pdfsubsub"),
      name: label,
      description: args.description || undefined,
      pdfUrl: args.url || undefined,
    };
    subs[subIdx] = { ...subs[subIdx], subsubsections: [...(subs[subIdx].subsubsections || []), subsub] };
    const next = [...pdfSections];
    next[sIdx] = { ...next[sIdx], subsections: subs };
    setAppStorage("jee_pdf_sections_v3", next);
    return { createdPdfSubSubsection: subsub };
  }

  if (action === "rename_pdf_item") {
    const newTitle = String(args.newName || args.title || "").trim();
    if (!newTitle) throw new Error("Missing newName");
    const q = String(args.matchName || "").toLowerCase();
    let renamed = false;
    const next = pdfSections.map((s) => {
      if (s.id === args.sectionId || (q && itemName(s).toLowerCase().includes(q) && !args.subId && !args.subSubId)) {
        renamed = true;
        return { ...s, name: newTitle };
      }
      return {
        ...s,
        subsections: (s.subsections || []).map((sub: any) => {
          if (sub.id === args.subId || (q && itemName(sub).toLowerCase().includes(q) && !args.subSubId)) {
            renamed = true;
            return { ...sub, name: newTitle };
          }
          return {
            ...sub,
            subsubsections: (sub.subsubsections || []).map((ss: any) => {
              if (ss.id === args.subSubId || (q && itemName(ss).toLowerCase().includes(q))) {
                renamed = true;
                return { ...ss, name: newTitle };
              }
              return ss;
            }),
          };
        }),
      };
    });
    if (!renamed) throw new Error("PDF item not found to rename.");
    setAppStorage("jee_pdf_sections_v3", next);
    return { renamedTo: newTitle };
  }

  if (action === "delete_pdf_item") {
    if (args.subSubId) {
      const next = pdfSections.map((s) => ({
        ...s,
        subsections: (s.subsections || []).map((sub: any) => ({
          ...sub,
          subsubsections: (sub.subsubsections || []).filter((ss: any) => ss.id !== args.subSubId),
        })),
      }));
      setAppStorage("jee_pdf_sections_v3", next);
      return { deletedSubSubId: args.subSubId };
    }
    if (args.subId) {
      const next = pdfSections.map((s) => ({
        ...s,
        subsections: (s.subsections || []).filter((sub: any) => sub.id !== args.subId),
      }));
      setAppStorage("jee_pdf_sections_v3", next);
      return { deletedSubId: args.subId };
    }
    const next = pdfSections.filter((s) => s.id !== args.sectionId);
    setAppStorage("jee_pdf_sections_v3", next);
    return { deletedSectionId: args.sectionId };
  }

  if (action === "extract_pdf_text") {
    const q = String(args.matchName || args.title || args.query || "").toLowerCase();
    let targetItem: any = null;
    for (const sec of pdfSections) {
      for (const sub of sec.subsections || []) {
        if ((args.subId && sub.id === args.subId) || (q && itemName(sub).toLowerCase().includes(q))) {
          targetItem = sub;
          break;
        }
        for (const ss of sub.subsubsections || []) {
          if ((args.subSubId && ss.id === args.subSubId) || (q && itemName(ss).toLowerCase().includes(q))) {
            targetItem = ss;
            break;
          }
        }
      }
      if (targetItem) break;
    }
    if (!targetItem) throw new Error("PDF item not found.");
    const pdfUrl = targetItem.pdfUrl;
    if (!pdfUrl) {
      return {
        name: itemName(targetItem),
        description: targetItem.description || "",
        note: "Local binary PDF stored in workspace folder/IDB; metadata returned.",
        item: targetItem,
      };
    }
    try {
      const pdfjsLib: any = await import("pdfjs-dist");
      const doc = await pdfjsLib.getDocument(pdfUrl).promise;
      const maxPages = Math.min(doc.numPages, 8);
      let text = "";
      for (let p = 1; p <= maxPages; p++) {
        const page = await doc.getPage(p);
        const content = await page.getTextContent();
        text += `\n--- Page ${p} ---\n` + content.items.map((it: any) => it.str).join(" ");
      }
      return { name: itemName(targetItem), numPages: doc.numPages, extractedText: text.slice(0, 12000) };
    } catch (err: any) {
      return { name: itemName(targetItem), pdfUrl, error: err?.message || "Failed to parse remote PDF" };
    }
  }

  if (action === "add_video_section") {
    const label = String(args.title || args.sectionName || "New Video Section").trim();
    const existing = vidSections.find((s) => itemName(s).trim().toLowerCase() === label.toLowerCase());
    if (existing) {
      return { createdVideoSection: existing, alreadyExisted: true };
    }
    const sec = { id: genId("vidsec"), name: label, expanded: true, description: args.description || undefined, subsections: [] };
    const next = [...vidSections, sec];
    setAppStorage("vid_sections_v1", next);
    setAppStorage("jee_vid_sections_v1", next);
    return { createdVideoSection: sec };
  }

  if (action === "add_video_subsection") {
    let idx = vidSections.findIndex(
      (s) => s.id === args.sectionId || itemName(s).toLowerCase() === String(args.sectionName || "").toLowerCase()
    );
    if (idx === -1 && args.sectionName) {
      const sec = { id: genId("vidsec"), name: String(args.sectionName).trim(), expanded: true, subsections: [] };
      vidSections.push(sec);
      idx = vidSections.length - 1;
    }
    if (idx === -1) throw new Error("Video section not found.");
    const label = String(args.title || "New Video").trim();
    const sub = {
      id: genId("vidsub"),
      name: label,
      expanded: false,
      description: args.description || undefined,
      video: args.url ? { type: "url", url: args.url, fileName: label } : undefined,
      subsubsections: [],
    };
    const next = [...vidSections];
    next[idx] = { ...next[idx], subsections: [...(next[idx].subsections || []), sub] };
    setAppStorage("vid_sections_v1", next);
    setAppStorage("jee_vid_sections_v1", next);
    rememberLastVideo({ id: sub.id, name: label, kind: "video_subsection" });
    return { createdVideoSubsection: sub };
  }

  if (action === "add_video_subsubsection") {
    const sIdx = vidSections.findIndex(
      (s) => s.id === args.sectionId || itemName(s).toLowerCase() === String(args.sectionName || "").toLowerCase()
    );
    if (sIdx === -1) throw new Error("Video section not found.");
    const subs = [...(vidSections[sIdx].subsections || [])];
    const subIdx = subs.findIndex(
      (sub: any) => sub.id === args.subId || itemName(sub).toLowerCase() === String(args.subName || "").toLowerCase()
    );
    if (subIdx === -1) throw new Error("Video subsection not found.");
    const label = String(args.title || "New Video").trim();
    const subsub = {
      id: genId("vidsubsub"),
      name: label,
      description: args.description || undefined,
      video: args.url ? { type: "url", url: args.url, fileName: label } : undefined,
    };
    subs[subIdx] = { ...subs[subIdx], subsubsections: [...(subs[subIdx].subsubsections || []), subsub] };
    const next = [...vidSections];
    next[sIdx] = { ...next[sIdx], subsections: subs };
    setAppStorage("vid_sections_v1", next);
    setAppStorage("jee_vid_sections_v1", next);
    rememberLastVideo({ id: subsub.id, name: label, kind: "video_subsubsection" });
    return { createdVideoSubSubsection: subsub };
  }

  if (action === "import_yt_playlist_to_video") {
    const q = String(args.url || args.query || "").trim();
    const data = await resolveYouTubePlaylist(q, signal);
    const secTitle = String(args.sectionName || data.name || q).trim();
    let idx = vidSections.findIndex((s) => itemName(s).trim().toLowerCase() === secTitle.toLowerCase());
    if (idx === -1) {
      vidSections.push({ id: genId("vidsec"), name: secTitle, expanded: true, subsections: [] });
      idx = vidSections.length - 1;
    } else {
      vidSections[idx].expanded = true;
    }

    const asSingleFile = args.asSinglePlaylistFile !== false;
    if (asSingleFile) {
      const fileLabel = String(args.title || data.name || q).trim();
      const playlistFile = {
        id: genId("vidsub"),
        name: fileLabel,
        expanded: false,
        video: {
          type: "youtube",
          url: `https://www.youtube.com/watch?v=${data.tracks[0].youtubeId}`,
          fileName: fileLabel,
          playlistId: data.playlistId,
          playlistTitle: data.name || fileLabel,
          playlistVideos: data.tracks.map((t) => ({
            id: t.youtubeId,
            title: t.title,
            thumbnail: t.thumbnail,
            duration: t.duration,
          })),
        },
        subsubsections: [],
      };
      vidSections[idx] = {
        ...vidSections[idx],
        subsections: [...(vidSections[idx].subsections || []), playlistFile],
      };
      setAppStorage("vid_sections_v1", vidSections);
      setAppStorage("jee_vid_sections_v1", vidSections);
      rememberLastVideo({ id: playlistFile.id, name: fileLabel, kind: "video_subsection" });
      return {
        section: secTitle,
        videoFile: fileLabel,
        videoFileId: playlistFile.id,
        playlistId: data.playlistId,
        playlistUrl: data.playlistUrl,
        addedCount: data.tracks.length,
        sampleVideos: data.tracks.slice(0, 5).map((v) => v.title),
      };
    }

    const newSubs = data.tracks.map((t: any) => ({
      id: genId("vidsub"),
      name: t.title || "Video",
      expanded: false,
      video: {
        type: "youtube",
        url: `https://www.youtube.com/watch?v=${t.youtubeId}`,
        fileName: t.title,
      },
      subsubsections: [],
    }));
    vidSections[idx] = {
      ...vidSections[idx],
      subsections: [...(vidSections[idx].subsections || []), ...newSubs],
    };
    setAppStorage("vid_sections_v1", vidSections);
    setAppStorage("jee_vid_sections_v1", vidSections);
    return {
      section: secTitle,
      playlistUrl: data.playlistUrl,
      addedCount: newSubs.length,
      sampleVideos: newSubs.slice(0, 5).map((v: any) => v.name),
    };
  }

  if (action === "rename_video_item") {
    const newName = String(args.newName || args.title || "").trim();
    if (!newName) throw new Error("Missing newName for rename.");

    let targetId = args.subSubId || args.subId || args.sectionId || "";
    const rawMatch = String(args.matchName || "").trim().toLowerCase();
    if (!targetId && (!rawMatch || /^(?:it|that|this|the\s+video|the\s+file)$/i.test(rawMatch))) {
      const rem = getRememberedVideo();
      if (rem?.id) targetId = rem.id;
    }

    let renamedOldName = "";
    const next = vidSections.map((s) => {
      if ((targetId && s.id === targetId) || (rawMatch && itemName(s).toLowerCase().includes(rawMatch))) {
        renamedOldName = itemName(s);
        rememberLastVideo({ id: s.id, name: newName, kind: "video_section" });
        return { ...s, name: newName };
      }
      return {
        ...s,
        subsections: (s.subsections || []).map((sub: any) => {
          if ((targetId && sub.id === targetId) || (rawMatch && itemName(sub).toLowerCase().includes(rawMatch))) {
            renamedOldName = itemName(sub);
            rememberLastVideo({ id: sub.id, name: newName, kind: "video_subsection" });
            return { ...sub, name: newName };
          }
          return {
            ...sub,
            subsubsections: (sub.subsubsections || []).map((ss: any) => {
              if ((targetId && ss.id === targetId) || (rawMatch && itemName(ss).toLowerCase().includes(rawMatch))) {
                renamedOldName = itemName(ss);
                rememberLastVideo({ id: ss.id, name: newName, kind: "video_subsubsection" });
                return { ...ss, name: newName };
              }
              return ss;
            }),
          };
        }),
      };
    });
    if (!renamedOldName) throw new Error("Video item not found to rename.");
    setAppStorage("vid_sections_v1", next);
    setAppStorage("jee_vid_sections_v1", next);
    return { oldName: renamedOldName, renamedTo: newName };
  }

  if (action === "delete_video_item") {
    if (args.subSubId) {
      const next = vidSections.map((s) => ({
        ...s,
        subsections: (s.subsections || []).map((sub: any) => ({
          ...sub,
          subsubsections: (sub.subsubsections || []).filter((ss: any) => ss.id !== args.subSubId),
        })),
      }));
      setAppStorage("vid_sections_v1", next);
      setAppStorage("jee_vid_sections_v1", next);
      return { deletedSubSubId: args.subSubId };
    }
    if (args.subId) {
      const next = vidSections.map((s) => ({
        ...s,
        subsections: (s.subsections || []).filter((sub: any) => sub.id !== args.subId),
      }));
      setAppStorage("vid_sections_v1", next);
      setAppStorage("jee_vid_sections_v1", next);
      return { deletedSubId: args.subId };
    }
    const next = vidSections.filter((s) => s.id !== args.sectionId);
    setAppStorage("vid_sections_v1", next);
    setAppStorage("jee_vid_sections_v1", next);
    return { deletedSectionId: args.sectionId };
  }

  if (action === "add_video_note" || action === "add_video_timestamp") {
    const key = args.subSubId || args.subId || args.sectionId || "general";
    const list = vidNotes[key] || [];
    const note = {
      id: genId("vnote"),
      text: String(args.noteText || "Timestamp marker"),
      timestamp: typeof args.timestampSec === "number" ? args.timestampSec : undefined,
      createdAt: Date.now(),
    };
    const next = { ...vidNotes, [key]: [...list, note] };
    setAppStorage("vid_notes_v1", next);
    return { addedNote: note, targetKey: key };
  }

  throw new Error(`Unsupported pdf/video action: ${action}`);
}

function handleManageTagsAndTimers(args: Record<string, any>) {
  const action = args.action;
  const tags = safeParse<any[]>("jee_tags", []);
  const timers = safeParse<any[]>("jee_tm_timers", []);
  const alarms = safeParse<any[]>("jee_tm_alarms", []);

  if (action === "list") {
    return { tags, timers, alarms };
  }

  if (action === "add_tag") {
    const tag = { id: genId("tag"), name: String(args.name || "Tag").trim(), color: args.color || "#3b82f6" };
    const next = [...tags, tag];
    setAppStorage("jee_tags", next);
    return { addedTag: tag };
  }

  if (action === "update_tag") {
    const next = tags.map((t) =>
      t.id === args.id || t.name.toLowerCase() === String(args.name || "").toLowerCase()
        ? { ...t, name: args.name || t.name, color: args.color || t.color }
        : t
    );
    setAppStorage("jee_tags", next);
    return { tags: next };
  }

  if (action === "delete_tag") {
    const next = tags.filter((t) => t.id !== args.id && t.name.toLowerCase() !== String(args.name || "").toLowerCase());
    setAppStorage("jee_tags", next);
    return { remainingTags: next.length };
  }

  if (action === "add_timer") {
    const totalSecs = Math.max(60, Math.round((Number(args.minutes) || 25) * 60));
    const timer = {
      id: genId("tmr"),
      name: String(args.name || "Study Timer"),
      totalSecs,
      remaining: totalSecs,
      running: false,
    };
    const next = [...timers, timer];
    setAppStorage("jee_tm_timers", next);
    return { addedTimer: timer };
  }

  if (action === "delete_timer") {
    const next = timers.filter((t) => t.id !== args.id && t.name.toLowerCase() !== String(args.name || "").toLowerCase());
    setAppStorage("jee_tm_timers", next);
    return { remainingTimers: next.length };
  }

  if (action === "add_alarm") {
    const alarm = {
      id: genId("alm"),
      label: String(args.name || "Study Alarm"),
      hour: Math.min(12, Math.max(1, Number(args.hour) || 7)),
      minute: Math.min(59, Math.max(0, Number(args.minute) || 0)),
      isPM: Boolean(args.isPM),
      days: [true, true, true, true, true, true, true],
      sound: "Chime",
      snooze: 5,
      active: true,
    };
    const next = [...alarms, alarm];
    setAppStorage("jee_tm_alarms", next);
    return { addedAlarm: alarm };
  }

  if (action === "toggle_alarm") {
    const next = alarms.map((a) => (a.id === args.id ? { ...a, active: !a.active } : a));
    setAppStorage("jee_tm_alarms", next);
    return { alarms: next };
  }

  if (action === "delete_alarm") {
    const next = alarms.filter((a) => a.id !== args.id);
    setAppStorage("jee_tm_alarms", next);
    return { remainingAlarms: next.length };
  }

  throw new Error(`Unsupported tags/timers action: ${action}`);
}

function handleManageWaterAndSettings(args: Record<string, any>) {
  const action = args.action;

  if (action === "get_water") {
    return {
      day: safeParse("jee_water_day_v1", {}),
      settings: safeParse("jee_water_settings_v1", {}),
    };
  }

  if (action === "log_water") {
    const settings = safeParse<any>("jee_water_settings_v1", { targetLiters: 3.0, servingMl: 250 });
    const today = getLocalDateStr();
    const day = safeParse<any>("jee_water_day_v1", { date: today, consumedLiters: 0, drinksCount: 0, lastDrinkAt: Date.now() });
    const addLiters = (Number(args.amountMl) || Number(settings.servingMl) || 250) / 1000;
    const baseLiters = day.date === today ? Number(day.consumedLiters) || 0 : 0;
    const baseCount = day.date === today ? Number(day.drinksCount) || 0 : 0;
    const next = {
      date: today,
      consumedLiters: Number((baseLiters + addLiters).toFixed(3)),
      drinksCount: baseCount + 1,
      lastDrinkAt: Date.now(),
    };
    setAppStorage("jee_water_day_v1", next);
    return { waterDay: next };
  }

  if (action === "reset_water_today") {
    const today = getLocalDateStr();
    const next = { date: today, consumedLiters: 0, drinksCount: 0, lastDrinkAt: Date.now() };
    setAppStorage("jee_water_day_v1", next);
    return { waterDay: next };
  }

  if (action === "set_water_goal" || action === "update_water_settings") {
    const settings = safeParse<any>("jee_water_settings_v1", {
      targetLiters: 3.0,
      servingMl: 250,
      reminderValue: 45,
      reminderUnit: "minutes",
      enabled: true,
    });
    const next = {
      ...settings,
      ...(args.targetLiters !== undefined ? { targetLiters: Math.max(0.25, Math.min(15, Number(args.targetLiters))) } : {}),
      ...(args.servingMl !== undefined ? { servingMl: Math.max(50, Math.min(2000, Number(args.servingMl))) } : {}),
      ...(args.reminderValue !== undefined ? { reminderValue: Math.max(1, Math.min(240, Number(args.reminderValue))) } : {}),
      ...(args.reminderUnit !== undefined ? { reminderUnit: args.reminderUnit === "hours" ? "hours" : "minutes" } : {}),
      ...(args.enabled !== undefined ? { enabled: Boolean(args.enabled) } : {}),
    };
    setAppStorage("jee_water_settings_v1", next);
    return { waterSettings: next };
  }

  if (action === "set_countdown_date") {
    const dateStr = parseDateInput(args.date);
    setAppStorage("jee_target_date", dateStr);
    setAppStorage("target_date", dateStr);
    return { targetDate: dateStr };
  }

  if (action === "manage_weather_season") {
    window.dispatchEvent(
      new CustomEvent("jee-season-control", {
        detail: {
          cityQuery: args.cityQuery,
          clearManualCity: args.clearManualCity,
          weatherEnabled: args.weatherEnabled,
          season: args.season,
          festival: args.festival,
          perfMode: args.perfMode,
        },
      })
    );
    return { applied: true, detail: args };
  }

  if (action === "set_view_layout") {
    const keyMap: Record<string, string> = {
      saves: "jee_saves_view_mode",
      pdf: "jee_pdf_view_mode",
      video: "jee_video_view_mode",
      home: "jee_view_mode",
    };
    const key = keyMap[args.section || "home"] || "jee_view_mode";
    setAppStorage(key, String(args.layoutMode || "grid"));
    return { key, layoutMode: args.layoutMode || "grid" };
  }

  if (action === "set_theme") {
    const nextTheme = args.theme === "light" ? "light" : "dark";
    setAppStorage("jee_theme_explicit", "true");
    setAppStorage("jee_theme", nextTheme);
    setAppStorage("theme", nextTheme);
    if (nextTheme === "dark") {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
    return { theme: nextTheme };
  }

  if (action === "set_screen_time_limit") {
    const settings = safeParse<any>("jee_screentime_settings_v1", { limitEnabled: false, limitValue: 2, limitUnit: "hours" });
    const next = {
      limitEnabled: args.limitEnabled !== undefined ? Boolean(args.limitEnabled) : settings.limitEnabled,
      limitValue: args.limitValue !== undefined ? Number(args.limitValue) : settings.limitValue,
      limitUnit: args.limitUnit || settings.limitUnit,
    };
    setAppStorage("jee_screentime_settings_v1", next);
    return { screenTimeSettings: next };
  }

  if (action === "navigate_to") {
    const raw = String(args.route || "/").trim().toLowerCase().replace(/^#/, "");
    const clean = raw.startsWith("/") ? raw : `/${raw}`;
    const aliasMap: Record<string, string> = {
      "/home": "/",
      "/dashboard": "/",
      "/ai": "/quiz",
      "/ai-section": "/quiz",
      "/ai_section": "/quiz",
      "/calculus-ai": "/quiz",
      "/admin-panel": "/admin",
      "/admin_panel": "/admin",
      "/adminpanel": "/admin",
      "/calander": "/calendar",
      "/videos": "/video",
      "/zen": "/ambient",
      "/zen-mixer": "/ambient",
      "/zen_mixer": "/ambient",
    };
    const route = aliasMap[clean] || clean;
    window.dispatchEvent(new CustomEvent(APP_NAVIGATE_EVENT, { detail: { route } }));
    window.location.hash = `#${route}`;
    return { navigatedTo: route };
  }

  if (action === "open_ai_tab") {
    const tab = args.aiTab || "chat";
    try {
      window.sessionStorage.setItem("jee_pending_quiz_tab", tab);
    } catch {}
    window.dispatchEvent(new CustomEvent(APP_NAVIGATE_EVENT, { detail: { route: "/quiz" } }));
    window.location.hash = "#/quiz";
    setTimeout(() => {
      window.dispatchEvent(new CustomEvent("jee-quiz-set-tab", { detail: { tab } }));
    }, 60);
    return { navigatedTo: "/quiz", aiTab: tab };
  }

  if (action === "scroll_page") {
    const dir = args.scrollDirection || "down";
    const amount = Number(args.scrollAmount) || 380;
    const candidates = Array.from(document.querySelectorAll("main .overflow-y-auto, .overflow-y-auto")) as HTMLElement[];
    const scroller =
      candidates.find((el) => el.scrollHeight > el.clientHeight + 10) ||
      (document.scrollingElement as HTMLElement) ||
      document.documentElement;
    if (dir === "top") {
      scroller.scrollTo({ top: 0, behavior: "smooth" });
    } else if (dir === "bottom") {
      scroller.scrollTo({ top: scroller.scrollHeight, behavior: "smooth" });
    } else {
      const delta = dir === "up" ? -amount : amount;
      scroller.scrollBy({ top: delta, behavior: "smooth" });
    }
    return { scrolled: dir, amount };
  }

  throw new Error(`Unsupported water/settings action: ${action}`);
}

async function handleManageZenMixer(args: Record<string, any>, signal?: AbortSignal) {
  const action = args.action;
  const customTracks = safeParse<any[]>("jee_ambient_custom_tracks", []);
  const activeIds = safeParse<string[]>("jee_ambient_active", []);

  if (action === "list") {
    return { customTracks, activeIds };
  }

  if (action === "play_track" || action === "pause_track" || action === "toggle_track") {
    const cmd = action === "play_track" ? "play" : action === "pause_track" ? "pause" : "toggle";
    window.dispatchEvent(
      new CustomEvent("jee-ambient-control", {
        detail: { command: cmd, trackId: args.trackId, trackName: args.trackName },
      })
    );
    return { command: cmd, track: args.trackName || args.trackId };
  }

  if (action === "stop_all") {
    window.dispatchEvent(new CustomEvent("jee-ambient-control", { detail: { command: "stop_all" } }));
    return { stoppedAll: true };
  }

  if (action === "set_volume" || action === "volume_delta") {
    window.dispatchEvent(
      new CustomEvent("jee-ambient-control", {
        detail: {
          command: action,
          trackId: args.trackId,
          trackName: args.trackName,
          volume: args.volume,
          delta: args.delta,
        },
      })
    );
    return { command: action, track: args.trackName || args.trackId };
  }

  if (action === "add_custom_track") {
    let src = args.url || "";
    let name = String(args.trackName || args.query || "Custom Ambient").trim();

    if (!src && args.query) {
      const res = await fetch(`/api/yt-search?q=${encodeURIComponent(args.query)}`, { signal });
      const data = await res.json();
      const first = data?.results?.[0];
      if (!first?.videoId) throw new Error(`No online track found for "${args.query}".`);
      name = args.trackName || first.title || name;
      src = `/api/stream?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${first.videoId}`)}`;
    }
    if (!src) throw new Error("Missing audio URL or search query for Zen Mixer track.");

    const track = {
      id: genId("zen"),
      name,
      src,
      color: args.color || "text-cyan-400",
      isCustom: true,
    };
    const nextTracks = [...customTracks, track];
    const nextActive = activeIds.includes(track.id) ? activeIds : [...activeIds, track.id];
    setAppStorage("jee_ambient_custom_tracks", nextTracks);
    setAppStorage("jee_ambient_active", nextActive);
    return { addedTrack: track };
  }

  if (action === "update_track") {
    const next = customTracks.map((t) =>
      t.id === args.trackId || (t.name || "").toLowerCase().includes(String(args.trackName || "").toLowerCase())
        ? { ...t, ...(args.newName ? { name: args.newName } : {}), ...(args.color ? { color: args.color } : {}) }
        : t
    );
    setAppStorage("jee_ambient_custom_tracks", next);
    return { updated: true };
  }

  if (action === "delete_track") {
    const q = String(args.trackName || "").toLowerCase();
    const next = customTracks.filter((t) => t.id !== args.trackId && !(q && (t.name || "").toLowerCase().includes(q)));
    setAppStorage("jee_ambient_custom_tracks", next);
    return { remainingCustomTracks: next.length };
  }

  throw new Error(`Unsupported zen mixer action: ${action}`);
}

function handleManageAdminPanel(args: Record<string, any>) {
  const action = args.action;

  if (action === "get_full_report") {
    const keys = safeParse<string[]>("jee_openrouter_api_keys", []);
    const activeIdx = Number(window.localStorage.getItem("jee_openrouter_active_key_idx") || "0");
    return {
      overview: handleGetAppOverview({ sections: ["all"] }),
      settings: {
        theme: safeParse("jee_theme", "dark"),
        waterSettings: safeParse("jee_water_settings_v1", {}),
        screenTimeSettings: safeParse("jee_screentime_settings_v1", {}),
        season: window.localStorage.getItem("jee_season_setting_v1") || "auto",
        festival: window.localStorage.getItem("jee_festival_setting_v1") || "auto",
        weatherEnabled: window.localStorage.getItem("jee_weather_enabled_v1") === "true",
        manualCity: safeParse("jee_manual_city_v1", null),
        targetDate: safeParse("jee_target_date", null),
        apiKeysCount: keys.length,
        activeApiKeyIndex: activeIdx,
      },
    };
  }

  if (action === "list_api_keys") {
    const keys = safeParse<string[]>("jee_openrouter_api_keys", []);
    const activeIdx = Number(window.localStorage.getItem("jee_openrouter_active_key_idx") || "0");
    return {
      activeIndex: activeIdx,
      keys: keys.map((k, i) => ({
        index: i,
        masked: k.length > 10 ? `${k.slice(0, 6)}...${k.slice(-4)}` : "***",
        active: i === activeIdx,
      })),
    };
  }

  if (action === "add_api_key") {
    const k = String(args.apiKey || "").trim();
    if (!k) throw new Error("Missing apiKey");
    const keys = safeParse<string[]>("jee_openrouter_api_keys", []);
    if (!keys.includes(k)) keys.push(k);
    window.localStorage.setItem("jee_openrouter_api_keys", JSON.stringify(keys));
    window.localStorage.setItem("jee_openrouter_api_key", k);
    window.dispatchEvent(new Event(WORKSPACE_FLUSH_EVENT));
    return { added: true, totalKeys: keys.length };
  }

  if (action === "delete_api_key") {
    const keys = safeParse<string[]>("jee_openrouter_api_keys", []);
    const idx = typeof args.index === "number" ? args.index : keys.indexOf(String(args.apiKey || ""));
    if (idx < 0 || idx >= keys.length) throw new Error("API key index not found.");
    keys.splice(idx, 1);
    window.localStorage.setItem("jee_openrouter_api_keys", JSON.stringify(keys));
    window.dispatchEvent(new Event(WORKSPACE_FLUSH_EVENT));
    return { deletedIndex: idx, remainingKeys: keys.length };
  }

  if (action === "set_active_api_key") {
    const idx = Number(args.index) || 0;
    window.localStorage.setItem("jee_openrouter_active_key_idx", String(idx));
    return { activeIndex: idx };
  }

  if (action === "export_data") {
    const dump: Record<string, any> = {};
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k || PROTECTED_KEYS.has(k)) continue;
      dump[k] = safeParse(k, window.localStorage.getItem(k));
    }
    const blob = new Blob([JSON.stringify(dump, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `stude-backup-${getLocalDateStr()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    return { exportedKeysCount: Object.keys(dump).length };
  }

  if (action === "import_data") {
    const data = args.data;
    if (!data || typeof data !== "object") throw new Error("Missing backup JSON object in 'data'.");
    let count = 0;
    for (const [k, v] of Object.entries(data)) {
      if (PROTECTED_KEYS.has(k)) continue;
      setAppStorage(k, v);
      count++;
    }
    return { importedKeysCount: count };
  }

  throw new Error(`Unsupported admin panel action: ${action}`);
}

function handleRawAppStorage(args: Record<string, any>) {
  const action = args.action;
  if (action === "list_keys") {
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && !PROTECTED_KEYS.has(k)) keys.push(k);
    }
    return { keys: keys.sort() };
  }

  const key = String(args.key || "");
  if (!key) throw new Error("Missing 'key'");
  if (PROTECTED_KEYS.has(key)) throw new Error(`Key "${key}" is protected.`);

  if (action === "get") {
    return { key, value: safeParse(key, window.localStorage.getItem(key)) };
  }
  if (action === "set") {
    setAppStorage(key, args.value);
    return { key, saved: true };
  }
  if (action === "delete") {
    removeAppStorage(key);
    return { key, deleted: true };
  }
  throw new Error(`Unsupported raw_app_storage action: ${action}`);
}

/**
 * Executes either a local StudE App Tool or falls back to the backend `/api/agent/tool` endpoint.
 */
export async function executeAppOrBackendTool(
  tool: string,
  args: Record<string, any>,
  signal?: AbortSignal
): Promise<any> {
  if (APP_TOOL_NAMES.has(tool)) {
    try {
      let data: any;
      switch (tool) {
        case "get_app_overview":
          data = handleGetAppOverview(args);
          break;
        case "manage_calendar_events":
          data = handleManageCalendar(args);
          break;
        case "manage_tasks":
          data = handleManageTasks(args);
          break;
        case "manage_music":
          data = await handleManageMusic(args, signal);
          break;
        case "manage_saves":
          data = handleManageSaves(args);
          break;
        case "manage_pdf_and_video":
          data = await handleManagePdfAndVideo(args, signal);
          break;
        case "manage_tags_and_timers":
          data = handleManageTagsAndTimers(args);
          break;
        case "manage_water_and_settings":
          data = handleManageWaterAndSettings(args);
          break;
        case "manage_zen_mixer":
          data = await handleManageZenMixer(args, signal);
          break;
        case "manage_admin_panel":
          data = handleManageAdminPanel(args);
          break;
        case "raw_app_storage":
          data = handleRawAppStorage(args);
          break;
        default:
          throw new Error(`Unknown app tool: ${tool}`);
      }
      return {
        ok: true,
        tool,
        retrievedAt: new Date().toISOString(),
        data,
      };
    } catch (err: any) {
      return {
        ok: false,
        tool,
        retrievedAt: new Date().toISOString(),
        error: err?.message || "App tool execution failed",
      };
    }
  }

  const res = await fetch("/api/agent/tool", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tool, args }),
    signal,
  });
  return await res.json();
}
