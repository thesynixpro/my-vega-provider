import type { Stream } from "../types";

/**
 * AniList is a metadata and tracking service. It hosts no video and publishes
 * no stream URL, so this adapter always returns [].
 *
 * It must never return a `type: "webview"` entry: the Vega player hands every
 * getStream() link to Media3/ExoPlayer, and a non-media URL fails with
 * ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED (Media3 3003 / error 23003). The
 * Info screen's "Web" action (Info.webUrl) opens the AniList page instead.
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
