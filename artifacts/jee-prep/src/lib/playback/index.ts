export * from "./types.ts";
export * from "./errors.ts";
export * from "./registry.ts";
export * from "./manager.ts";
export * from "./browserCompat.ts";
export * from "./youtubeEmbed.ts";
export * from "./providers/audioProviders.ts";
export * from "./providers/videoProviders.ts";

import type { MediaFormat } from "./types.ts";

export function inferAudioFormatFromUrl(url: string): MediaFormat {
  const clean = url.split("?")[0].split("#")[0].toLowerCase();
  if (clean.endsWith(".m3u8")) return "hls";
  if (clean.endsWith(".mpd")) return "dash";
  if (clean.endsWith(".m4a")) return "m4a";
  if (clean.endsWith(".aac")) return "aac";
  if (clean.endsWith(".opus")) return "opus";
  if (clean.endsWith(".ogg")) return "ogg";
  if (clean.endsWith(".wav")) return "wav";
  if (url.startsWith("blob:")) return "local";
  return "mp3";
}

export function inferVideoFormatFromUrl(url: string): MediaFormat {
  const clean = url.split("?")[0].split("#")[0].toLowerCase();
  if (clean.endsWith(".m3u8")) return "hls";
  if (clean.endsWith(".mpd")) return "dash";
  if (clean.endsWith(".webm")) return "webm";
  if (clean.endsWith(".ogv")) return "ogv";
  if (url.startsWith("blob:")) return "local";
  return "mp4";
}
