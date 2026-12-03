import type { Stream } from "../types";

/**
 * HindiAnime is used here as a metadata catalogue. Its public JSON exposes only
 * a streamtape.com shortener link (never resolved by this adapter) and points
 * playback at a third-party host that is not fetched. Nothing playable can be
 * returned, so `getStream` yields [] — never a non-media "webview" entry, which
 * the player would hand to Media3/ExoPlayer and fail.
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
