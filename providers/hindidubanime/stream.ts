import type { Stream } from "../types";

/**
 * HindiDubAnime episode pages embed only a third-party jwplayer host
 * (ravok.buzz) whose configuration is an eval-packed payload. No plain MP4/HLS
 * URL is exposed, and this adapter does not decode obfuscated player payloads.
 * Nothing playable can be returned, so `getStream` yields [] — never a
 * non-media "webview" entry, which the player would hand to Media3/ExoPlayer.
 */
export async function getStream(_params: {
  link: string;
  type: string;
  signal?: AbortSignal;
  providerContext: unknown;
  isDownload?: boolean;
}): Promise<Stream[]> {
  return [];
}
