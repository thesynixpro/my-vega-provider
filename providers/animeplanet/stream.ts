import type { Stream } from "../types";

/**
 * Anime-Planet is a metadata database: its pages contain no self-hosted or
 * officially linked stream URL, so this adapter never fabricates one.
 *
 * It returns [] (nothing playable) on purpose. The Vega player has no handler
 * for a non-media stream type — it hands every getStream() link to
 * Media3/ExoPlayer — so returning the Anime-Planet HTML page here failed with
 * ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED (Media3 3003 / error 23003). The
 * Info screen's "Web" action (Info.webUrl) is the supported way to open the
 * source page.
 */
export const getStream = async function ({
  isDownload,
}: {
  link: string;
  type: string;
  providerContext: any;
  isDownload?: boolean;
}): Promise<Stream[]> {
  // A metadata database has nothing to play or download.
  if (isDownload) return [];
  return [];
};
