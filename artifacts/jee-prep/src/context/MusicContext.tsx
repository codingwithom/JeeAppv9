import { createContext, useContext, ReactNode, useState, useEffect, useRef, useCallback } from "react";
import { loadYouTubeApi } from "@/lib/youtube-api";
import { useWorkspaceContext } from "./WorkspaceContext";
import { getInvidiousInstances, getPipedInstances } from "@/utils/youtube";
import { generateRandomLightVibgyorBg } from "@/components/shared/RgbColorWheelPicker";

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
  coverUrl?: string;
  colorIndex?: number;
  customBgHex?: string;
  customBgCss?: string;
  description?: string;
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
  updatePlaylistCover: (id: string, coverUrl: string | undefined) => void;
  updatePlaylistColor: (id: string, colorIndex: number | undefined) => void;
  updatePlaylistBg: (id: string, hex: string, css: string) => void;
  updatePlaylistDescription: (id: string, description: string | undefined) => void;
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
  hasLiveAnalyser: boolean;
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
  if (url.startsWith("yt:")) {
    const videoId = url.slice(3);
    const ytUrl = `https://www.youtube.com/watch?v=${videoId}`;
    return `/api/stream?url=${encodeURIComponent(ytUrl)}`;
  }
  return url;
}

function getYouTubeId(song: Song): string | null {
  if (song.youtubeId) return song.youtubeId;
  if (song.url?.startsWith("yt:")) return song.url.slice(3);
  if (song.url) {
    const patterns = [
      /[?&]v=([^&#]+)/,
      /youtu\.be\/([^?#]+)/,
      /youtube\.com\/embed\/([^?#]+)/,
      /youtube\.com\/shorts\/([^?#]+)/,
      /youtube\.com\/live\/([^?#]+)/,
    ];
    for (const pattern of patterns) {
      const m = song.url.match(pattern);
      if (m) return m[1];
    }
  }
  // Backward compat: songs added before the static-hosting migration have
  // url="/api/stream?url=https://youtube.com/watch?v=XXX" — extract the ID.
  if (song.url?.includes("/api/stream?url=")) {
    try {
      const inner = decodeURIComponent(song.url.split("url=")[1] ?? "");
      const m =
        inner.match(/[?&]v=([^&#]+)/) ??
        inner.match(/youtu\.be\/([^?#]+)/) ??
        inner.match(/youtube\.com\/(?:embed|shorts|live)\/([^?#]+)/);
      if (m) return m[1];
    } catch {}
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
  const [hasLiveAnalyser, setHasLiveAnalyser] = useState(false);

  // HTML5 Audio refs
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  // YouTube IFrame refs
  const ytPlayerRef = useRef<any>(null);
  const ytDivRef = useRef<HTMLDivElement | null>(null);
  const ytProgressIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isYtModeRef = useRef(false);
  const ytReadyRef = useRef(false);
  const pendingYtVideoIdRef = useRef<string | null>(null);
  const activeYtVideoIdRef = useRef<string | null>(null);
  const ytTriedNocookieRef = useRef<Set<string>>(new Set());

  // Stable value refs
  const skipSaveRef = useRef(true);
  const progressRef = useRef(0);
  const durationRef = useRef(0);
  const volumeRef = useRef(0.8);
  const isMutedRef = useRef(false);
  const repeatModeRef = useRef<"none" | "one" | "all">("none");
  const currentSongRef = useRef<Song | null>(null);
  const currentPlaylistIdRef = useRef<string | null>(null);
  const playlistsRef = useRef<Playlist[]>(playlists);
  const loopABRef = useRef<[number, number] | null>(null);

  // Keep refs in sync with state
  useEffect(() => { repeatModeRef.current = repeatMode; }, [repeatMode]);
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

  // ── Live sync when external tools (e.g. AI agent) update jee_playlists ──
  useEffect(() => {
    const onExternalPlaylistsChange = (e: Event) => {
      const detail = (e as CustomEvent<{ key?: string }>).detail;
      if (detail?.key && detail.key !== "jee_playlists") return;
      const latest = loadPlaylistsFromStorage();
      setPlaylists(prev => (JSON.stringify(prev) === JSON.stringify(latest) ? prev : latest));
    };
    window.addEventListener("jee-app-data-changed", onExternalPlaylistsChange);
    return () => window.removeEventListener("jee-app-data-changed", onExternalPlaylistsChange);
  }, []);

  // ── Audio element setup ───────────────────────────────────────────────────
  useEffect(() => {
    const audio = new Audio();
    audio.volume = 0.8;
    audioRef.current = audio;

    const isSameOriginSrc = (src: string) =>
      src.startsWith("blob:") ||
      src.startsWith("data:") ||
      (typeof window !== "undefined" && src.startsWith(window.location.origin));

    const initAudioContext = () => {
      const src = audio.currentSrc || audio.src || "";
      if (!isSameOriginSrc(src)) {
        setHasLiveAnalyser(false);
        return;
      }
      if (audioCtxRef.current) {
        setHasLiveAnalyser(true);
        return;
      }
      // Avoid silencing cross-origin audio streams via Web Audio CORS restriction
      try {
        const ctx = new AudioContext();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 2048;
        analyser.smoothingTimeConstant = 0.52;
        analyser.minDecibels = -88;
        analyser.maxDecibels = -10;
        const source = ctx.createMediaElementSource(audio);
        source.connect(analyser);
        analyser.connect(ctx.destination);
        audioCtxRef.current = ctx;
        setAnalyserNode(analyser);
        setHasLiveAnalyser(true);
      } catch {
        setHasLiveAnalyser(false);
      }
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
      setDuration(audio.duration);
      durationRef.current = audio.duration;
    };
    const onPlay = () => {
      initAudioContext();
      if (audioCtxRef.current?.state === "suspended") {
        audioCtxRef.current.resume().catch(() => {});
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
    audio.addEventListener("ended", onEnded);

    return () => {
      audio.removeEventListener("timeupdate", onTimeUpdate);
      audio.removeEventListener("loadedmetadata", onLoadedMetadata);
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("ended", onEnded);
      audio.pause();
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
    if (rm === "none") {
      if (idx >= playlist.songs.length - 1) { setIsPlaying(false); return; }
      nextIdx = idx + 1;
    } else {
      nextIdx = (idx + 1) % playlist.songs.length;
    }
    const next = playlist.songs[nextIdx];
    playSongRef.current(next, cpid);
  }, []);

  useEffect(() => { handleSongEndRef.current = handleSongEnd; }, [handleSongEnd]);

  // ── YouTube IFrame helpers (v4 method with safe child mount & fallback) ───
  const playYouTubeSong = useCallback(async (videoId: string, useNocookie = false) => {
    activeYtVideoIdRef.current = videoId;
    try {
      await loadYouTubeApi();
      const YT = (window as any).YT;
      if (!YT?.Player) return;
      if (activeYtVideoIdRef.current !== videoId) return;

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
        }, 200);
      };

      // Reuse existing ready player for fast switching (v4 method)
      if (
        !useNocookie &&
        ytPlayerRef.current &&
        ytReadyRef.current &&
        typeof ytPlayerRef.current.loadVideoById === "function"
      ) {
        pendingYtVideoIdRef.current = null;
        ytPlayerRef.current.loadVideoById(videoId);
        ytPlayerRef.current.setVolume(Math.round(volumeRef.current * 100));
        if (isMutedRef.current) ytPlayerRef.current.mute();
        else ytPlayerRef.current.unMute();
        return;
      }

      // If player is still initializing, queue the latest video instead of replacing its DOM node
      if (!useNocookie && ytPlayerRef.current && !ytReadyRef.current) {
        pendingYtVideoIdRef.current = videoId;
        return;
      }

      if (!ytDivRef.current) return;

      // Destroy previous player cleanly and mount into a fresh child div so React's ref stays intact
      if (ytPlayerRef.current) {
        try { ytPlayerRef.current.destroy(); } catch {}
        ytPlayerRef.current = null;
      }
      ytReadyRef.current = false;
      ytDivRef.current.innerHTML = "";
      const mountNode = document.createElement("div");
      mountNode.style.width = "100%";
      mountNode.style.height = "100%";
      ytDivRef.current.appendChild(mountNode);

      const fallbackToStream = (failedVideoId: string) => {
        if (activeYtVideoIdRef.current !== failedVideoId) return;
        const audio = audioRef.current;
        if (!audio) {
          setIsPlaying(false);
          return;
        }
        isYtModeRef.current = false;
        audio.src = resolveUrl(`yt:${failedVideoId}`);
        audio.volume = volumeRef.current;
        audio.muted = isMutedRef.current;
        audio.play().then(() => setIsPlaying(true)).catch((err) => {
          console.error(`[Music Fallback Error] Stream unavailable for ${failedVideoId}:`, err);
          setIsPlaying(false);
        });
      };

      const playerConfig: Record<string, any> = {
        height: "200",
        width: "200",
        videoId,
        playerVars: {
          autoplay: 1,
          controls: 0,
          playsinline: 1,
          rel: 0,
          iv_load_policy: 3,
          ...(typeof window !== "undefined" &&
          window.location.origin &&
          window.location.origin !== "null" &&
          (window.location.protocol === "https:" || window.location.protocol === "http:")
            ? { origin: window.location.origin }
            : {}),
        },
        events: {
          onReady: (e: any) => {
            ytReadyRef.current = true;
            e.target.setVolume(Math.round(volumeRef.current * 100));
            if (isMutedRef.current) e.target.mute();
            else e.target.unMute();
            const queued = pendingYtVideoIdRef.current;
            if (queued && queued !== videoId) {
              pendingYtVideoIdRef.current = null;
              e.target.loadVideoById(queued);
              return;
            }
            if (isYtModeRef.current) {
              e.target.playVideo();
            }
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
          onError: (e: any) => {
            const failedId = activeYtVideoIdRef.current || videoId;
            console.warn(`[Music YT Error] Code ${e?.data} for ${failedId} (nocookie=${useNocookie})`);
            if (!useNocookie && !ytTriedNocookieRef.current.has(failedId)) {
              ytTriedNocookieRef.current.add(failedId);
              playYouTubeSong(failedId, true);
              return;
            }
            fallbackToStream(failedId);
          },
        },
      };

      if (useNocookie) {
        playerConfig.host = "https://www.youtube-nocookie.com";
      }

      ytPlayerRef.current = new YT.Player(mountNode, playerConfig);
    } catch (err) {
      console.error("YouTube IFrame error:", err);
      setIsPlaying(false);
    }
  }, []);

  // Keep a ref to playSong so handleSongEnd can call the latest version
  const playSongRef = useRef<(song: Song, playlistId?: string) => void>(() => {});

  const playSong = useCallback(async (song: Song, playlistId?: string) => {
    setCurrentSong(song);
    if (playlistId) setCurrentPlaylistId(playlistId);
    setProgress(0);
    setDuration(0);
    progressRef.current = 0;
    durationRef.current = 0;
    setLoopAB(null);
    loopABRef.current = null;

    if (ytProgressIntervalRef.current) {
      clearInterval(ytProgressIntervalRef.current);
      ytProgressIntervalRef.current = null;
    }

    let ytId = getYouTubeId(song);

    // Just-In-Time resolution for Spotify tracks mapped via "ytsearch:"
    if (!ytId && song.url && song.url.startsWith("ytsearch:")) {
      const query = song.url.slice(9);
      console.log(`[Spotify→Audio] Resolving: "${query}"`);

      const searchQuery = `${query} audio official`;

      // Strategy 1: Try Invidious / Piped APIs
      if (!ytId) {
        const invidious_instances = await getInvidiousInstances();
        const piped_instances = getPipedInstances();

        const allSearchTasks = [
          ...invidious_instances.map(async (instance) => {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 4000);
            const res = await fetch(`${instance}/api/v1/search?q=${encodeURIComponent(searchQuery)}&type=video`, { signal: controller.signal });
            clearTimeout(timeout);
            if (!res.ok) throw new Error("error");
            const data = await res.json();
            if (Array.isArray(data) && data[0]?.videoId) {
              return { ytId: data[0].videoId, duration: data[0].lengthSeconds || 0, title: data[0].title };
            }
            throw new Error("No data");
          }),
          ...piped_instances.map(async (instance) => {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 4000);
            const res = await fetch(`${instance}/search?q=${encodeURIComponent(searchQuery)}&filter=videos`, { signal: controller.signal });
            clearTimeout(timeout);
            if (!res.ok) throw new Error("error");
            const data = await res.json();
            const videos = data?.items?.filter((item: any) => item.type === "stream");
            if (videos && videos[0]) {
              const vId = videos[0].url.includes("?v=") ? videos[0].url.split("?v=")[1].split("&")[0] : videos[0].url.split("/").pop();
              return { ytId: vId, duration: videos[0].duration || 0, title: videos[0].title };
            }
            throw new Error("No data");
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
        } catch {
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
            } catch {}

            try {
              const controller = new AbortController();
              const timeout = setTimeout(() => controller.abort(), 4000);
              const res = await fetch(
                `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(targetUrl)}`,
                { signal: controller.signal }
              );
              clearTimeout(timeout);
              if (res.ok) return await res.text();
            } catch {}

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

          const match = html.match(/ytInitialData\s*=\s*(\{[\s\S]+?\});/s)
            || html.match(/var\s+ytInitialData\s*=\s*(\{[\s\S]+?\});/s)
            || html.match(/window\["ytInitialData"\]\s*=\s*(\{[\s\S]+?\});/s);

          if (match) {
            try {
              const ytData = JSON.parse(match[1]);
              let firstVideoId: string | null = null;
              const findVideo = (obj: any) => {
                if (firstVideoId) return;
                if (Array.isArray(obj)) {
                  for (const item of obj) findVideo(item);
                } else if (obj !== null && typeof obj === "object") {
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

    if (ytId) {
      // YouTube IFrame mode
      isYtModeRef.current = true;
      setHasLiveAnalyser(false);
      if (audioRef.current) { audioRef.current.pause(); audioRef.current.src = ""; }
      setIsPlaying(false);
      playYouTubeSong(ytId);
    } else {
      // HTML5 Audio mode
      isYtModeRef.current = false;
      activeYtVideoIdRef.current = null;
      pendingYtVideoIdRef.current = null;
      if (ytPlayerRef.current) {
        try { ytPlayerRef.current.pauseVideo(); } catch {}
      }
      if (song.url && audioRef.current && !song.url.startsWith("ytsearch:")) {
        const resolved = resolveUrl(song.url);
        const canAnalyze =
          resolved.startsWith("blob:") ||
          resolved.startsWith("data:") ||
          resolved.startsWith("/") ||
          (typeof window !== "undefined" && resolved.startsWith(window.location.origin));
        setHasLiveAnalyser(canAnalyze);
        audioRef.current.src = resolved;
        if (audioCtxRef.current?.state === "suspended") {
          audioCtxRef.current.resume().catch(() => {});
        }
        audioRef.current.play().then(() => setIsPlaying(true)).catch(err => {
          console.error(`[Playback Error] Failed to play audio for: ${song.title}`, err);
          setIsPlaying(false);
        });
      } else if (song.url?.startsWith("ytsearch:")) {
        setHasLiveAnalyser(false);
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
    activeYtVideoIdRef.current = null;
    pendingYtVideoIdRef.current = null;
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
    setHasLiveAnalyser(false);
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

  const addPlaylist = (name: string) => {
    const bg = generateRandomLightVibgyorBg();
    setPlaylists(prev => [
      ...prev,
      { id: Date.now().toString(), name, songs: [], customBgHex: bg.hex, customBgCss: bg.css },
    ]);
  };

  const addPlaylistWithSongs = (name: string, songs: Song[]): string => {
    const newId = Date.now().toString();
    const bg = generateRandomLightVibgyorBg();
    setPlaylists(prev => [
      ...prev,
      { id: newId, name, songs, customBgHex: bg.hex, customBgCss: bg.css },
    ]);
    return newId;
  };

  const deletePlaylist = (id: string) =>
    setPlaylists(prev => prev.filter(p => p.id !== id));

  const renamePlaylist = (id: string, name: string) =>
    setPlaylists(prev => prev.map(p => (p.id === id ? { ...p, name } : p)));

  const updatePlaylistCover = (id: string, coverUrl: string | undefined) =>
    setPlaylists(prev => prev.map(p => (p.id === id ? { ...p, coverUrl } : p)));

  const updatePlaylistColor = (id: string, colorIndex: number | undefined) =>
    setPlaylists(prev => prev.map(p => (p.id === id ? { ...p, colorIndex } : p)));

  const updatePlaylistBg = (id: string, hex: string, css: string) =>
    setPlaylists(prev => prev.map(p => (p.id === id ? { ...p, customBgHex: hex, customBgCss: css } : p)));

  const updatePlaylistDescription = (id: string, description: string | undefined) =>
    setPlaylists(prev => prev.map(p => (p.id === id ? { ...p, description } : p)));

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

  useEffect(() => {
    const onMusicControl = (e: Event) => {
      const detail = (
        e as CustomEvent<{
          command?: string;
          song?: Song;
          playlistId?: string;
          volume?: number;
          delta?: number;
          positionSec?: number;
          loopAB?: [number, number] | null;
          repeatMode?: "none" | "one" | "all";
          shuffle?: boolean;
        }>
      ).detail;
      if (!detail?.command) return;
      switch (detail.command) {
        case "play":
          if (detail.song) playSong(detail.song, detail.playlistId);
          else if (!isPlaying) togglePlay();
          break;
        case "toggle":
        case "pause":
          if (detail.command === "pause" && !isPlaying) break;
          togglePlay();
          break;
        case "stop":
          stopMusic();
          break;
        case "next":
          nextSong();
          break;
        case "prev":
          prevSong();
          break;
        case "set_volume":
          if (typeof detail.volume === "number") {
            setVolume(Math.max(0, Math.min(1, detail.volume)));
          }
          break;
        case "volume_delta":
          if (typeof detail.delta === "number") {
            setVolume(Math.max(0, Math.min(1, volume + detail.delta)));
          }
          break;
        case "mute":
          toggleMute();
          break;
        case "shuffle":
          if (typeof detail.shuffle === "boolean") {
            if (detail.shuffle !== isShuffle) toggleShuffle();
          } else {
            toggleShuffle();
          }
          break;
        case "repeat":
          if (detail.repeatMode) {
            setRepeatMode(detail.repeatMode);
          } else {
            toggleRepeat();
          }
          break;
        case "loop_ab":
          setLoopAB(detail.loopAB ?? null);
          break;
        case "seek_delta":
          if (typeof detail.delta === "number") {
            const target = Math.max(0, Math.min(duration || 99999, progress + detail.delta));
            seek(target);
          }
          break;
        case "seek_to":
          if (typeof detail.positionSec === "number") {
            seek(Math.max(0, detail.positionSec));
          }
          break;
      }
    };
    window.addEventListener("jee-music-control", onMusicControl);
    return () => window.removeEventListener("jee-music-control", onMusicControl);
  }, [playSong, togglePlay, stopMusic, nextSong, prevSong, setVolume, volume, toggleMute, isShuffle, toggleShuffle, toggleRepeat, setLoopAB, seek, progress, duration, isPlaying]);

  return (
    <MusicContext.Provider
      value={{
        playlists, currentSong, currentPlaylistId, isPlaying, volume, isMuted,
        progress, duration, isShuffle, repeatMode, analyserNode, hasLiveAnalyser,
        loopAB, setLoopAB,
        addPlaylist, addPlaylistWithSongs, deletePlaylist, renamePlaylist, updatePlaylistCover,
        updatePlaylistColor, updatePlaylistBg, updatePlaylistDescription,
        reorderPlaylists, reorderSongs,
        addSongToPlaylist, addLocalSongToPlaylist, removeSongFromPlaylist,
        updateSong,
        playSong, togglePlay, stopMusic, setVolume, toggleMute, seek,
        nextSong, prevSong, toggleShuffle, toggleRepeat, getAudioElement,
      }}
    >
      {children}
      {/* Hidden div for YouTube IFrame music player (200x200 offscreen satisfies YouTube embed minimum) */}
      <div
        ref={ytDivRef}
        id="jee-yt-music-player"
        style={{
          position: "fixed",
          width: "200px",
          height: "200px",
          bottom: "0px",
          left: "-9999px",
          opacity: 0.01,
          pointerEvents: "none",
          zIndex: -1,
        }}
      />
    </MusicContext.Provider>
  );
}

export function useMusicContext() {
  const context = useContext(MusicContext);
  if (!context) throw new Error("useMusicContext must be used within a MusicProvider");
  return context;
}
