import { createContext, useContext, ReactNode, useState, useEffect, useRef, useCallback } from "react";
import { idbSet, idbGet } from "@/lib/idb";
import { loadYouTubeApi } from "@/lib/youtube-api";
import { useWorkspaceContext } from "./WorkspaceContext";
import { getInvidiousInstances, getPipedInstances } from "@/utils/youtube";
import { resolveYouTubeDirectStream } from "@/utils/streamResolver";
import { getBackendBaseUrl } from "@/lib/apiConfig";
import { toast } from "@/hooks/use-toast";

export interface Song {
  id: string;
  title: string;
  artist: string;
  description?: string;
  tags?: string[];
  url: string;
  youtubeId?: string;
  coverUrl?: string;
  duration?: number;
  isLocal?: boolean;
  idbKey?: string;
}

export interface Playlist {
  id: string;
  name: string;
  songs: Song[];
}

interface MusicContextType {
  playlists: Playlist[];
  currentSong: Song | null;
  currentPlaylistId: string | null;
  isPlaying: boolean;
  volume: number;
  isMuted: boolean;
  progress: number;
  duration: number;
  isShuffle: boolean;
  repeatMode: "none" | "one" | "all";
  loopAB: [number, number] | null;
  setLoopAB: (range: [number, number] | null) => void;
  reorderPlaylists: (newPlaylists: Playlist[]) => void;
  reorderSongs: (playlistId: string, newSongs: Song[]) => void;
  addPlaylist: (name: string) => void;
  addPlaylistWithSongs: (name: string, songs: Song[]) => string;
  deletePlaylist: (id: string) => void;
  renamePlaylist: (id: string, name: string) => void;
  addSongToPlaylist: (playlistId: string, song: Song) => void;
  addLocalSongToPlaylist: (playlistId: string, song: Song, fileData: ArrayBuffer) => Promise<void>;
  removeSongFromPlaylist: (playlistId: string, songId: string) => void;
  updateSong: (playlistId: string, songId: string, updates: Partial<Song>) => void;
  playSong: (song: Song, playlistId?: string) => void;
  togglePlay: () => void;
  stopMusic: () => void;
  setVolume: (v: number) => void;
  toggleMute: () => void;
  seek: (time: number) => void;
  nextSong: () => void;
  prevSong: () => void;
  toggleShuffle: () => void;
  toggleRepeat: () => void;
  getAudioElement: () => HTMLAudioElement | null;
  analyserNode: AnalyserNode | null;
}

const MusicContext = createContext<MusicContextType | undefined>(undefined);

function loadPlaylistsFromStorage(): Playlist[] {
  try {
    const item = window.localStorage.getItem("jee_playlists");
    if (item) return JSON.parse(item);
  } catch {}
  return [{ id: "default", name: "Favorites", songs: [] }];
}

function resolveUrl(url: string): string {
  const base = getBackendBaseUrl();
  if (url.startsWith("yt:")) {
    const videoId = url.slice(3);
    const ytUrl = `https://www.youtube.com/watch?v=${videoId}`;
    const path = `/api/stream?url=${encodeURIComponent(ytUrl)}`;
    return base ? `${base}${path}` : path;
  }
  if (url.startsWith("/api/")) {
    return base ? `${base}${url}` : url;
  }
  return url;
}

const YT_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

function isYouTubeHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return (
    h === "youtube.com" ||
    h === "www.youtube.com" ||
    h === "m.youtube.com" ||
    h === "music.youtube.com" ||
    h === "youtu.be" ||
    h === "www.youtu.be" ||
    h === "youtube-nocookie.com" ||
    h === "www.youtube-nocookie.com"
  );
}

function extractYtIdFromUrl(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl);
    if (!isYouTubeHost(u.hostname)) return null;
    if (u.hostname.endsWith("youtu.be")) {
      const id = u.pathname.slice(1).split(/[/?#]/)[0];
      return id && YT_ID_RE.test(id) ? id : null;
    }
    const v = u.searchParams.get("v");
    if (v && YT_ID_RE.test(v)) return v;
    const m = u.pathname.match(/^\/(?:embed|shorts|live|v)\/([a-zA-Z0-9_-]{11})/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

function getYouTubeId(song: Song): string | null {
  if (song.youtubeId && YT_ID_RE.test(song.youtubeId)) return song.youtubeId;
  if (song.url?.startsWith("yt:")) {
    const id = song.url.slice(3).trim();
    return YT_ID_RE.test(id) ? id : null;
  }
  if (song.url?.includes("/api/stream?url=")) {
    try {
      const inner = decodeURIComponent(song.url.split("url=")[1]?.split("&")[0] ?? "");
      return extractYtIdFromUrl(inner);
    } catch {}
  }
  if (song.url) {
    return extractYtIdFromUrl(song.url);
  }
  return null;
}

function extractJsonObjectAfterMarker(html: string, marker: string): any | null {
  const idx = html.indexOf(marker);
  if (idx === -1) return null;
  const start = html.indexOf("{", idx);
  if (start === -1) return null;
  let depth = 0;
  let inStr = false;
  let escape = false;
  for (let i = start; i < html.length; i++) {
    const ch = html[i];
    if (escape) { escape = false; continue; }
    if (ch === "\\") { escape = true; continue; }
    if (ch === '"') { inStr = !inStr; continue; }
    if (inStr) continue;
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(html.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

export function MusicProvider({ children }: { children: ReactNode }) {
  const { writeMedia, readMediaAsArrayBuffer } = useWorkspaceContext();
  const [playlists, setPlaylists] = useState<Playlist[]>(loadPlaylistsFromStorage);
  const [currentSong, setCurrentSong] = useState<Song | null>(null);
  const [currentPlaylistId, setCurrentPlaylistId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [volume, setVolumeState] = useState(0.8);
  const [isMuted, setIsMuted] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isShuffle, setIsShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<"none" | "one" | "all">("none");
  const [loopAB, setLoopAB] = useState<[number, number] | null>(null);
  const [analyserNode, setAnalyserNode] = useState<AnalyserNode | null>(null);

  // HTML5 Audio refs
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  // YouTube IFrame refs
  const ytPlayerRef = useRef<any>(null);
  const ytDivRef = useRef<HTMLDivElement | null>(null);
  const ytProgressIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isYtModeRef = useRef(false);

  // Stable value refs
  const skipSaveRef = useRef(true);
  const progressRef = useRef(0);
  const durationRef = useRef(0);
  const volumeRef = useRef(0.8);
  const isMutedRef = useRef(false);
  const repeatModeRef = useRef<"none" | "one" | "all">("none");
  const isShuffleRef = useRef(false);
  const currentSongRef = useRef<Song | null>(null);
  const currentPlaylistIdRef = useRef<string | null>(null);
  const playlistsRef = useRef<Playlist[]>(playlists);
  const loopABRef = useRef<[number, number] | null>(null);

  // Keep refs in sync with state
  useEffect(() => { repeatModeRef.current = repeatMode; }, [repeatMode]);
  useEffect(() => { isShuffleRef.current = isShuffle; }, [isShuffle]);
  useEffect(() => { currentSongRef.current = currentSong; }, [currentSong]);
  useEffect(() => { currentPlaylistIdRef.current = currentPlaylistId; }, [currentPlaylistId]);
  useEffect(() => { playlistsRef.current = playlists; }, [playlists]);
  useEffect(() => { loopABRef.current = loopAB; }, [loopAB]);

  // ── Restore local song blob URLs from IndexedDB on mount ─────────────────
  useEffect(() => {
    const restore = async () => {
      const stored = loadPlaylistsFromStorage();
      const hasLocal = stored.some(p => p.songs.some(s => s.isLocal && s.idbKey));
      if (!hasLocal) { skipSaveRef.current = false; return; }
      const restored = await Promise.all(
        stored.map(async p => ({
          ...p,
          songs: await Promise.all(
            p.songs.map(async s => {
              if (s.isLocal && s.idbKey) {
                try {
                  const buf = await readMediaAsArrayBuffer(s.idbKey);
                  if (buf) {
                    const blob = new Blob([buf], { type: "audio/mpeg" });
                    return { ...s, url: URL.createObjectURL(blob) };
                  }
                } catch {}
              }
              return s;
            })
          ),
        }))
      );
      setPlaylists(restored);
      skipSaveRef.current = false;
    };
    restore();
  }, []);

  // ── Persist playlists ────────────────────────────────────────────────────
  useEffect(() => {
    if (skipSaveRef.current) return;
    const toSave = playlists.map(p => ({
      ...p,
      songs: p.songs.map(s => (s.isLocal ? { ...s, url: "" } : s)),
    }));
    window.localStorage.setItem("jee_playlists", JSON.stringify(toSave));
  }, [playlists]);

  // ── Audio element setup ───────────────────────────────────────────────────
  const playRequestIdRef = useRef(0);
  const audioCtxSourceConnectedRef = useRef(false);

  useEffect(() => {
    const audio = new Audio();
    audio.volume = 0.8;
    audio.preload = "auto";
    audioRef.current = audio;

    const initAudioContext = () => {
      // Never wrap a cross-origin non-CORS audio element in MediaElementAudioSourceNode,
      // otherwise Chromium/Safari silently mute the output!
      if (audioCtxRef.current || audioCtxSourceConnectedRef.current) return;
      try {
        const src = audio.currentSrc || audio.src || "";
        const isSameOriginOrBlob =
          !src ||
          src.startsWith("blob:") ||
          src.startsWith("data:") ||
          src.startsWith(window.location.origin);
        if (!isSameOriginOrBlob && !audio.crossOrigin) return;

        const ctx = new AudioContext();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        const source = ctx.createMediaElementSource(audio);
        source.connect(analyser);
        analyser.connect(ctx.destination);
        audioCtxRef.current = ctx;
        audioCtxSourceConnectedRef.current = true;
        setAnalyserNode(analyser);
      } catch {}
    };

    const onTimeUpdate = () => {
      setProgress(audio.currentTime);
      progressRef.current = audio.currentTime;
      if (loopABRef.current) {
        if (audio.currentTime >= loopABRef.current[1] || audio.currentTime < loopABRef.current[0]) {
          audio.currentTime = loopABRef.current[0];
        }
      }
    };
    const onLoadedMetadata = () => {
      if (Number.isFinite(audio.duration)) {
        setDuration(audio.duration);
        durationRef.current = audio.duration;
      }
    };
    const onPlay = () => {
      setIsPlaying(true);
      initAudioContext();
      if (audioCtxRef.current?.state === "suspended") {
        audioCtxRef.current.resume().catch(() => {});
      }
    };
    const onPause = () => {
      if (!isYtModeRef.current) setIsPlaying(false);
    };
    const onError = () => {
      if (!isYtModeRef.current) {
        setIsPlaying(false);
      }
    };
    const onEnded = () => {
      if (repeatModeRef.current === "one") {
        audio.currentTime = 0;
        audio.play().catch(() => {});
        return;
      }
      handleSongEndRef.current();
    };

    audio.addEventListener("timeupdate", onTimeUpdate);
    audio.addEventListener("loadedmetadata", onLoadedMetadata);
    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("error", onError);
    audio.addEventListener("ended", onEnded);

    return () => {
      audio.removeEventListener("timeupdate", onTimeUpdate);
      audio.removeEventListener("loadedmetadata", onLoadedMetadata);
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("error", onError);
      audio.removeEventListener("ended", onEnded);
      audio.pause();
      audio.src = "";
      if (ytProgressIntervalRef.current) {
        clearInterval(ytProgressIntervalRef.current);
        ytProgressIntervalRef.current = null;
      }
      if (ytPlayerRef.current) {
        try { ytPlayerRef.current.destroy(); } catch {}
        ytPlayerRef.current = null;
      }
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, []);

  // ── handleSongEnd — kept as a ref so YouTube player can call the latest version ──
  const handleSongEndRef = useRef<() => void>(() => {});
  const handleSongEnd = useCallback(() => {
    const rm = repeatModeRef.current;
    if (rm === "one") return; // handled by audio element / YT onStateChange

    const cs = currentSongRef.current;
    const cpid = currentPlaylistIdRef.current;
    const pls = playlistsRef.current;

    if (!cs || !cpid) { setIsPlaying(false); return; }
    const playlist = pls.find(p => p.id === cpid);
    if (!playlist || playlist.songs.length === 0) { setIsPlaying(false); return; }

    const idx = playlist.songs.findIndex(s => s.id === cs.id);
    let nextIdx: number;
    if (isShuffleRef.current && playlist.songs.length > 1) {
      let rand = idx;
      while (rand === idx) {
        rand = Math.floor(Math.random() * playlist.songs.length);
      }
      nextIdx = rand;
    } else if (rm === "none") {
      if (idx >= playlist.songs.length - 1) { setIsPlaying(false); return; }
      nextIdx = idx + 1;
    } else {
      nextIdx = (idx + 1) % playlist.songs.length;
    }
    const next = playlist.songs[nextIdx];
    playSongRef.current(next, cpid);
  }, []);

  useEffect(() => { handleSongEndRef.current = handleSongEnd; }, [handleSongEnd]);

  // ── YouTube IFrame helpers (with multi-host + direct-stream fallback) ────
  const ytHostRef = useRef<"https://www.youtube.com" | "https://www.youtube-nocookie.com">("https://www.youtube.com");
  const ytTriedAltHostRef = useRef<Set<string>>(new Set());

  const playYouTubeDirectFallback = useCallback(async (videoId: string, reqId: number) => {
    if (!audioRef.current) return;
    toast({
      title: "Switching to direct audio stream…",
      description: "YouTube restricted embedded playback for this video.",
    });
    const resolved = await resolveYouTubeDirectStream(videoId, "audio");
    if (reqId !== playRequestIdRef.current || !audioRef.current) return;

    if (resolved?.url) {
      isYtModeRef.current = false;
      audioRef.current.src = resolved.url;
      try {
        await audioRef.current.play();
        setIsPlaying(true);
        return;
      } catch {}
    }

    // Final attempt: backend /api/stream using full backend base URL
    const ytUrl = `https://www.youtube.com/watch?v=${videoId}`;
    const backendStream = resolveUrl(`/api/stream?url=${encodeURIComponent(ytUrl)}`);
    if (!resolved || resolved.url !== backendStream) {
      isYtModeRef.current = false;
      audioRef.current.src = backendStream;
      try {
        await audioRef.current.play();
        setIsPlaying(true);
        return;
      } catch {}
    }

    setIsPlaying(false);
    toast({
      title: "Cannot play this YouTube video here",
      description: "YouTube blocks embedding & external streaming on this copyrighted upload. Try adding a lyric/audio upload of the same song.",
      variant: "destructive",
    });
  }, []);

  const playYouTubeSong = useCallback(async (videoId: string, forceHost?: "https://www.youtube.com" | "https://www.youtube-nocookie.com") => {
    const reqId = playRequestIdRef.current;
    try {
      await loadYouTubeApi();
      const YT = (window as any).YT;
      if (!YT?.Player) {
        void playYouTubeDirectFallback(videoId, reqId);
        return;
      }

      if (ytProgressIntervalRef.current) {
        clearInterval(ytProgressIntervalRef.current);
        ytProgressIntervalRef.current = null;
      }

      const startProgress = (player: any) => {
        if (ytProgressIntervalRef.current) clearInterval(ytProgressIntervalRef.current);
        ytProgressIntervalRef.current = setInterval(() => {
          try {
            const t = player.getCurrentTime?.() ?? 0;
            const d = player.getDuration?.() ?? 0;
            setProgress(t); progressRef.current = t;
            if (d > 0) { setDuration(d); durationRef.current = d; }
            if (loopABRef.current) {
              if (t >= loopABRef.current[1] || t < loopABRef.current[0]) {
                player.seekTo(loopABRef.current[0], true);
              }
            }
          } catch {}
        }, 250);
      };

      const desiredHost = forceHost || ytHostRef.current;

      // Recreate player if host changed so fallback to youtube-nocookie.com actually switches host
      if (forceHost && ytPlayerRef.current) {
        try { ytPlayerRef.current.destroy(); } catch {}
        ytPlayerRef.current = null;
      }

      if (ytPlayerRef.current && typeof ytPlayerRef.current.loadVideoById === "function") {
        ytPlayerRef.current.loadVideoById(videoId);
        ytPlayerRef.current.setVolume(Math.round(volumeRef.current * 100));
        if (isMutedRef.current) ytPlayerRef.current.mute();
        else ytPlayerRef.current.unMute();
        return;
      }

      if (!ytDivRef.current) {
        void playYouTubeDirectFallback(videoId, reqId);
        return;
      }

      ytHostRef.current = desiredHost;
      ytPlayerRef.current = new YT.Player(ytDivRef.current, {
        host: desiredHost,
        height: "200",
        width: "200",
        videoId,
        playerVars: {
          autoplay: 1,
          controls: 0,
          playsinline: 1,
          rel: 0,
          iv_load_policy: 3,
          enablejsapi: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: (e: any) => {
            try {
              const iframe = e.target.getIframe?.();
              if (iframe) iframe.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
            } catch {}
            e.target.setVolume(Math.round(volumeRef.current * 100));
            if (isMutedRef.current) e.target.mute();
            e.target.playVideo();
          },
          onStateChange: (e: any) => {
            const State = YT.PlayerState;
            if (e.data === State.PLAYING) {
              setIsPlaying(true);
              const dur = e.target.getDuration?.() ?? 0;
              if (dur > 0) { setDuration(dur); durationRef.current = dur; }
              startProgress(e.target);
            } else if (e.data === State.PAUSED) {
              setIsPlaying(false);
              if (ytProgressIntervalRef.current) {
                clearInterval(ytProgressIntervalRef.current);
                ytProgressIntervalRef.current = null;
              }
            } else if (e.data === State.ENDED) {
              setIsPlaying(false);
              if (ytProgressIntervalRef.current) {
                clearInterval(ytProgressIntervalRef.current);
                ytProgressIntervalRef.current = null;
              }
              if (repeatModeRef.current === "one") {
                e.target.seekTo(0, true);
                e.target.playVideo();
              } else {
                handleSongEndRef.current();
              }
            }
          },
          onError: (ev: any) => {
            if (ytProgressIntervalRef.current) {
              clearInterval(ytProgressIntervalRef.current);
              ytProgressIntervalRef.current = null;
            }
            const activeVid = currentSongRef.current ? getYouTubeId(currentSongRef.current) : videoId;
            const targetVid = activeVid || videoId;
            console.warn("[MusicContext] YouTube IFrame error code:", ev?.data, "for", targetVid);

            // Tier 1: retry with alternate YouTube embed host once
            const altHost: "https://www.youtube.com" | "https://www.youtube-nocookie.com" =
              ytHostRef.current === "https://www.youtube.com"
                ? "https://www.youtube-nocookie.com"
                : "https://www.youtube.com";
            if (!ytTriedAltHostRef.current.has(targetVid)) {
              ytTriedAltHostRef.current.add(targetVid);
              void playYouTubeSong(targetVid, altHost);
              return;
            }

            // Tier 2: fall back to direct audio stream (Piped / Invidious / full backend URL)
            void playYouTubeDirectFallback(targetVid, playRequestIdRef.current);
          },
        },
      });
    } catch (err) {
      console.error("YouTube IFrame error:", err);
      void playYouTubeDirectFallback(videoId, reqId);
    }
  }, [playYouTubeDirectFallback]);

  // Keep a ref to playSong so handleSongEnd can call the latest version
  const playSongRef = useRef<(song: Song, playlistId?: string) => void>(() => {});

  const playSong = useCallback(async (song: Song, playlistId?: string) => {
    const reqId = ++playRequestIdRef.current;
    setCurrentSong(song);
    if (playlistId) setCurrentPlaylistId(playlistId);
    setProgress(0);
    setDuration(0);
    progressRef.current = 0;
    durationRef.current = 0;
    setLoopAB(null);
    loopABRef.current = null;

    // Stop YT polling
    if (ytProgressIntervalRef.current) {
      clearInterval(ytProgressIntervalRef.current);
      ytProgressIntervalRef.current = null;
    }

    let ytId = getYouTubeId(song);

    // Just-In-Time resolution for Spotify tracks mapped via "ytsearch:"
    if (!ytId && song.url && song.url.startsWith("ytsearch:")) {
      const query = song.url.slice(9);
      console.log(`[Spotify→Audio] Resolving: "${query}"`);

      // Add "audio" to query for better search results
      const searchQuery = `${query} audio official`;

      // Strategy 1: Try Invidious API via CORS proxy with timeout
      if (!ytId) {
        const invidious_instances = await getInvidiousInstances();
        const piped_instances = getPipedInstances();

        const allSearchTasks = [
          ...invidious_instances.map(async (instance) => {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 4000);
            try {
              const res = await fetch(`${instance}/api/v1/search?q=${encodeURIComponent(searchQuery)}&type=video`, { signal: controller.signal });
              if (!res.ok) throw new Error("error");
              const data = await res.json();
              if (Array.isArray(data) && data[0]?.videoId) {
                return { ytId: data[0].videoId, duration: data[0].lengthSeconds || 0, title: data[0].title };
              }
              throw new Error("No data");
            } finally {
              clearTimeout(timeout);
            }
          }),
          ...piped_instances.map(async (instance) => {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 4000);
            try {
              const res = await fetch(`${instance}/search?q=${encodeURIComponent(searchQuery)}&filter=videos`, { signal: controller.signal });
              if (!res.ok) throw new Error("error");
              const data = await res.json();
              const videos = data?.items?.filter((item: any) => item.type === "stream");
              if (videos && videos[0]) {
                 const vId = videos[0].url.includes("?v=") ? videos[0].url.split("?v=")[1].split("&")[0] : videos[0].url.split("/").pop();
                 return { ytId: vId, duration: videos[0].duration || 0, title: videos[0].title };
              }
              throw new Error("No data");
            } finally {
              clearTimeout(timeout);
            }
          })
        ];

        try {
          const result = await Promise.any(allSearchTasks);
          ytId = result.ytId;
          console.log(`[Search→Audio SUCCESS] Found: ${result.title} (${ytId})`);
          if (playlistId) {
            setPlaylists(prev => prev.map(p => 
              p.id === playlistId ? { 
                ...p, 
                songs: p.songs.map(s => 
                  s.id === song.id ? { 
                    ...s, 
                    youtubeId: ytId ?? undefined, 
                    url: `https://www.youtube.com/watch?v=${ytId}`,
                    duration: result.duration || 0
                  } : s
                ) 
              } : p
            ));
          }
        } catch(e) {
          console.warn(`[Search→Audio] API searches failed`);
        }
      }

      // Strategy 2: Try YouTube HTML scraping as fallback (with timeout)
      if (!ytId) {
        try {
          const fetchHtml = async (targetUrl: string) => {
            try {
              const controller = new AbortController();
              const timeout = setTimeout(() => controller.abort(), 4000);

              const res = await fetch(
                `https://api.allorigins.win/get?url=${encodeURIComponent(targetUrl)}`,
                { signal: controller.signal }
              );
              clearTimeout(timeout);

              if (res.ok) {
                const data = await res.json();
                if (data.contents) return data.contents;
              }
            } catch (e) {}

            try {
              const controller = new AbortController();
              const timeout = setTimeout(() => controller.abort(), 4000);
              const res = await fetch(
                `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(targetUrl)}`,
                { signal: controller.signal }
              );
              clearTimeout(timeout);
              if (res.ok) return await res.text();
            } catch (e) {}

            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 4000);

            const res2 = await fetch(
              `https://corsproxy.io/?${encodeURIComponent(targetUrl)}`,
              { signal: controller.signal }
            );
            clearTimeout(timeout);

            if (!res2.ok) throw new Error("Failed to fetch proxy");
            return await res2.text();
          };

          const html = await fetchHtml(
              `https://www.youtube.com/results?search_query=${encodeURIComponent(searchQuery)}&gl=US&hl=en`
          );

          const ytData =
            extractJsonObjectAfterMarker(html, "var ytInitialData =") ||
            extractJsonObjectAfterMarker(html, "ytInitialData =") ||
            extractJsonObjectAfterMarker(html, 'window["ytInitialData"] =');

          if (ytData) {
            try {
              let firstVideoId: string | null = null;
              const findVideo = (obj: any) => {
                if (firstVideoId) return;
                if (Array.isArray(obj)) {
                  for (const item of obj) findVideo(item);
                } else if (obj !== null && typeof obj === 'object') {
                  if (obj.videoRenderer && obj.videoRenderer.videoId) {
                    firstVideoId = obj.videoRenderer.videoId;
                  } else {
                    for (const key of Object.keys(obj)) findVideo(obj[key]);
                  }
                }
              };
              findVideo(ytData);

              if (firstVideoId) {
                ytId = firstVideoId;
                console.log(`[Search→Audio SUCCESS] Found via YouTube: ${firstVideoId}`);
                if (playlistId) {
                  setPlaylists(prev => prev.map(p => 
                    p.id === playlistId ? { 
                      ...p, 
                      songs: p.songs.map(s => 
                        s.id === song.id ? { 
                          ...s, 
                          youtubeId: firstVideoId ?? undefined, 
                          url: `https://www.youtube.com/watch?v=${firstVideoId}` 
                        } : s
                      ) 
                    } : p
                  ));
                }
              } else {
                console.warn(`[Search→Audio] No results for: "${query}"`);
              }
            } catch (parseErr) {
              console.warn(`[Search→Audio] Parse error: ${parseErr instanceof Error ? parseErr.message : String(parseErr)}`);
            }
          }
        } catch (err) {
          console.warn(`[Search→Audio] Scrape failed: ${err instanceof Error ? err.message : String(err)}`);
        }
      }

      if (!ytId) {
        console.error(`[Search→Audio FAILED] Could not find audio for: "${query}"`);
      }
    }

    // Cancel if the user already selected another song while resolving asynchronously
    if (reqId !== playRequestIdRef.current) return;

    if (ytId) {
      // YouTube IFrame mode
      isYtModeRef.current = true;
      if (audioRef.current) { audioRef.current.pause(); audioRef.current.src = ""; }
      setIsPlaying(false);
      playYouTubeSong(ytId);
    } else {
      // HTML5 Audio mode
      isYtModeRef.current = false;
      if (ytPlayerRef.current) {
        try { ytPlayerRef.current.pauseVideo(); } catch {}
      }
      // Only attempt to play if URL is not a ytsearch: placeholder (unresolved search track)
      if (song.url && audioRef.current && !song.url.startsWith("ytsearch:")) {
        audioRef.current.src = resolveUrl(song.url);
        audioRef.current.play().then(() => setIsPlaying(true)).catch(err => {
          console.error(`[Playback Error] Failed to play audio for: ${song.title}`, err);
          setIsPlaying(false);
        });
      } else if (song.url?.startsWith("ytsearch:")) {
        // Unresolved search track - show warning
        console.error(`[Search Playback Failed] Could not resolve to YouTube: "${song.title}" by ${song.artist}. Try adding again or use a different track.`);
        setIsPlaying(false);
      }
    }
  }, [playYouTubeSong]);

  useEffect(() => { playSongRef.current = playSong; }, [playSong]);

  const togglePlay = useCallback(() => {
    if (!currentSongRef.current) return;
    if (isYtModeRef.current && ytPlayerRef.current) {
      if (isPlaying) {
        ytPlayerRef.current.pauseVideo();
      } else {
        ytPlayerRef.current.playVideo();
      }
      return;
    }
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    } else {
      audioRef.current.play().then(() => setIsPlaying(true)).catch(console.error);
    }
  }, [isPlaying]);

  const stopMusic = useCallback(() => {
    if (ytProgressIntervalRef.current) {
      clearInterval(ytProgressIntervalRef.current);
      ytProgressIntervalRef.current = null;
    }
    if (isYtModeRef.current && ytPlayerRef.current) {
      try { ytPlayerRef.current.pauseVideo(); } catch {}
      isYtModeRef.current = false;
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setIsPlaying(false);
    setCurrentSong(null);
    setCurrentPlaylistId(null);
    setProgress(0);
    setDuration(0);
  }, []);

  const setVolume = useCallback((v: number) => {
    const clamped = Math.max(0, Math.min(1, v));
    setVolumeState(clamped);
    volumeRef.current = clamped;
    if (isMutedRef.current && clamped > 0) {
      setIsMuted(false);
      isMutedRef.current = false;
    }
    if (audioRef.current) {
      audioRef.current.volume = clamped;
      audioRef.current.muted = false;
    }
    if (ytPlayerRef.current) {
      try {
        ytPlayerRef.current.setVolume(Math.round(clamped * 100));
        if (clamped > 0) ytPlayerRef.current.unMute();
      } catch {}
    }
  }, []);

  const toggleMute = useCallback(() => {
    const nowMuted = !isMutedRef.current;
    isMutedRef.current = nowMuted;
    setIsMuted(nowMuted);
    if (audioRef.current) audioRef.current.muted = nowMuted;
    if (ytPlayerRef.current) {
      try { if (nowMuted) ytPlayerRef.current.mute(); else ytPlayerRef.current.unMute(); } catch {}
    }
  }, []);

  const seek = useCallback((time: number) => {
    if (!Number.isFinite(time) || time < 0) return;
    const clamped = durationRef.current > 0 ? Math.min(time, durationRef.current) : time;
    setProgress(clamped);
    progressRef.current = clamped;
    if (isYtModeRef.current && ytPlayerRef.current) {
      try { ytPlayerRef.current.seekTo(clamped, true); } catch {}
      return;
    }
    if (audioRef.current) {
      try { audioRef.current.currentTime = clamped; } catch {}
    }
  }, []);

  // ── Keyboard shortcuts ────────────────────────────────────────────────────
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      const editable = (e.target as HTMLElement)?.isContentEditable;
      if (tag === "input" || tag === "textarea" || tag === "select" || editable) return;

      switch (e.key) {
        case "ArrowRight": {
          e.preventDefault();
          const next = progressRef.current + 5;
          const dur = durationRef.current;
          const clamped = dur > 0 && Number.isFinite(dur) ? Math.min(next, dur) : next;
          if (Number.isFinite(clamped)) {
            if (isYtModeRef.current && ytPlayerRef.current) {
              try { ytPlayerRef.current.seekTo(clamped, true); } catch {}
            } else if (audioRef.current) {
              try { audioRef.current.currentTime = clamped; } catch {}
            }
            setProgress(clamped);
            progressRef.current = clamped;
          }
          break;
        }
        case "ArrowLeft": {
          e.preventDefault();
          const prev = Math.max(0, progressRef.current - 5);
          if (isYtModeRef.current && ytPlayerRef.current) {
            try { ytPlayerRef.current.seekTo(prev, true); } catch {}
          } else if (audioRef.current) {
            try { audioRef.current.currentTime = prev; } catch {}
          }
          setProgress(prev);
          progressRef.current = prev;
          break;
        }
        case "ArrowUp": {
          e.preventDefault();
          const newVol = Math.min(1, volumeRef.current + 0.1);
          const rounded = Math.round(newVol * 10) / 10;
          setVolumeState(rounded);
          volumeRef.current = rounded;
          if (isMutedRef.current) { isMutedRef.current = false; setIsMuted(false); }
          if (audioRef.current) { audioRef.current.volume = rounded; audioRef.current.muted = false; }
          if (ytPlayerRef.current) {
            try { ytPlayerRef.current.setVolume(Math.round(rounded * 100)); ytPlayerRef.current.unMute(); } catch {}
          }
          break;
        }
        case "ArrowDown": {
          e.preventDefault();
          const newVol = Math.max(0, volumeRef.current - 0.1);
          const rounded = Math.round(newVol * 10) / 10;
          setVolumeState(rounded);
          volumeRef.current = rounded;
          if (audioRef.current) audioRef.current.volume = rounded;
          if (ytPlayerRef.current) {
            try { ytPlayerRef.current.setVolume(Math.round(rounded * 100)); } catch {}
          }
          break;
        }
        case "m":
        case "M": {
          e.preventDefault();
          const nowMuted = !isMutedRef.current;
          isMutedRef.current = nowMuted;
          setIsMuted(nowMuted);
          if (audioRef.current) audioRef.current.muted = nowMuted;
          if (ytPlayerRef.current) {
            try { if (nowMuted) ytPlayerRef.current.mute(); else ytPlayerRef.current.unMute(); } catch {}
          }
          break;
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const nextSong = useCallback(() => {
    const cs = currentSongRef.current;
    const cpid = currentPlaylistIdRef.current;
    const pls = playlistsRef.current;
    if (!cs || !cpid) return;
    const playlist = pls.find(p => p.id === cpid);
    if (!playlist || playlist.songs.length === 0) return;
    const idx = playlist.songs.findIndex(s => s.id === cs.id);
    const nextIdx = isShuffle
      ? Math.floor(Math.random() * playlist.songs.length)
      : (idx + 1) % playlist.songs.length;
    playSong(playlist.songs[nextIdx], cpid);
  }, [isShuffle, playSong]);

  const prevSong = useCallback(() => {
    const cs = currentSongRef.current;
    const cpid = currentPlaylistIdRef.current;
    const pls = playlistsRef.current;
    if (!cs || !cpid) return;
    if (!isYtModeRef.current && audioRef.current && audioRef.current.currentTime > 3) {
      try { audioRef.current.currentTime = 0; } catch {}
      return;
    }
    if (isYtModeRef.current && ytPlayerRef.current) {
      try {
        if ((ytPlayerRef.current.getCurrentTime?.() ?? 0) > 3) {
          ytPlayerRef.current.seekTo(0, true);
          return;
        }
      } catch {}
    }
    const playlist = pls.find(p => p.id === cpid);
    if (!playlist || playlist.songs.length === 0) return;
    const idx = playlist.songs.findIndex(s => s.id === cs.id);
    const prevIdx = (idx - 1 + playlist.songs.length) % playlist.songs.length;
    playSong(playlist.songs[prevIdx], cpid);
  }, [playSong]);

  const addPlaylist = (name: string) =>
    setPlaylists(prev => [...prev, { id: Date.now().toString(), name, songs: [] }]);

  const addPlaylistWithSongs = (name: string, songs: Song[]): string => {
    const newId = Date.now().toString();
    setPlaylists(prev => [...prev, { id: newId, name, songs }]);
    return newId;
  };

  const deletePlaylist = (id: string) =>
    setPlaylists(prev => prev.filter(p => p.id !== id));

  const renamePlaylist = (id: string, name: string) =>
    setPlaylists(prev => prev.map(p => (p.id === id ? { ...p, name } : p)));

  const addSongToPlaylist = (playlistId: string, song: Song) =>
    setPlaylists(prev =>
      prev.map(p => (p.id === playlistId ? { ...p, songs: [...p.songs, song] } : p))
    );

  const addLocalSongToPlaylist = async (
    playlistId: string, song: Song, fileData: ArrayBuffer
  ): Promise<void> => {
    if (song.idbKey) await writeMedia(song.idbKey, fileData);
    addSongToPlaylist(playlistId, song);
  };

  const removeSongFromPlaylist = (playlistId: string, songId: string) =>
    setPlaylists(prev =>
      prev.map(p =>
        p.id === playlistId ? { ...p, songs: p.songs.filter(s => s.id !== songId) } : p
      )
    );

  const updateSong = (playlistId: string, songId: string, updates: Partial<Song>) => {
    setPlaylists(prev =>
      prev.map(p =>
        p.id === playlistId
          ? { ...p, songs: p.songs.map(s => s.id === songId ? { ...s, ...updates } : s) }
          : p
      )
    );
    setCurrentSong(prev => (prev && prev.id === songId ? { ...prev, ...updates } : prev));
  };

  const reorderPlaylists = useCallback((newPlaylists: Playlist[]) => {
    setPlaylists(newPlaylists);
  }, []);

  const reorderSongs = useCallback((playlistId: string, newSongs: Song[]) => {
    setPlaylists(prev => prev.map(p => p.id === playlistId ? { ...p, songs: newSongs } : p));
  }, []);

  const toggleShuffle = () => setIsShuffle(prev => !prev);
  const toggleRepeat = () =>
    setRepeatMode(prev => (prev === "none" ? "all" : prev === "all" ? "one" : "none"));

  const getAudioElement = () => audioRef.current;

  return (
    <MusicContext.Provider
      value={{
        playlists, currentSong, currentPlaylistId, isPlaying, volume, isMuted,
        progress, duration, isShuffle, repeatMode, analyserNode,
        loopAB, setLoopAB,
        addPlaylist, addPlaylistWithSongs, deletePlaylist, renamePlaylist,
        reorderPlaylists, reorderSongs,
        addSongToPlaylist, addLocalSongToPlaylist, removeSongFromPlaylist,
        updateSong,
        playSong, togglePlay, stopMusic, setVolume, toggleMute, seek,
        nextSong, prevSong, toggleShuffle, toggleRepeat, getAudioElement,
      }}
    >
      {children}
      {/* Hidden container for YouTube IFrame music player (200x200 keeps YouTube active in Chromium) */}
      <div
        style={{
          position: "fixed",
          width: "200px",
          height: "200px",
          bottom: "0px",
          right: "0px",
          opacity: 0.01,
          pointerEvents: "none",
          zIndex: -1,
          overflow: "hidden",
        }}
      >
        <div ref={ytDivRef} id="jee-yt-music-player" />
      </div>
    </MusicContext.Provider>
  );
}

export function useMusicContext() {
  const context = useContext(MusicContext);
  if (!context) throw new Error("useMusicContext must be used within a MusicProvider");
  return context;
}
