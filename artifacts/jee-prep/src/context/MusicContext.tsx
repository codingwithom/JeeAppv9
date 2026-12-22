import {
  createContext,
  useContext,
  ReactNode,
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
} from "react";
import { useWorkspaceContext } from "./WorkspaceContext";
import { toast } from "@/hooks/use-toast";
import {
  defaultPlaybackManager,
  createAudioProviders,
  inferAudioFormatFromUrl,
  normalizeYouTubeId,
  normalizeYouTubeUrl,
  type MediaSourceDescriptor,
  type NormalizedMediaItem,
  type PlaybackError,
  type PlaybackState,
} from "@/lib/playback";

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
  // Backward-compatible multi-engine metadata
  contentType?: "music" | "video";
  preferredMode?: "music" | "video";
  channelName?: string;
  sources?: MediaSourceDescriptor[];
}

export interface Playlist {
  id: string;
  name: string;
  songs: Song[];
}

export interface PlaybackHistoryEntry {
  songId: string;
  playlistId?: string;
  title: string;
  artist: string;
  playedAt: number;
  providerId: string;
}

interface MusicContextType {
  playlists: Playlist[];
  currentSong: Song | null;
  currentPlaylistId: string | null;
  isPlaying: boolean;
  playbackState: PlaybackState;
  lastPlaybackError: PlaybackError | null;
  playbackHistory: PlaybackHistoryEntry[];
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
  retryLastSong: () => void;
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

function loadHistoryFromStorage(): PlaybackHistoryEntry[] {
  try {
    const raw = window.localStorage.getItem("jee_music_history");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.slice(0, 50);
    }
  } catch {}
  return [];
}

function normalizeSongToMediaItem(song: Song): NormalizedMediaItem {
  const ytId = normalizeYouTubeId(song.youtubeId || song.url);
  const sources: MediaSourceDescriptor[] = [];

  // 1. Preserve any explicitly attached authorized sources
  if (Array.isArray(song.sources)) {
    for (const s of song.sources) {
      if (s && s.authorized) sources.push(s);
    }
  }

  // 2. Local uploaded audio file (authorized user media)
  if (song.isLocal && (song.idbKey || song.url?.startsWith("blob:"))) {
    const hasLocal = sources.some((s) => s.format === "local");
    if (!hasLocal) {
      sources.unshift({
        id: `${song.id}-local`,
        url: song.url?.startsWith("blob:") ? song.url : `local://${song.idbKey}`,
        format: "local",
        localKey: song.idbKey,
        authorized: true,
        isPrimary: true,
        label: "User Uploaded Audio",
      });
    }
  }

  // 3. Direct authorized audio URLs (MP3, AAC, M4A, OGG, Opus, WAV, HLS .m3u8, DASH .mpd)
  if (
    song.url &&
    !song.url.startsWith("yt:") &&
    !song.url.startsWith("ytsearch:") &&
    !song.url.startsWith("/api/stream") &&
    !normalizeYouTubeId(song.url)
  ) {
    const already = sources.some((s) => s.url === song.url);
    if (!already) {
      const fmt = inferAudioFormatFromUrl(song.url);
      sources.push({
        id: `${song.id}-direct`,
        url: song.url,
        format: fmt,
        authorized: true,
        isPrimary: sources.length === 0,
        label: fmt === "hls" ? "HLS Audio Stream" : "Direct Authorized Audio",
      });
    }
  }

  // Note: YouTube-only songs do NOT attach a hidden video extractor/iframe source in Music mode.
  // We record videoId so the UI can cleanly offer "Open in Video Player".
  return {
    id: song.id,
    contentType: "music",
    preferredMode: ytId && sources.length === 0 ? "video" : "music",
    videoId: ytId ?? undefined,
    title: song.title,
    thumbnail: song.coverUrl,
    channelName: song.channelName || song.artist,
    duration: song.duration,
    sources,
  };
}

function normalizeSongMetadata(song: Song): Song {
  const ytId = normalizeYouTubeId(song.youtubeId || song.url);
  return {
    ...song,
    youtubeId: ytId ?? song.youtubeId,
    url: ytId && !song.isLocal && (!song.url || song.url.startsWith("yt:"))
      ? normalizeYouTubeUrl(ytId)
      : song.url,
    channelName: song.channelName || song.artist,
    contentType: song.contentType || "music",
    preferredMode: song.preferredMode || (ytId && !song.isLocal ? "video" : "music"),
  };
}

export function MusicProvider({ children }: { children: ReactNode }) {
  const { writeMedia, readMediaAsBlob, deleteMedia } = useWorkspaceContext();

  const [playlists, setPlaylists] = useState<Playlist[]>(loadPlaylistsFromStorage);
  const [currentSong, setCurrentSong] = useState<Song | null>(null);
  const [currentPlaylistId, setCurrentPlaylistId] = useState<string | null>(null);
  const [playbackState, setPlaybackState] = useState<PlaybackState>("idle");
  const [lastPlaybackError, setLastPlaybackError] = useState<PlaybackError | null>(null);
  const [playbackHistory, setPlaybackHistory] = useState<PlaybackHistoryEntry[]>(loadHistoryFromStorage);
  const [volume, setVolumeState] = useState(0.8);
  const [isMuted, setIsMuted] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isShuffle, setIsShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<"none" | "one" | "all">("none");
  const [loopAB, setLoopAB] = useState<[number, number] | null>(null);
  const [analyserNode, setAnalyserNode] = useState<AnalyserNode | null>(null);

  const isPlaying = playbackState === "playing";

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const readMediaRef = useRef(readMediaAsBlob);
  readMediaRef.current = readMediaAsBlob;

  const progressRef = useRef(0);
  const durationRef = useRef(0);
  const volumeRef = useRef(0.8);
  const isMutedRef = useRef(false);
  const repeatModeRef = useRef<"none" | "one" | "all">("none");
  const isShuffleRef = useRef(false);
  const loopABRef = useRef<[number, number] | null>(null);
  const currentSongRef = useRef<Song | null>(null);
  const currentPlaylistIdRef = useRef<string | null>(null);
  const playlistsRef = useRef<Playlist[]>(playlists);
  const skipSaveRef = useRef(true);

  useEffect(() => { repeatModeRef.current = repeatMode; }, [repeatMode]);
  useEffect(() => { isShuffleRef.current = isShuffle; }, [isShuffle]);
  useEffect(() => { loopABRef.current = loopAB; }, [loopAB]);
  useEffect(() => { currentSongRef.current = currentSong; }, [currentSong]);
  useEffect(() => { currentPlaylistIdRef.current = currentPlaylistId; }, [currentPlaylistId]);
  useEffect(() => { playlistsRef.current = playlists; }, [playlists]);

  // Register audio-only providers once on mount & register mutual exclusion handler
  useEffect(() => {
    const audio = new Audio();
    audio.volume = 0.8;
    audio.preload = "auto";
    audioRef.current = audio;

    const providers = createAudioProviders({
      readLocalBlob: (key) => readMediaRef.current(key),
    });
    for (const p of providers) {
      defaultPlaybackManager.registry.register(p);
    }

    const unregisterStop = defaultPlaybackManager.registerModeStopHandler("music", () => {
      setPlaybackState("paused");
    });

    // Safe Web Audio API analyser only for same-origin / blob audio (never mutes cross-origin streams)
    const onPlayForAnalyser = () => {
      if (audioCtxRef.current) {
        if (audioCtxRef.current.state === "suspended") {
          audioCtxRef.current.resume().catch(() => {});
        }
        return;
      }
      const src = audio.currentSrc || audio.src || "";
      const isLocalOrSameOrigin =
        src.startsWith("blob:") ||
        src.startsWith("data:") ||
        src.startsWith(window.location.origin);
      if (!isLocalOrSameOrigin) return;
      try {
        const ctx = new AudioContext();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        const source = ctx.createMediaElementSource(audio);
        source.connect(analyser);
        analyser.connect(ctx.destination);
        audioCtxRef.current = ctx;
        setAnalyserNode(analyser);
      } catch {}
    };
    audio.addEventListener("play", onPlayForAnalyser);

    return () => {
      unregisterStop();
      audio.removeEventListener("play", onPlayForAnalyser);
      defaultPlaybackManager.stopMode("music", false);
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
      audioRef.current = null;
    };
  }, []);

  // Persist playlists (excluding ephemeral blob URLs)
  useEffect(() => {
    if (skipSaveRef.current) {
      skipSaveRef.current = false;
      return;
    }
    try {
      const toSave = playlists.map((p) => ({
        ...p,
        songs: p.songs.map((s) => (s.isLocal ? { ...s, url: "" } : s)),
      }));
      window.localStorage.setItem("jee_playlists", JSON.stringify(toSave));
    } catch {}
  }, [playlists]);

  const recordConfirmedPlay = useCallback((song: Song, playlistId: string | undefined, providerId: string) => {
    setPlaybackHistory((prev) => {
      const entry: PlaybackHistoryEntry = {
        songId: song.id,
        playlistId,
        title: song.title,
        artist: song.artist,
        playedAt: Date.now(),
        providerId,
      };
      const next = [entry, ...prev.filter((h) => h.songId !== song.id)].slice(0, 50);
      try { window.localStorage.setItem("jee_music_history", JSON.stringify(next)); } catch {}
      return next;
    });
  }, []);

  const playSongRef = useRef<(song: Song, playlistId?: string) => void>(() => {});

  const handleSongEnd = useCallback(() => {
    const rm = repeatModeRef.current;
    const cs = currentSongRef.current;
    const cpid = currentPlaylistIdRef.current;
    const pls = playlistsRef.current;
    if (!cs || !cpid) {
      setPlaybackState("ended");
      return;
    }
    if (rm === "one") {
      playSongRef.current(cs, cpid);
      return;
    }
    const playlist = pls.find((p) => p.id === cpid);
    if (!playlist || playlist.songs.length === 0) {
      setPlaybackState("ended");
      return;
    }
    const idx = playlist.songs.findIndex((s) => s.id === cs.id);
    let nextIdx: number;
    if (isShuffleRef.current && playlist.songs.length > 1) {
      let rand = idx;
      while (rand === idx) rand = Math.floor(Math.random() * playlist.songs.length);
      nextIdx = rand;
    } else if (rm === "none") {
      if (idx >= playlist.songs.length - 1) {
        setPlaybackState("ended");
        return;
      }
      nextIdx = idx + 1;
    } else {
      nextIdx = (idx + 1) % playlist.songs.length;
    }
    playSongRef.current(playlist.songs[nextIdx], cpid);
  }, []);

  const playSong = useCallback(async (song: Song, playlistId?: string) => {
    const normalized = normalizeSongMetadata(song);
    setCurrentSong(normalized);
    if (playlistId) setCurrentPlaylistId(playlistId);
    setProgress(0);
    setDuration(normalized.duration || 0);
    progressRef.current = 0;
    durationRef.current = normalized.duration || 0;
    setLoopAB(null);
    loopABRef.current = null;
    setLastPlaybackError(null);

    const mediaItem = normalizeSongToMediaItem(normalized);

    await defaultPlaybackManager.play({
      item: mediaItem,
      mode: "music",
      mediaElement: audioRef.current,
      volume: volumeRef.current,
      muted: isMutedRef.current,
      autoplay: true,
      onStateChange: (st) => {
        setPlaybackState(st);
        if (st === "ended") {
          handleSongEnd();
        }
      },
      onProgress: (cur, dur) => {
        setProgress(cur);
        progressRef.current = cur;
        if (dur > 0) {
          setDuration(dur);
          durationRef.current = dur;
        }
        const ab = loopABRef.current;
        if (ab && (cur >= ab[1] || cur < ab[0])) {
          const session = defaultPlaybackManager.getActiveSession("music");
          session?.provider.seek(ab[0]);
        }
      },
      onConfirmedPlay: (_item, providerId) => {
        recordConfirmedPlay(normalized, playlistId, providerId);
      },
      onError: (err) => {
        setLastPlaybackError(err);
        toast({
          title: err.category === "no_authorized_source"
            ? "Audio-only source required"
            : `Playback error (${err.code})`,
          description: err.message,
          variant: "destructive",
        });
      },
    });
  }, [handleSongEnd, recordConfirmedPlay]);

  useEffect(() => { playSongRef.current = playSong; }, [playSong]);

  const retryLastSong = useCallback(() => {
    const cs = currentSongRef.current;
    if (cs) void playSong(cs, currentPlaylistIdRef.current ?? undefined);
  }, [playSong]);

  const togglePlay = useCallback(() => {
    const session = defaultPlaybackManager.getActiveSession("music");
    if (!session) {
      if (currentSongRef.current) {
        void playSong(currentSongRef.current, currentPlaylistIdRef.current ?? undefined);
      }
      return;
    }
    if (playbackState === "playing") {
      session.provider.pause();
    } else {
      void session.provider.play();
    }
  }, [playbackState, playSong]);

  const stopMusic = useCallback(() => {
    defaultPlaybackManager.stopMode("music", false);
    setPlaybackState("idle");
    setLastPlaybackError(null);
    setCurrentSong(null);
    setCurrentPlaylistId(null);
    setProgress(0);
    setDuration(0);
  }, []);

  const setVolume = useCallback((v: number) => {
    const clamped = Math.max(0, Math.min(1, v));
    setVolumeState(clamped);
    volumeRef.current = clamped;
    if (clamped > 0 && isMutedRef.current) {
      isMutedRef.current = false;
      setIsMuted(false);
    }
    const session = defaultPlaybackManager.getActiveSession("music");
    session?.provider.setVolume(clamped);
    if (audioRef.current) audioRef.current.volume = clamped;
  }, []);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      isMutedRef.current = next;
      const session = defaultPlaybackManager.getActiveSession("music");
      session?.provider.setMuted(next);
      if (audioRef.current) audioRef.current.muted = next;
      return next;
    });
  }, []);

  const seek = useCallback((time: number) => {
    const dur = durationRef.current;
    const clamped = dur > 0 && Number.isFinite(dur) ? Math.max(0, Math.min(time, dur)) : Math.max(0, time);
    setProgress(clamped);
    progressRef.current = clamped;
    const session = defaultPlaybackManager.getActiveSession("music");
    session?.provider.seek(clamped);
  }, []);

  const nextSong = useCallback(() => {
    const cs = currentSongRef.current;
    const cpid = currentPlaylistIdRef.current;
    const pls = playlistsRef.current;
    if (!cs || !cpid) return;
    const playlist = pls.find((p) => p.id === cpid);
    if (!playlist || playlist.songs.length === 0) return;
    const idx = playlist.songs.findIndex((s) => s.id === cs.id);
    const nextIdx =
      isShuffleRef.current && playlist.songs.length > 1
        ? (idx + 1 + Math.floor(Math.random() * (playlist.songs.length - 1))) % playlist.songs.length
        : (idx + 1) % playlist.songs.length;
    void playSong(playlist.songs[nextIdx], cpid);
  }, [playSong]);

  const prevSong = useCallback(() => {
    const cs = currentSongRef.current;
    const cpid = currentPlaylistIdRef.current;
    const pls = playlistsRef.current;
    if (!cs || !cpid) return;
    if (progressRef.current > 3) {
      seek(0);
      return;
    }
    const playlist = pls.find((p) => p.id === cpid);
    if (!playlist || playlist.songs.length === 0) return;
    const idx = playlist.songs.findIndex((s) => s.id === cs.id);
    const prevIdx = (idx - 1 + playlist.songs.length) % playlist.songs.length;
    void playSong(playlist.songs[prevIdx], cpid);
  }, [playSong, seek]);

  const addPlaylist = useCallback((name: string) => {
    setPlaylists((prev) => [...prev, { id: Date.now().toString(), name, songs: [] }]);
  }, []);

  const addPlaylistWithSongs = useCallback((name: string, songs: Song[]): string => {
    const newId = Date.now().toString();
    setPlaylists((prev) => [...prev, { id: newId, name, songs: songs.map(normalizeSongMetadata) }]);
    return newId;
  }, []);

  const deletePlaylist = useCallback((id: string) => {
    setPlaylists((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const renamePlaylist = useCallback((id: string, name: string) => {
    setPlaylists((prev) => prev.map((p) => (p.id === id ? { ...p, name } : p)));
  }, []);

  const addSongToPlaylist = useCallback((playlistId: string, song: Song) => {
    const normalized = normalizeSongMetadata(song);
    setPlaylists((prev) =>
      prev.map((p) => (p.id === playlistId ? { ...p, songs: [...p.songs, normalized] } : p)),
    );
  }, []);

  const addLocalSongToPlaylist = useCallback(
    async (playlistId: string, song: Song, fileData: ArrayBuffer): Promise<void> => {
      if (song.idbKey) await writeMedia(song.idbKey, fileData);
      addSongToPlaylist(playlistId, { ...song, isLocal: true, contentType: "music", preferredMode: "music" });
    },
    [writeMedia, addSongToPlaylist],
  );

  const removeSongFromPlaylist = useCallback(
    (playlistId: string, songId: string) => {
      setPlaylists((prev) => {
        const pl = prev.find((p) => p.id === playlistId);
        const target = pl?.songs.find((s) => s.id === songId);
        if (target?.isLocal && target.idbKey) {
          void deleteMedia(target.idbKey);
        }
        return prev.map((p) =>
          p.id === playlistId ? { ...p, songs: p.songs.filter((s) => s.id !== songId) } : p,
        );
      });
    },
    [deleteMedia],
  );

  const updateSong = useCallback((playlistId: string, songId: string, updates: Partial<Song>) => {
    setPlaylists((prev) =>
      prev.map((p) =>
        p.id === playlistId
          ? { ...p, songs: p.songs.map((s) => (s.id === songId ? normalizeSongMetadata({ ...s, ...updates }) : s)) }
          : p,
      ),
    );
  }, []);

  const reorderPlaylists = useCallback((newPlaylists: Playlist[]) => {
    setPlaylists(newPlaylists);
  }, []);

  const reorderSongs = useCallback((playlistId: string, newSongs: Song[]) => {
    setPlaylists((prev) => prev.map((p) => (p.id === playlistId ? { ...p, songs: newSongs } : p)));
  }, []);

  const toggleShuffle = useCallback(() => setIsShuffle((prev) => !prev), []);
  const toggleRepeat = useCallback(
    () => setRepeatMode((prev) => (prev === "none" ? "all" : prev === "all" ? "one" : "none")),
    [],
  );

  const getAudioElement = useCallback(() => audioRef.current, []);

  // Keyboard shortcuts for Music Player
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      const editable = (e.target as HTMLElement)?.isContentEditable;
      if (tag === "input" || tag === "textarea" || tag === "select" || editable) return;
      if (!currentSongRef.current) return;

      switch (e.key) {
        case "ArrowRight":
          e.preventDefault();
          seek(progressRef.current + 5);
          break;
        case "ArrowLeft":
          e.preventDefault();
          seek(progressRef.current - 5);
          break;
        case "ArrowUp":
          e.preventDefault();
          setVolume(Math.round(Math.min(1, volumeRef.current + 0.1) * 10) / 10);
          break;
        case "ArrowDown":
          e.preventDefault();
          setVolume(Math.round(Math.max(0, volumeRef.current - 0.1) * 10) / 10);
          break;
        case "m":
        case "M":
          e.preventDefault();
          toggleMute();
          break;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [seek, setVolume, toggleMute]);

  const value = useMemo(
    () => ({
      playlists,
      currentSong,
      currentPlaylistId,
      isPlaying,
      playbackState,
      lastPlaybackError,
      playbackHistory,
      volume,
      isMuted,
      progress,
      duration,
      isShuffle,
      repeatMode,
      analyserNode,
      loopAB,
      setLoopAB,
      addPlaylist,
      addPlaylistWithSongs,
      deletePlaylist,
      renamePlaylist,
      reorderPlaylists,
      reorderSongs,
      addSongToPlaylist,
      addLocalSongToPlaylist,
      removeSongFromPlaylist,
      updateSong,
      playSong,
      retryLastSong,
      togglePlay,
      stopMusic,
      setVolume,
      toggleMute,
      seek,
      nextSong,
      prevSong,
      toggleShuffle,
      toggleRepeat,
      getAudioElement,
    }),
    [
      playlists,
      currentSong,
      currentPlaylistId,
      isPlaying,
      playbackState,
      lastPlaybackError,
      playbackHistory,
      volume,
      isMuted,
      progress,
      duration,
      isShuffle,
      repeatMode,
      analyserNode,
      loopAB,
      addPlaylist,
      addPlaylistWithSongs,
      deletePlaylist,
      renamePlaylist,
      reorderPlaylists,
      reorderSongs,
      addSongToPlaylist,
      addLocalSongToPlaylist,
      removeSongFromPlaylist,
      updateSong,
      playSong,
      retryLastSong,
      togglePlay,
      stopMusic,
      setVolume,
      toggleMute,
      seek,
      nextSong,
      prevSong,
      toggleShuffle,
      toggleRepeat,
      getAudioElement,
    ],
  );

  return <MusicContext.Provider value={value}>{children}</MusicContext.Provider>;
}

export function useMusicContext() {
  const context = useContext(MusicContext);
  if (!context) throw new Error("useMusicContext must be used within a MusicProvider");
  return context;
}
