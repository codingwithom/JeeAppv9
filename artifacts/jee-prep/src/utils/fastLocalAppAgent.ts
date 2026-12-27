/**
 * Fast Local App Agent — Instant (<10ms) Execution for Local StudE Commands
 *
 * Handles straightforward read, analytics, chart, and CRUD (including batch
 * multi-day/interval calendar scheduling & fast schedule deletion) across
 * Calendar, Tasks, Music, Admin Analytics, Water, Timers, Tags, Saves, PDFs,
 * Videos, Theme, and Navigation directly on the client without waiting for
 * multi-round LLM API calls.
 */

import { executeAppOrBackendTool } from "./appAgentTools";

export interface FastLocalResult {
  handled: true;
  content: string;
}

const DISTINCT_EVENT_COLORS = [
  "#3b82f6", // Blue
  "#10b981", // Emerald
  "#f59e0b", // Amber
  "#ec4899", // Pink
  "#8b5cf6", // Violet
  "#06b6d4", // Cyan
  "#f43f5e", // Rose
  "#84cc16", // Lime
];

function fmtDuration(secs: number): string {
  const s = Math.max(0, Math.round(secs));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${rem}s`;
  return `${rem}s`;
}

function parseTimeToMinutes(timeStr: string): number | null {
  const m = timeStr.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);
  if (!m) return null;
  let hours = parseInt(m[1], 10);
  const mins = m[2] ? parseInt(m[2], 10) : 0;
  const mer = m[3]?.toLowerCase();
  if (mer === "pm" && hours < 12) hours += 12;
  if (mer === "am" && hours === 12) hours = 0;
  return hours * 60 + mins;
}

function minutesToHHMM(totalMins: number): string {
  const wrapped = ((totalMins % 1440) + 1440) % 1440;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function minutesToDisplay(totalMins: number): string {
  const wrapped = ((totalMins % 1440) + 1440) % 1440;
  const h24 = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  const mer = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${mer}`;
}

function parseTitlesList(raw: string): string[] {
  // Replace ", and " or " and " with "," then split cleanly
  const normalized = raw
    .replace(/,\s*and\s+/gi, ",")
    .replace(/\s+and\s+/gi, ",");
  return normalized
    .split(",")
    .map((s) => s.trim().replace(/^["']|["']$/g, ""))
    .filter(Boolean);
}

const ROUTE_ALIAS_MAP: Record<string, string> = {
  home: "/",
  dashboard: "/",
  calendar: "/calendar",
  calander: "/calendar",
  music: "/music",
  pdf: "/pdf",
  pdfs: "/pdf",
  video: "/video",
  videos: "/video",
  saves: "/saves",
  saved: "/saves",
  ai: "/quiz",
  "ai section": "/quiz",
  quiz: "/quiz",
  questions: "/questions",
  pyq: "/questions",
  admin: "/admin",
  "admin panel": "/admin",
  others: "/others",
  tools: "/others",
  pw: "/others",
  ambient: "/ambient",
  "zen mixer": "/ambient",
};

/**
 * Attempts to handle a local StudE app request immediately.
 * Returns `{ handled: true, content }` if handled, or `null` to fall back to LLM.
 */
export async function tryFastLocalAppAction(
  rawMessage: string,
  signal?: AbortSignal
): Promise<FastLocalResult | null> {
  const msg = (rawMessage || "")
    .trim()
    .replace(/^(?:(?:hey|hi|ok|okay|listen|please|can you|could you|just|now)\b[,\s]*)+/i, "")
    .replace(/[.!?,\s]+$/g, "")
    .trim();
  if (!msg || msg.length > 600) return null;
  const lower = msg.toLowerCase();

  // 0a. AI Page + Tab shortcut ("open ai page and go to ai chat", "open ai chat", "go to strome")
  if (/\b(?:ai\s*chat|strome|ai\s*browser|ai\s*quiz)\b/i.test(lower) && /\b(?:open|go\s+to|switch\s+to|launch)\b/i.test(lower)) {
    const aiTab = /\b(?:strome|ai\s*browser)\b/i.test(lower)
      ? "engin"
      : /\bai\s*quiz\b/i.test(lower)
      ? "quiz"
      : "chat";
    await executeAppOrBackendTool("manage_water_and_settings", { action: "open_ai_tab", aiTab }, signal);
    return { handled: true, content: `Opened AI ${aiTab === "chat" ? "Chat" : aiTab === "engin" ? "Strome Browser" : "Quiz"}.` };
  }

  // 0b. Page scrolling ("scroll down", "scroll a little bit", "scroll up", "scroll to top/bottom")
  if (/\bscroll\b/i.test(lower)) {
    const dir = /\btop\b/i.test(lower)
      ? "top"
      : /\bbottom\b/i.test(lower)
      ? "bottom"
      : /\bup\b/i.test(lower)
      ? "up"
      : "down";
    const amount = /\b(?:little|bit|slightly|small)\b/i.test(lower) ? 260 : /\b(?:lot|more|half|big)\b/i.test(lower) ? 650 : 400;
    await executeAppOrBackendTool(
      "manage_water_and_settings",
      { action: "scroll_page", scrollDirection: dir, scrollAmount: amount },
      signal
    );
    return { handled: true, content: `Scrolled ${dir}.` };
  }

  // 0c. Direct pure navigation command ("open video page", "open music section", "open others page", "open admin panel", "open AI section")
  const directNavMatch = lower.match(
    /^(?:open|go\s+to|navigate\s+to|switch\s+to|take\s+me\s+to|show)\s+(?:the\s+)?(home|dashboard|calendar|calander|music|pdfs?|videos?|saves|saved|ai(?:\s+section)?|quiz|questions|pyq|admin(?:\s+panel)?|others|tools|pw|ambient|zen\s+mixer)(?:\s+page|\s+section|\s+panel|\s+tab)?$/i
  );
  if (directNavMatch) {
    const target = directNavMatch[1].toLowerCase().replace(/\s+/g, " ").trim();
    const route = ROUTE_ALIAS_MAP[target] || "/";
    await executeAppOrBackendTool("manage_water_and_settings", { action: "navigate_to", route }, signal);
    return { handled: true, content: `Opened ${target}.` };
  }

  // 0d. Open / Play / Rename specific Video file (e.g. "open doomsday video file", "rename it to X", "rename doomsday video to X")
  const openVideoMatch = msg.match(
    /^(?:open|play|watch|launch)\s+(?:the\s+)?(?:video\s+(?:file\s+)?)?["']?(.+?)["']?(?:\s+video)?(?:\s+file)?$/i
  );
  if (
    openVideoMatch &&
    (/\bvideo\b/i.test(lower) || /\bfile\b/i.test(lower)) &&
    !/\b(page|section|tab|playlist)\b/i.test(lower)
  ) {
    const matchName = openVideoMatch[1]
      .replace(/\s+(?:video|file)$/i, "")
      .trim();
    if (matchName) {
      const res = await executeAppOrBackendTool(
        "manage_pdf_and_video",
        { action: "open_video_file", matchName },
        signal
      );
      if (res?.ok && res.data?.opened) {
        return { handled: true, content: `Opened ${res.data.opened.name}.` };
      }
      return { handled: true, content: `Could not find video file named "${matchName}".` };
    }
  }

  const renameVideoMatch = msg.match(
    /^rename\s+(?:the\s+)?(?:video\s+(?:file\s+)?)?["']?(.+?)["']?(?:\s+video)?(?:\s+file)?\s+(?:to|as)\s+["']?(.+?)["']?$/i
  );
  if (renameVideoMatch && (/\bvideo\b/i.test(lower) || /^(?:it|that|this|the\s+file)$/i.test(renameVideoMatch[1].trim()) || window.location.hash.includes("/video"))) {
    const matchName = renameVideoMatch[1].replace(/\s+(?:video|file)$/i, "").trim();
    const newName = renameVideoMatch[2].trim();
    const res = await executeAppOrBackendTool(
      "manage_pdf_and_video",
      { action: "rename_video_item", matchName, newName },
      signal
    );
    if (res?.ok) {
      return { handled: true, content: `Renamed ${res.data.oldName} to ${res.data.renamedTo}.` };
    }
  }

  // Auto-navigate frontend when user says "go to <section> ..." or "open <section> ..." alongside an action
  const goPrefixMatch = lower.match(
    /\b(?:go\s+to|open|navigate\s+to|switch\s+to)\s+(?:the\s+)?(home|dashboard|calendar|calander|music|pdfs?|videos?|saves|saved|ai(?:\s+section)?|quiz|questions|pyq|admin(?:\s+panel)?|others|tools|pw|ambient|zen\s+mixer)(?:\s+page|\s+section|\s+panel|\s+tab)\b/i
  );
  if (goPrefixMatch) {
    const target = goPrefixMatch[1].toLowerCase().replace(/\s+/g, " ").trim();
    const route = ROUTE_ALIAS_MAP[target];
    if (route) {
      await executeAppOrBackendTool("manage_water_and_settings", { action: "navigate_to", route }, signal);
    }
  }

  // Only fall through to LLM for open-ended reasoning/strategy questions
  if (
    /\b(study plan|analyze why|suggest|recommend|explain|how should i|strategy|roadmap)\b/i.test(
      lower
    )
  ) {
    return null;
  }

  // ─── 0e. VIDEO / MUSIC YOUTUBE PLAYLIST IMPORT ────────────────────────────
  if (/\bplaylist\b/i.test(lower) && /\b(add|put|import|create|fetch|scrape|get|load)\b/i.test(lower)) {
    const isVideoTarget =
      /\b(video\s+page|video\s+section|video\s+file|in\s+video|to\s+video|lectures?|series)\b/i.test(lower) &&
      !/\b(music\s+page|music\s+section|songs?)\b/i.test(lower);

    // Extract folder/section name if specified (e.g. `named "JEE"`)
    const folderMatch =
      msg.match(/(?:folder|section)\s+(?:in\s+video\s+(?:page|section)\s+)?(?:named|called|titled)\s+["']([^"']+)["']/i) ||
      msg.match(/(?:folder|section)\s+(?:named|called|titled)\s+["']?([a-zA-Z0-9 _-]+?)["']?(?:\s+and|\s+in|\s*$)/i) ||
      msg.match(/(?:in|into|to)\s+["']?([a-zA-Z0-9 _-]+?)["']?\s+(?:folder|section)/i);

    // Extract playlist search query or URL
    const urlMatch = msg.match(/(https?:\/\/[^\s]+)/i);
    let playlistQuery = urlMatch ? urlMatch[1] : "";

    if (!playlistQuery) {
      const containMatch = msg.match(
        /(?:contain(?:ing|s)?|of|for|from|named|called)\s+(?:the\s+)?["']?(.+?)["']?(?:\s+(?:all\s+videos?|videos?|inside\s+it|in\s+it|series\s+all\s+video|to\s+video|in\s+video|$))/i
      );
      const addPlMatch = msg.match(
        /(?:add|import|put|fetch|scrape|get)\s+(?:the\s+)?(?:full\s+|whole\s+)?(?:youtube\s+|yt\s+)?playlist\s+(?:of\s+|for\s+|from\s+)?["']?(.+?)["']?(?:\s+(?:to|in|into)\s+.*)?$/i
      );
      const beforePlMatch = msg.match(
        /(?:add|import|put|fetch|scrape|get)\s+(?:the\s+)?(?:full\s+|whole\s+)?["']?([a-zA-Z0-9 ._-]+?)\s+playlist\b/i
      );

      if (containMatch && containMatch[1].trim().length > 2) {
        playlistQuery = containMatch[1].trim();
      } else if (addPlMatch && addPlMatch[1].trim().length > 2) {
        playlistQuery = addPlMatch[1].trim();
      } else if (beforePlMatch && beforePlMatch[1].trim().length > 2) {
        playlistQuery = beforePlMatch[1].trim();
      }
      playlistQuery = playlistQuery
        .replace(/^(?:the\s+)?(?:full|whole|all)\s+/i, "")
        .replace(/\b(?:which\s+contain(?:s)?|all\s+videos?|inside\s+it|in\s+it)\b/gi, "")
        .trim();
    }

    if (isVideoTarget && playlistQuery) {
      const sectionName = folderMatch ? folderMatch[1].trim() : playlistQuery;
      const asSinglePlaylistFile = !/\bseparate(?:ly)?\b/i.test(lower);
      const res = await executeAppOrBackendTool(
        "manage_pdf_and_video",
        {
          action: "import_yt_playlist_to_video",
          sectionName,
          query: playlistQuery,
          ...(urlMatch ? { url: urlMatch[1] } : {}),
          asSinglePlaylistFile,
        },
        signal
      );
      if (res?.ok && res.data) {
        return {
          handled: true,
          content: `Created folder **${res.data.section}** in Video Page and added **${res.data.videoFile || res.data.section}** with **${res.data.addedCount} videos** from YouTube!\n\nSample lectures:\n${(res.data.sampleVideos || []).map((t: string) => `- ${t}`).join("\n")}`,
        };
      }
      if (res?.error) {
        return { handled: true, content: `Could not import playlist: ${res.error}` };
      }
    }

    // Music whole-playlist import (e.g. "import whole playlist <query/url> to <name> playlist")
    if (!isVideoTarget && /\b(whole|full|all|youtube\.com\/playlist|list=)\b/i.test(lower) && playlistQuery) {
      const plNameMatch = msg.match(/(?:to|into|in)\s+["']?([a-zA-Z0-9 _-]+?)["']?\s+playlist/i);
      const res = await executeAppOrBackendTool(
        "manage_music",
        {
          action: "import_yt_playlist",
          query: playlistQuery,
          ...(urlMatch ? { url: urlMatch[1] } : {}),
          ...(plNameMatch ? { playlistName: plNameMatch[1].trim() } : {}),
        },
        signal
      );
      if (res?.ok && res.data) {
        return {
          handled: true,
          content: `Imported **${res.data.addedCount} songs** into Music playlist **${res.data.playlist}**!`,
        };
      }
    }
  }

  // ─── 1. MUSIC: Full Natural-Language Playlist & Song Control ──────────────
  if (/\b(song|songs|music|playlist|playlists|track|tracks|play|pause|next|prev)\b/i.test(lower)) {
    const cleanPlaylistName = (raw: string) =>
      raw
        .trim()
        .replace(/^["']|["']$/g, "")
        .replace(/^(?:named|called|titled|the|a|an)\s+/i, "")
        .replace(/\s+playlist$/i, "")
        .trim();

    const wantsAutoPlay = /\b(?:and\s+)?(?:start\s+)?play(?:\s+it)?\b/i.test(lower);

    // 1a. Direct playback commands ("pause music", "next song", "previous song", "play song X")
    if (/^(?:pause|resume|toggle)\s*(?:music|song|playback)?$/i.test(lower)) {
      await executeAppOrBackendTool("manage_music", { action: "play_song", playbackCommand: "toggle" }, signal);
      return { handled: true, content: "Toggled music playback." };
    }
    if (/^(?:next|skip)\s+(?:song|track)$/i.test(lower)) {
      await executeAppOrBackendTool("manage_music", { action: "play_song", playbackCommand: "next" }, signal);
      return { handled: true, content: "Skipped to the next song." };
    }
    if (/^(?:prev|previous)\s+(?:song|track)$/i.test(lower)) {
      await executeAppOrBackendTool("manage_music", { action: "play_song", playbackCommand: "prev" }, signal);
      return { handled: true, content: "Switched to the previous song." };
    }
    const playOnlyMatch = msg.match(/^(?:please\s+)?(?:start\s+)?play\s+(?:the\s+)?(?:song\s+)?["']?([^"'\n]+?)["']?$/i);
    if (playOnlyMatch && !/\badd\b/i.test(lower) && !/\bplaylist\b/i.test(lower)) {
      const res = await executeAppOrBackendTool("manage_music", {
        action: "play_song",
        playbackCommand: "play",
        title: playOnlyMatch[1].trim(),
      }, signal);
      if (res?.ok) {
        return { handled: true, content: `Now playing **${res.data.playing}** from **${res.data.playlist}**.` };
      }
    }

    // 1b. Move song between playlists (+ optional delete source playlist)
    // e.g. "move radhe radhe song from that playlist to Ai playlist and delet that playlist"
    if (/\bmove\b/i.test(lower) && /\bfrom\b/i.test(lower) && /\bto\b/i.test(lower) && !/\bposition\b/i.test(lower)) {
      const moveMatch = msg.match(
        /move\s+(?:the\s+)?(?:song\s+)?["']?(.+?)["']?\s+from\s+["']?(.+?)["']?\s+to\s+["']?(.+?)["']?(?:\s+and\s+(?:delete|delet|remove)\s+.*)?$/i
      );
      if (moveMatch) {
        const songTitle = moveMatch[1].replace(/\s+song$/i, "").trim();
        const srcPl = cleanPlaylistName(moveMatch[2]);
        const dstPl = cleanPlaylistName(moveMatch[3]);
        const deleteSourcePlaylist = /\b(?:and\s+)?(?:delete|delet|remove)\s+(?:that|this|the|source)?\s*playlist\b/i.test(lower);

        const res = await executeAppOrBackendTool("manage_music", {
          action: "move_song",
          title: songTitle,
          playlistName: srcPl,
          targetPlaylistName: dstPl,
          deleteSourcePlaylist,
        }, signal);
        if (res?.ok && res.data?.movedSong) {
          return {
            handled: true,
            content: `Moved **${res.data.movedSong.title}** from **${res.data.fromPlaylist}** to **${res.data.toPlaylist}**${res.data.deletedSourcePlaylist ? ` and deleted playlist **${res.data.deletedSourcePlaylist}**` : ""}.`,
          };
        }
      }
    }

    // 1c. Change song position / reorder in playlist
    // e.g. "change position of song Snowman to 1", "move Snowman to top", "put Snowman at 2nd position"
    if (/\b(?:position|reorder|top|bottom|first|last)\b/i.test(lower) && /\b(?:song|music|track|playlist)\b/i.test(lower)) {
      const posMatch =
        msg.match(/(?:change|set|move|put)\s+(?:the\s+)?(?:music\s+|song\s+)?position\s+(?:of\s+)?(?:song\s+)?["']?(.+?)["']?\s+(?:to|at)\s+(top|bottom|first|last|up|down|\d+)(?:st|nd|rd|th)?(?:\s+in\s+.*)?$/i) ||
        msg.match(/(?:move|put)\s+(?:the\s+)?(?:song\s+)?["']?(.+?)["']?\s+(?:to|at)\s+(top|bottom|first|last|\d+)(?:st|nd|rd|th)?(?:\s+position)?(?:\s+in\s+.*)?$/i);
      if (posMatch) {
        const songTitle = posMatch[1].replace(/\s+song$/i, "").trim();
        const rawPos = posMatch[2].toLowerCase();
        const position = /^\d+$/.test(rawPos) ? parseInt(rawPos, 10) : rawPos;
        const plMatch = msg.match(/\bin\s+(?:the\s+)?["']?([a-zA-Z0-9 _-]+?)["']?\s+playlist/i);
        const res = await executeAppOrBackendTool("manage_music", {
          action: "reorder_song",
          title: songTitle,
          position,
          ...(plMatch ? { playlistName: cleanPlaylistName(plMatch[1]) } : {}),
        }, signal);
        if (res?.ok) {
          return {
            handled: true,
            content: `Moved **${res.data.song}** to position **#${res.data.newPosition}** in **${res.data.playlist}**.`,
          };
        }
      }
    }

    // 1d. Put / edit playlist description
    const plDescMatch = msg.match(
      /(?:put|set|edit|update|add|change)\s+(?:the\s+)?description\s+(?:of|for)\s+(?:the\s+)?["']?([a-zA-Z0-9 _-]+?)["']?\s+playlist\s+(?:to|as|=|:)\s+["']?(.+?)["']?$/i
    ) || msg.match(
      /(?:put|set|edit|update|add|change)\s+(?:the\s+)?playlist\s+["']?([a-zA-Z0-9 _-]+?)["']?\s+description\s+(?:to|as|=|:)\s+["']?(.+?)["']?$/i
    );
    if (plDescMatch) {
      const playlistName = cleanPlaylistName(plDescMatch[1]);
      const description = plDescMatch[2].trim().replace(/^["']|["']$/g, "");
      const res = await executeAppOrBackendTool("manage_music", {
        action: "update_playlist",
        playlistName,
        description,
      }, signal);
      if (res?.ok) {
        return {
          handled: true,
          content: `Updated description of playlist **${res.data.updatedPlaylist.name}** to: *"${description}"*.`,
        };
      }
    }

    // 1e. Edit song title, artist, description, or add tags
    if (/\b(?:edit|update|change|rename|set|put|add)\b/i.test(lower) && /\b(title|artist|description|tag|tags)\b/i.test(lower) && /\bsong\b/i.test(lower)) {
      // Edit title
      const titleEdit = msg.match(
        /(?:edit|change|update|rename)\s+(?:the\s+)?title\s+(?:of\s+)?(?:the\s+)?song\s+["']?(.+?)["']?\s+(?:to|as)\s+["']?(.+?)["']?$/i
      );
      if (titleEdit) {
        const res = await executeAppOrBackendTool("manage_music", {
          action: "update_song",
          title: titleEdit[1].trim(),
          newTitle: titleEdit[2].trim(),
        }, signal);
        if (res?.ok) {
          return { handled: true, content: `Renamed song to **${res.data.updatedSong.title}** in **${res.data.playlist}**.` };
        }
      }

      // Edit artist
      const artistEdit = msg.match(
        /(?:edit|change|update|set)\s+(?:the\s+)?artist\s+(?:of\s+)?(?:the\s+)?song\s+["']?(.+?)["']?\s+(?:to|as)\s+["']?(.+?)["']?$/i
      );
      if (artistEdit) {
        const res = await executeAppOrBackendTool("manage_music", {
          action: "update_song",
          title: artistEdit[1].trim(),
          artist: artistEdit[2].trim(),
        }, signal);
        if (res?.ok) {
          return { handled: true, content: `Updated artist of **${res.data.updatedSong.title}** to **${res.data.updatedSong.artist}**.` };
        }
      }

      // Edit song description
      const songDescEdit = msg.match(
        /(?:edit|change|update|set|put)\s+(?:the\s+)?description\s+(?:of\s+)?(?:the\s+)?song\s+["']?(.+?)["']?\s+(?:to|as)\s+["']?(.+?)["']?$/i
      );
      if (songDescEdit) {
        const res = await executeAppOrBackendTool("manage_music", {
          action: "update_song",
          title: songDescEdit[1].trim(),
          description: songDescEdit[2].trim(),
        }, signal);
        if (res?.ok) {
          return { handled: true, content: `Updated description of **${res.data.updatedSong.title}**.` };
        }
      }

      // Add tags to song
      const tagEdit = msg.match(
        /(?:add|set)\s+(?:the\s+)?tags?\s+["']?(.+?)["']?\s+(?:to|for|on)\s+(?:the\s+)?song\s+["']?(.+?)["']?$/i
      );
      if (tagEdit) {
        const tags = tagEdit[1].split(/,|\band\b/i).map((t) => t.trim()).filter(Boolean);
        const res = await executeAppOrBackendTool("manage_music", {
          action: "update_song",
          title: tagEdit[2].trim(),
          addTags: tags,
        }, signal);
        if (res?.ok) {
          return { handled: true, content: `Added tags **${tags.join(", ")}** to **${res.data.updatedSong.title}**.` };
        }
      }
    }

    // 1f. Count / List playlists and songs
    if (
      /\b(how many|count|total|list|show|what|see|tell me about)\b/i.test(lower) &&
      !/\b(add|put|insert|create|make|delete|delet|remove|rename|move|edit)\b/i.test(lower)
    ) {
      const res = await executeAppOrBackendTool("manage_music", { action: "list" }, signal);
      if (res?.ok && res.data) {
        const playlists = res.data.playlists || [];
        const totalSongs = playlists.reduce((acc: number, p: any) => acc + (p.songs?.length || 0), 0);
        if (playlists.length === 0) {
          return { handled: true, content: "You currently have **0 playlists** and **0 songs** in your Music section." };
        }
        const lines = playlists.map((p: any) => {
          const songs = p.songs || [];
          const preview =
            songs.length > 0
              ? songs
                  .slice(0, 8)
                  .map((s: any, idx: number) => `  ${idx + 1}. ${s.title}${s.artist ? ` — *${s.artist}*` : ""}`)
                  .join("\n") + (songs.length > 8 ? `\n  *...and ${songs.length - 8} more*` : "")
              : "  - *(empty)*";
          return `**${p.name}** (${songs.length} ${songs.length === 1 ? "song" : "songs"})${p.description ? ` — _${p.description}_` : ""}:\n${preview}`;
        });
        return {
          handled: true,
          content: `You have **${totalSongs} ${totalSongs === 1 ? "song" : "songs"}** across **${playlists.length} ${playlists.length === 1 ? "playlist" : "playlists"}**:\n\n${lines.join("\n\n")}`,
        };
      }
    }

    // 1g. Delete playlist
    const delPlMatch = msg.match(/(?:delete|delet|remove)\s+(?:the\s+)?(["']?[a-zA-Z0-9 _-]+?["']?\s+)?playlist(?:\s+(?:named|called)?\s*["']?([a-zA-Z0-9 _-]+?)["']?)?$/i);
    if (delPlMatch && !/\bsong\b/i.test(lower)) {
      const candidate = cleanPlaylistName(delPlMatch[2] || delPlMatch[1] || "that");
      const res = await executeAppOrBackendTool("manage_music", {
        action: "delete_playlist",
        playlistName: candidate || "that",
      }, signal);
      if (res?.ok && res.data?.deleted) {
        return { handled: true, content: `Deleted playlist **${res.data.deleted.name}**.` };
      }
    }

    // 1h. Create playlist ONLY (no song addition)
    const createPlMatch = msg.match(/(?:create|make|new)\s+(?:a\s+)?playlist\s+(?:named\s+|called\s+)?["']?([^"'\n,]+?)["']?$/i);
    if (createPlMatch && !/\badd\b/i.test(lower)) {
      const playlistName = cleanPlaylistName(createPlMatch[1]);
      const res = await executeAppOrBackendTool("manage_music", {
        action: "create_playlist",
        playlistName,
      }, signal);
      if (res?.ok) {
        return {
          handled: true,
          content: `Created playlist **${res.data.created.name}** in your Music section.`,
        };
      }
    }

    // 1i. Create playlist AND/OR add song (+ optional autoPlay)
    if (/\badd\b/i.test(lower)) {
      let playlistName = "that";
      let createIfMissing = true;

      // Pattern 1: "create a playlist named Ai and add a song ... into it"
      const createThenAdd = msg.match(
        /(?:create|make)\s+(?:a\s+)?playlist\s+(?:named\s+|called\s+)?["']?([a-zA-Z0-9 _-]+?)["']?\s+(?:and|then)\b/i
      );
      // Pattern 2: "onto that playlist" / "to Ai playlist" / "in XYZ playlist"
      const intoPl = msg.match(
        /(?:to|in|into|onto|go to)\s+(?:the\s+)?["']?([a-zA-Z0-9 _-]+?)["']?\s+playlist\b/i
      );
      // Pattern 3: "playlist named Ai" / "playlist Ai"
      const afterPl = msg.match(
        /playlist\s+(?:named\s+|called\s+)?["']?([a-zA-Z0-9 _-]+?)["']?(?:\s+and|\s+to|\s*$)/i
      );

      if (createThenAdd) {
        playlistName = cleanPlaylistName(createThenAdd[1]);
      } else if (intoPl) {
        playlistName = cleanPlaylistName(intoPl[1]);
      } else if (afterPl) {
        playlistName = cleanPlaylistName(afterPl[1]);
      } else if (/\b(?:into\s+it|in\s+it|to\s+it)\b/i.test(lower)) {
        playlistName = "that";
      }

      if (/^(?:that|this|the|same|it|current)$/i.test(playlistName)) {
        createIfMissing = false;
      }

      let songQuery = "";
      const addQuoteMatch = msg.match(/add\s+(?:a\s+)?(?:song\s+)?["']([^"']+)["']/i);
      if (addQuoteMatch) {
        songQuery = addQuoteMatch[1].trim();
        const afterQuote = msg.slice(msg.indexOf(addQuoteMatch[0]) + addQuoteMatch[0].length);
        const byMatch = afterQuote.match(/^\s*(?:song\s+)?(?:of|by|from)\s+(.+?)(?:\s+(?:in|to|into|onto|and)\s+|$)/i);
        if (byMatch) songQuery = `${songQuery} ${byMatch[1].trim()}`;
      } else {
        const addRawMatch = msg.match(
          /add\s+(?:the\s+|a\s+)?(?:song\s+)?(.+?)(?:\s+(?:to|in|into|onto)\s+(?:the\s+)?(?:[a-zA-Z0-9 _-]+\s+playlist|it)\b|\s+and\s+(?:start\s+)?play|$)/i
        );
        if (addRawMatch) {
          songQuery = addRawMatch[1]
            .replace(/\bsong\s+of\b/gi, "")
            .replace(/\bsong\s+by\b/gi, "")
            .replace(/\bsong\s*$/gi, "")
            .trim();
        }
      }

      if (songQuery) {
        const res = await executeAppOrBackendTool(
          "manage_music",
          {
            action: "search_and_add_song",
            playlistName,
            query: songQuery,
            createIfMissing,
            autoPlay: wantsAutoPlay,
          },
          signal
        );
        if (res?.ok && res.data?.addedSong) {
          const s = res.data.addedSong;
          return {
            handled: true,
            content: `Added **${s.title}** (${s.artist}) to playlist **${res.data.playlist}**${res.data.autoPlayed ? " and started playing it" : ""}!\n\n- YouTube ID: \`${s.youtubeId}\`\n- Saved to your local Music library.`,
          };
        }
      }
    }
  }

  // ─── 2. CALENDAR: List / Delete / Clear / Single & Multi-Event Scheduling ──
  if (/\b(calendar|calander|event|events|schedule|meeting|reminder)\b/i.test(lower)) {
    // 2a. Delete / Clear schedule or events (handles typos like "delet schedule", "clear calendar", "delete today's events", "delete event X")
    if (/\b(delete|delet|del|remove|clear|cancel)\b/i.test(lower)) {
      const hasToday = /\btoday\b/i.test(lower);
      const hasTomorrow = /\b(?:tomorrow|tommorw|tomorow|tmrw)\b/i.test(lower);

      // Clear entire schedule/calendar or all events
      if (
        /\b(all|entire|whole|everything)\b/i.test(lower) ||
        /^(?:please\s+)?(?:delete|delet|del|remove|clear)\s+(?:the\s+|my\s+)?(?:calendar|calander|schedule|events?)$/i.test(lower)
      ) {
        const res = await executeAppOrBackendTool("manage_calendar_events", { action: "clear" }, signal);
        if (res?.ok) {
          return {
            handled: true,
            content: `Cleared **${res.data.deletedCount}** ${res.data.deletedCount === 1 ? "event" : "events"} from your Calendar.`,
          };
        }
      }

      // Delete today's or tomorrow's schedule/events
      if ((hasToday || hasTomorrow) && !/["']([^"']+)["']/.test(msg)) {
        const datesToClear: string[] = [];
        if (hasToday) datesToClear.push("today");
        if (hasTomorrow) datesToClear.push("tomorrow");
        let totalDeleted = 0;
        for (const d of datesToClear) {
          const res = await executeAppOrBackendTool("manage_calendar_events", {
            action: "delete_matching",
            date: d,
          }, signal);
          if (res?.ok) totalDeleted += res.data.deletedCount || 0;
        }
        return {
          handled: true,
          content: `Deleted **${totalDeleted}** ${totalDeleted === 1 ? "event" : "events"} for ${datesToClear.join(" and ")}.`,
        };
      }

      // Delete by title
      const delTitleMatch =
        msg.match(/["']([^"']+)["']/) ||
        msg.match(/(?:delete|delet|del|remove|cancel)\s+(?:the\s+)?(?:calendar\s+)?(?:event|schedule)\s+(?:named\s+|called\s+)?(.+?)$/i);
      if (delTitleMatch) {
        const matchTitle = delTitleMatch[1].trim();
        const res = await executeAppOrBackendTool("manage_calendar_events", {
          action: "delete_matching",
          matchTitle,
        }, signal);
        if (res?.ok) {
          if (res.data.deletedCount > 0) {
            return {
              handled: true,
              content: `Deleted **${res.data.deletedCount}** calendar ${res.data.deletedCount === 1 ? "event" : "events"} matching **"${matchTitle}"**.`,
            };
          }
          return {
            handled: true,
            content: `No calendar events found matching **"${matchTitle}"**.`,
          };
        }
      }
    }

    // 2b. List events
    if (
      /\b(show|list|what|see|check|how many|tell)\b/i.test(lower) &&
      !/\b(add|create|schedule|book|set|place|delete|delet|remove|cancel)\b/i.test(lower)
    ) {
      const res = await executeAppOrBackendTool("manage_calendar_events", { action: "list" }, signal);
      if (res?.ok && res.data) {
        const events: any[] = res.data.events || [];
        const todayStr = new Date().toLocaleDateString("en-CA");
        const todayEvents = events
          .filter((e) => (e.start || "").startsWith(todayStr))
          .sort((a, b) => (a.start || "").localeCompare(b.start || ""));

        if (events.length === 0) {
          return { handled: true, content: "You have **0 events** in your Calendar." };
        }
        const fmtEv = (e: any) => {
          const st = new Date(e.start).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
          const en = new Date(e.end).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
          return `- **${e.title}** (${(e.start || "").slice(0, 10)}, ${st} – ${en})`;
        };
        if (/\btoday\b/i.test(lower)) {
          return {
            handled: true,
            content:
              todayEvents.length > 0
                ? `You have **${todayEvents.length}** ${todayEvents.length === 1 ? "event" : "events"} today:\n\n${todayEvents.map(fmtEv).join("\n")}`
                : `You have **0 events** scheduled for today (${events.length} total in your calendar).`,
          };
        }
        return {
          handled: true,
          content: `You have **${events.length}** total calendar ${events.length === 1 ? "event" : "events"} (${todayEvents.length} today):\n\n${events.slice(0, 15).map(fmtEv).join("\n")}`,
        };
      }
    }

    // 2c. Add / Schedule single OR multiple events across days with gap intervals & distinct colors
    if (/\b(add|create|schedule|put|set|place)\b/i.test(lower)) {
      // Determine target dates
      const dates: string[] = [];
      if (/\btoday\b/i.test(lower)) dates.push("today");
      if (/\b(?:tomorrow|tommorw|tomorow|tmrw)\b/i.test(lower)) dates.push("tomorrow");
      const isoDates = msg.match(/\b\d{4}-\d{2}-\d{2}\b/g);
      if (isoDates) {
        for (const d of isoDates) {
          if (!dates.includes(d)) dates.push(d);
        }
      }
      if (dates.length === 0) dates.push("today");

      // Parse time range (e.g. "10am to 11:20 am")
      let startMins = 9 * 60;
      let durationMins = 60;
      const rangeMatch = msg.match(
        /(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\s*(?:to|-|–|till|until)\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/i
      );
      if (rangeMatch) {
        const s = parseTimeToMinutes(rangeMatch[1]);
        const e = parseTimeToMinutes(rangeMatch[2]);
        if (s !== null) {
          startMins = s;
          if (e !== null && e > s) durationMins = e - s;
        }
      } else {
        const singleTime = msg.match(/\bat\s+(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/i);
        if (singleTime) {
          const s = parseTimeToMinutes(singleTime[1]);
          if (s !== null) startMins = s;
        }
      }

      // Parse gap interval (e.g. "gap interval of 1hr each", "1 hour gap", "30 min gap")
      let gapMins = 0;
      const gapMatch =
        msg.match(/(?:gap|interval)(?:\s+of)?\s+(\d+(?:\.\d+)?)\s*(hr|hrs|hour|hours|min|mins|minute|minutes)/i) ||
        msg.match(/(\d+(?:\.\d+)?)\s*(hr|hrs|hour|hours|min|mins|minute|minutes)\s*(?:gap|interval)/i);
      if (gapMatch) {
        const val = parseFloat(gapMatch[1]);
        const unit = gapMatch[2].toLowerCase();
        gapMins = unit.startsWith("h") ? Math.round(val * 60) : Math.round(val);
      }

      // Parse titles list or single title (supports both quoted and unquoted voice lists)
      let titles: string[] = [];
      const titleSectionMatch = msg.match(/(?:title(?:s)?\s+of\s+events?|titles?(?:\s+are)?|events?\s+(?:named|called|are))\s+["']([^"']+)["']/i);
      const quotedListMatch = msg.match(/["']([^"']+,[^"']+)["']/);
      const unquotedListMatch = msg.match(
        /(?:title(?:s)?(?:\s+to|\s+as|\s+of)?(?:\s+different\s+class(?:es)?\s+of|\s+of)?|classes?\s+of|subjects?\s+of)\s+([a-zA-Z0-9 ,.&/-]+?)(?:\s+etc\.?|\s+and\s+so\s+on)?$/i
      );
      if (titleSectionMatch) {
        titles = parseTitlesList(titleSectionMatch[1]);
      } else if (quotedListMatch) {
        titles = parseTitlesList(quotedListMatch[1]);
      } else if (unquotedListMatch) {
        titles = parseTitlesList(unquotedListMatch[1].replace(/\b(?:etc\.?|and\s+so\s+on)\b/gi, ""));
      } else {
        const singleQuoted = msg.match(/["']([^"']+)["']/);
        if (singleQuoted) {
          titles = [singleQuoted[1].trim()];
        } else {
          const namedMatch = msg.match(/(?:named|called|titled)\s+([a-zA-Z0-9 _-]+?)(?:\s+(?:in|on|for|at|from|today|tomorrow)\b|$)/i);
          const beforeEventMatch = msg.match(/(?:add|create|schedule)\s+(?:an?\s+)?([a-zA-Z0-9 _-]+?)\s+event\b/i);
          const afterEventMatch = msg.match(/event\s+([a-zA-Z0-9 _-]+?)(?:\s+(?:in|on|for|at|from|today|tomorrow)\b|$)/i);
          if (namedMatch) titles = [namedMatch[1].trim()];
          else if (beforeEventMatch) titles = [beforeEventMatch[1].trim()];
          else if (afterEventMatch) titles = [afterEventMatch[1].trim()];
        }
      }

      // Handle "N more events" (pads remaining slots if fewer titles than N+1 were spoken)
      const moreMatch = msg.match(/(\d+)\s+more\s+events?/i);
      if (moreMatch) {
        const expectedTotal = 1 + parseInt(moreMatch[1], 10);
        if (titles.length === 0) {
          titles = Array.from({ length: expectedTotal }, (_, i) => `Event ${i + 1}`);
        } else if (titles.length < expectedTotal) {
          while (titles.length < expectedTotal) {
            titles.push(`Class ${titles.length + 1}`);
          }
        }
      }

      if (titles.length > 0) {
        const batchEvents: any[] = [];
        for (const date of dates) {
          let cursorMins = startMins;
          titles.forEach((title, idx) => {
            const evStart = cursorMins;
            const evEnd = cursorMins + durationMins;
            batchEvents.push({
              title,
              date,
              startTime: minutesToHHMM(evStart),
              endTime: minutesToHHMM(evEnd),
              color: DISTINCT_EVENT_COLORS[idx % DISTINCT_EVENT_COLORS.length],
            });
            cursorMins = evEnd + gapMins;
          });
        }

        const res = await executeAppOrBackendTool(
          "manage_calendar_events",
          { action: "add_batch", events: batchEvents },
          signal
        );
        if (res?.ok && res.data?.added) {
          const created: any[] = res.data.added;
          const summaryLines = created.map((ev, i) => {
            const datePart = (ev.start || "").slice(0, 10);
            const st = new Date(ev.start).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
            const en = new Date(ev.end).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
            return `${i + 1}. **${ev.title}** — ${datePart} (${st} – ${en})`;
          });
          return {
            handled: true,
            content: `Scheduled **${created.length} ${created.length === 1 ? "event" : "events"}** in your Calendar (${dates.join(" & ")}, ${minutesToDisplay(startMins)} start, ${durationMins} min each${gapMins > 0 ? `, ${gapMins} min gap` : ""}, distinct colors):\n\n${summaryLines.join("\n")}`,
          };
        }
      }
    }
  }

  // ─── 3. TASKS / TODOS ──────────────────────────────────────────────────────
  if (/\b(task|tasks|todo|todos|to-do)\b/i.test(lower)) {
    if (
      /\b(how many|count|list|show|what|see|pending|completed)\b/i.test(lower) &&
      !/\b(add|create|delete|delet|remove|complete|mark)\b/i.test(lower)
    ) {
      const res = await executeAppOrBackendTool("manage_tasks", { action: "list" }, signal);
      if (res?.ok && res.data) {
        const tasks: any[] = res.data.tasks || [];
        const completed = tasks.filter((t) => t.completed).length;
        const pending = tasks.length - completed;
        if (tasks.length === 0) {
          return { handled: true, content: "You currently have **0 tasks**." };
        }
        const lines = tasks
          .slice(0, 15)
          .map((t) => `- [${t.completed ? "x" : " "}] **${t.title}** (${t.priority || "Medium"})`);
        return {
          handled: true,
          content: `You have **${tasks.length} tasks** (${completed} completed, ${pending} pending):\n\n${lines.join("\n")}`,
        };
      }
    }

    const addTaskMatch = msg.match(/(?:add|create|new)\s+(?:a\s+)?(?:task|todo|to-do)\s+["']?([^"'\n]+?)["']?$/i);
    if (addTaskMatch) {
      const title = addTaskMatch[1].trim();
      const res = await executeAppOrBackendTool("manage_tasks", { action: "add", title }, signal);
      if (res?.ok && res.data?.added) {
        return { handled: true, content: `Added task **${res.data.added.title}** to your To-Do list.` };
      }
    }

    const delTaskMatch = msg.match(/(?:delete|delet|remove)\s+(?:the\s+)?(?:task|todo)\s+["']?([^"'\n]+?)["']?$/i);
    if (delTaskMatch) {
      const res = await executeAppOrBackendTool("manage_tasks", {
        action: "delete",
        matchTitle: delTaskMatch[1].trim(),
      }, signal);
      if (res?.ok && res.data?.deleted) {
        return { handled: true, content: `Deleted task **${res.data.deleted.title}**.` };
      }
    }
  }

  // ─── 4. ADMIN PANEL / USAGE / TIME SPENT / STUDY OVERVIEW + GRAPH ─────────
  if (
    /\b(admin panel|overview|how much.*study|time spent|usage|screen time|streak|page.*time|different page)\b/i.test(
      lower
    )
  ) {
    const res = await executeAppOrBackendTool(
      "get_app_overview",
      { sections: ["analytics"] },
      signal
    );
    if (res?.ok && res.data?.analytics) {
      const a = res.data.analytics;
      const pages: any[] = a.overallPageBreakdown || [];
      const wantsGraph = /\b(graph|chart|plot|visual|pie|bar|line)\b/i.test(lower);
      const chartType = /\bpie\b/i.test(lower)
        ? "pie"
        : /\bline\b/i.test(lower)
        ? "line"
        : /\barea\b/i.test(lower)
        ? "area"
        : "bar";

      const pageLines =
        pages.length > 0
          ? pages
              .map((p) => `- **${p.page}**: ${fmtDuration(p.seconds)} (${p.percentage}%)`)
              .join("\n")
          : "- *No page time recorded yet. Browse sections in StudE to accumulate real-time usage.*";

      let chartBlock = "";
      if (wantsGraph && pages.length > 0) {
        const chartPayload = {
          title: "Overall Time Spent by Page",
          subtitle: `Total tracked across all days: ${fmtDuration(a.totalTrackedSecondsAllDays)}`,
          chartType,
          unit: "minutes",
          data: pages.map((p) => ({
            name: p.page,
            value: Number((p.seconds / 60).toFixed(1)),
          })),
        };
        chartBlock = `\n\n\`\`\`chart\n${JSON.stringify(chartPayload, null, 2)}\n\`\`\``;
      }

      return {
        handled: true,
        content: `### StudE Admin Panel & Usage Overview

- **Study Session Today**: ${fmtDuration(a.studySessionTodaySeconds)}
- **Current Streak**: ${a.streakCurrentDays} ${a.streakCurrentDays === 1 ? "day" : "days"} (${a.streakEarnedDays} total earned)
- **Screen Time Today / Total**: ${fmtDuration(a.screenTimeTodaySeconds)} / ${fmtDuration(a.screenTimeTotalSeconds)}
- **Tracked Site Time Today / All-Time**: ${fmtDuration(a.todayTrackedSeconds)} / ${fmtDuration(a.totalTrackedSecondsAllDays)}
- **Quizzes Taken**: ${a.quizResultsCount} | **Lockdowns Completed**: ${a.lockdownCompleted}

#### Time Spent by Page
${pageLines}${chartBlock}`,
      };
    }
  }

  // ─── 5. WATER TRACKER & HYDRATION SETTINGS ────────────────────────────────
  if (/\b(water|hydration|glass)\b/i.test(lower)) {
    if (/\b(fill|drink|drank|log|add)\b/i.test(lower) && !/\b(target|goal|reminder|every|serving|per drink)\b/i.test(lower)) {
      const mlMatch = msg.match(/(\d+)\s*ml/i);
      const res = await executeAppOrBackendTool("manage_water_and_settings", {
        action: "log_water",
        ...(mlMatch ? { amountMl: parseInt(mlMatch[1], 10) } : {}),
      }, signal);
      if (res?.ok && res.data?.waterDay) {
        return {
          handled: true,
          content: `Filled your water glass! Today's total: **${res.data.waterDay.consumedLiters} L** (${res.data.waterDay.drinksCount} drinks).`,
        };
      }
    }
    if (/\b(turn off|disable|off)\b/i.test(lower) && /\breminder\b/i.test(lower)) {
      const res = await executeAppOrBackendTool("manage_water_and_settings", {
        action: "update_water_settings",
        enabled: false,
      }, signal);
      if (res?.ok) return { handled: true, content: "Turned **off** the Hydration & Water Reminder." };
    }
    if (/\b(turn on|enable|on)\b/i.test(lower) && /\breminder\b/i.test(lower)) {
      const res = await executeAppOrBackendTool("manage_water_and_settings", {
        action: "update_water_settings",
        enabled: true,
      }, signal);
      if (res?.ok) return { handled: true, content: "Turned **on** the Hydration & Water Reminder." };
    }
    const targetMatch = msg.match(/(?:target|goal)\s*(?:to|as|=)?\s*(\d+(?:\.\d+)?)\s*(?:l|liter|liters)?/i);
    const servingMatch = msg.match(/(?:amount\s+per\s+drink|serving)\s*(?:to|as|=)?\s*(\d+)\s*ml/i);
    const remMatch = msg.match(/remind(?:er)?\s*(?:every)?\s*(\d+)\s*(min|mins|minute|minutes|hr|hrs|hour|hours)/i);
    if (targetMatch || servingMatch || remMatch) {
      const res = await executeAppOrBackendTool("manage_water_and_settings", {
        action: "update_water_settings",
        ...(targetMatch ? { targetLiters: parseFloat(targetMatch[1]) } : {}),
        ...(servingMatch ? { servingMl: parseInt(servingMatch[1], 10) } : {}),
        ...(remMatch
          ? {
              reminderValue: parseInt(remMatch[1], 10),
              reminderUnit: remMatch[2].toLowerCase().startsWith("h") ? "hours" : "minutes",
            }
          : {}),
      }, signal);
      if (res?.ok && res.data?.waterSettings) {
        const s = res.data.waterSettings;
        return {
          handled: true,
          content: `Updated Hydration Settings:\n- **Daily Target**: ${s.targetLiters} L\n- **Amount per Drink**: ${s.servingMl} ml\n- **Reminder**: Every ${s.reminderValue} ${s.reminderUnit} (${s.enabled ? "Enabled" : "Disabled"})`,
        };
      }
    }
    if (/\b(how much|check|show|status|today)\b/i.test(lower)) {
      const res = await executeAppOrBackendTool("manage_water_and_settings", {
        action: "get_water",
      }, signal);
      if (res?.ok && res.data) {
        const d = res.data.day || {};
        const s = res.data.settings || {};
        return {
          handled: true,
          content: `Today's Water Intake: **${d.consumedLiters || 0} L** / **${s.targetLiters || 3} L** (${d.drinksCount || 0} drinks).`,
        };
      }
    }
  }

  // ─── 5b. COUNTDOWN DATE & WEATHER / LOCATION ──────────────────────────────
  if (/\bcountdown\b/i.test(lower) && /\b\d{4}-\d{2}-\d{2}\b/.test(msg)) {
    const dMatch = msg.match(/\b(\d{4}-\d{2}-\d{2})\b/);
    if (dMatch) {
      await executeAppOrBackendTool("manage_water_and_settings", {
        action: "set_countdown_date",
        date: dMatch[1],
      }, signal);
      return { handled: true, content: `Updated Dashboard Countdown target date to **${dMatch[1]}**.` };
    }
  }

  if (/\b(weather|temperature|location|city)\b/i.test(lower)) {
    const cityMatch = msg.match(/(?:location|city|temperature(?:\s+location)?|weather(?:\s+location)?)\s+(?:to|in|for|as)\s+([a-zA-Z\s,]+?)$/i);
    if (cityMatch) {
      const cityQuery = cityMatch[1].trim();
      await executeAppOrBackendTool("manage_water_and_settings", {
        action: "manage_weather_season",
        cityQuery,
      }, signal);
      return { handled: true, content: `Updated Weather & Temperature location to **${cityQuery}**.` };
    }
    if (/\b(turn off|disable)\s+weather\b/i.test(lower)) {
      await executeAppOrBackendTool("manage_water_and_settings", {
        action: "manage_weather_season",
        weatherEnabled: false,
      }, signal);
      return { handled: true, content: "Turned **off** live weather." };
    }
    if (/\b(turn on|enable)\s+weather\b/i.test(lower)) {
      await executeAppOrBackendTool("manage_water_and_settings", {
        action: "manage_weather_season",
        weatherEnabled: true,
      }, signal);
      return { handled: true, content: "Turned **on** live weather." };
    }
  }

  // ─── 5c. MUSIC PLAYER QUICK CONTROLS (Volume / Seek +5/-5 / Shuffle / Repeat / Expand / Minimize)
  if (/\b(expand|minimize)\s+(?:the\s+)?(?:music\s+)?player\b/i.test(lower)) {
    const cmd = /expand/i.test(lower) ? "expand" : "minimize";
    await executeAppOrBackendTool("manage_music", { action: "player_control", playbackCommand: cmd }, signal);
    return { handled: true, content: `${cmd === "expand" ? "Expanded" : "Minimized"} the Music Player.` };
  }
  if (/\b(?:forward|seek|skip)\s*\+?\s*(\d+)\s*(?:s|sec|seconds?)\b/i.test(lower) || /\+\s*(\d+)\s*(?:s|sec)/i.test(lower)) {
    const m = lower.match(/(\d+)\s*(?:s|sec)/);
    const delta = m ? parseInt(m[1], 10) : 5;
    await executeAppOrBackendTool("manage_music", { action: "player_control", playbackCommand: "seek_delta", delta }, signal);
    return { handled: true, content: `Seeked forward **+${delta} seconds**.` };
  }
  if (/\b(?:backward|rewind|back)\s*-?\s*(\d+)\s*(?:s|sec|seconds?)\b/i.test(lower) || /-\s*(\d+)\s*(?:s|sec)/i.test(lower)) {
    const m = lower.match(/(\d+)\s*(?:s|sec)/);
    const delta = -(m ? parseInt(m[1], 10) : 5);
    await executeAppOrBackendTool("manage_music", { action: "player_control", playbackCommand: "seek_delta", delta }, signal);
    return { handled: true, content: `Seeked backward **${delta} seconds**.` };
  }
  if (/^(?:increase|raise|turn up)\s+(?:the\s+)?volume$/i.test(lower)) {
    await executeAppOrBackendTool("manage_music", { action: "player_control", playbackCommand: "volume_delta", delta: 0.15 }, signal);
    return { handled: true, content: "Increased music volume." };
  }
  if (/^(?:decrease|lower|turn down)\s+(?:the\s+)?volume$/i.test(lower)) {
    await executeAppOrBackendTool("manage_music", { action: "player_control", playbackCommand: "volume_delta", delta: -0.15 }, signal);
    return { handled: true, content: "Decreased music volume." };
  }
  if (/^(?:mute|unmute)\s*(?:music|audio|player)?$/i.test(lower)) {
    await executeAppOrBackendTool("manage_music", { action: "player_control", playbackCommand: "mute" }, signal);
    return { handled: true, content: "Toggled mute on the Music Player." };
  }

  // ─── 5d. ZEN MIXER QUICK CONTROLS ──────────────────────────────────────────
  if (/\b(zen mixer|ambient)\b/i.test(lower)) {
    if (/\bstop\s+all\b/i.test(lower)) {
      await executeAppOrBackendTool("manage_zen_mixer", { action: "stop_all" }, signal);
      return { handled: true, content: "Stopped all Zen Mixer tracks." };
    }
    const volMatch = msg.match(/(?:set|change)\s+([a-zA-Z0-9 ]+?)\s+volume\s+(?:to\s+)?(\d+)/i);
    if (volMatch) {
      await executeAppOrBackendTool("manage_zen_mixer", {
        action: "set_volume",
        trackName: volMatch[1].trim(),
        volume: parseInt(volMatch[2], 10),
      }, signal);
      return { handled: true, content: `Set **${volMatch[1].trim()}** volume to **${volMatch[2]}%** in Zen Mixer.` };
    }
    const playZen = msg.match(/(?:play|turn on|start)\s+([a-zA-Z0-9 ]+?)\s+in\s+zen\s+mixer/i);
    if (playZen) {
      await executeAppOrBackendTool("manage_zen_mixer", { action: "play_track", trackName: playZen[1].trim() }, signal);
      return { handled: true, content: `Started **${playZen[1].trim()}** in Zen Mixer.` };
    }
    const pauseZen = msg.match(/(?:pause|stop|turn off)\s+([a-zA-Z0-9 ]+?)\s+in\s+zen\s+mixer/i);
    if (pauseZen) {
      await executeAppOrBackendTool("manage_zen_mixer", { action: "pause_track", trackName: pauseZen[1].trim() }, signal);
      return { handled: true, content: `Paused **${pauseZen[1].trim()}** in Zen Mixer.` };
    }
  }

  // ─── 5e. ADMIN EXPORT / API KEYS ───────────────────────────────────────────
  if (/^(?:export|download)\s+(?:all\s+)?(?:app\s+)?(?:data|backup)$/i.test(lower)) {
    const res = await executeAppOrBackendTool("manage_admin_panel", { action: "export_data" }, signal);
    if (res?.ok) {
      return { handled: true, content: `Exported **${res.data.exportedKeysCount}** StudE data keys as a JSON backup download.` };
    }
  }

  // ─── 6. THEME & NAVIGATION ─────────────────────────────────────────────────
  if (/^(?:switch|change|set|turn)\s+(?:to\s+)?(dark|light)\s*(?:mode|theme)?$/i.test(lower)) {
    const theme = /light/i.test(lower) ? "light" : "dark";
    await executeAppOrBackendTool("manage_water_and_settings", { action: "set_theme", theme }, signal);
    return { handled: true, content: `Switched StudE theme to **${theme} mode**.` };
  }

  const navMatch = lower.match(/^(?:open|go to|navigate to)\s+(home|dashboard|calendar|calander|music|pdf|video|videos|saves|quiz|questions|admin|others|ambient)(?:\s+page|\s+section)?$/i);
  if (navMatch) {
    const target = navMatch[1].toLowerCase();
    const routeMap: Record<string, string> = {
      home: "/",
      dashboard: "/",
      calendar: "/calendar",
      calander: "/calendar",
      music: "/music",
      pdf: "/pdf",
      video: "/video",
      videos: "/video",
      saves: "/saves",
      quiz: "/quiz",
      questions: "/questions",
      admin: "/admin",
      others: "/others",
      ambient: "/ambient",
    };
    const route = routeMap[target] || "/";
    await executeAppOrBackendTool("manage_water_and_settings", { action: "navigate_to", route }, signal);
    return { handled: true, content: `Navigated to **${target}** (\`${route}\`).` };
  }

  return null;
}
