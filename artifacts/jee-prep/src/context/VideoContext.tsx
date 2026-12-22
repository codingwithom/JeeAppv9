import {
  createContext,
  useContext,
  useState,
  useCallback,
  useMemo,
  ReactNode,
} from "react";
import { defaultPlaybackManager, type MediaSourceDescriptor } from "@/lib/playback";

export interface VideoMiniState {
  leafId: string;
  videoType: "html5" | "youtube";
  src: string;
  ytVideoId: string;
  title: string;
  sourceLabel: string;
  currentTime: number;
  isPlaying: boolean;
  speed: number;
  volume: number;
  muted: boolean;
  channelName?: string;
  contentType?: "video";
  sources?: MediaSourceDescriptor[];
}

interface VideoContextType {
  miniState: VideoMiniState | null;
  activateMiniPlayer: (state: VideoMiniState) => void;
  deactivateMiniPlayer: () => void;
  updateMiniState: (updates: Partial<VideoMiniState>) => void;
}

const VideoContext = createContext<VideoContextType | undefined>(undefined);

export function VideoProvider({ children }: { children: ReactNode }) {
  const [miniState, setMiniState] = useState<VideoMiniState | null>(null);

  const activateMiniPlayer = useCallback((state: VideoMiniState) => {
    // Mutual exclusion: never overlap Music and Video audio
    defaultPlaybackManager.stopMode("music", true);
    setMiniState(state);
  }, []);

  const deactivateMiniPlayer = useCallback(() => {
    setMiniState(null);
  }, []);

  const updateMiniState = useCallback((updates: Partial<VideoMiniState>) => {
    setMiniState((prev) => (prev ? { ...prev, ...updates } : null));
  }, []);

  const value = useMemo(
    () => ({
      miniState,
      activateMiniPlayer,
      deactivateMiniPlayer,
      updateMiniState,
    }),
    [miniState, activateMiniPlayer, deactivateMiniPlayer, updateMiniState],
  );

  return (
    <VideoContext.Provider value={value}>{children}</VideoContext.Provider>
  );
}

export function useVideoContext() {
  const ctx = useContext(VideoContext);
  if (!ctx)
    throw new Error("useVideoContext must be used within VideoProvider");
  return ctx;
}
