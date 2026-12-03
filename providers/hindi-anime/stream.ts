import type { ProviderContext, Stream } from "../types";
import { getMediaType, extractDirectMediaUrls, streamsFromUrls, safeHttpUrl } from "../sitePlayback";
import { isHost, readRestSettings, getHtml } from "../wpRest";

const PROVIDER_NAME = "Hindi Anime";
const DEFAULT_BASE = "https://hindi-anime.com";
const HOST = "hindi-anime.com";

export const getStream = async function ({
  link,
  providerContext,
  isDownload,
}: {
  link: string;
  type: string;
  signal?: AbortSignal;
  providerContext: ProviderContext;
  isDownload?: boolean;
}): Promise<Stream[]> {
  const settings = await readRestSettings(providerContext, DEFAULT_BASE, HOST);
  const pageUrl = safeHttpUrl(link, settings.baseUrl);
  if (!pageUrl) return [];

  // No verified download endpoint is published; never guess one.
  if (isDownload) return [];

  // An explicitly supplied direct media URL needs no scraping.
  const directType = getMediaType(pageUrl);
  if (directType) {
    return [
      {
        server: PROVIDER_NAME + (directType === "m3u8" ? " HLS" : " MP4"),
        link: pageUrl,
        type: directType,
        tag: directType === "m3u8" ? "Direct HLS stream" : "Direct MP4 stream",
      },
    ];
  }

  if (!providerContext || !isHost(pageUrl, HOST)) return [];

  let html = "";
  try {
    html = await getHtml(providerContext, pageUrl, settings.timeoutMs);
  } catch (_error) {
    html = "";
  }

  // The watch page assembles its player client-side and pulls media from a
  // separate cloud host; no plain MP4/HLS URL is exposed in the served HTML.
  const sources = html ? extractDirectMediaUrls(html, providerContext, pageUrl) : [];
  if (sources.length) return streamsFromUrls(PROVIDER_NAME, sources, pageUrl);

  // Nothing playable was exposed. Returning [] keeps the app's graceful empty
  // state; a "webview" entry would be handed to Media3/ExoPlayer and fail.
  return [];
};
