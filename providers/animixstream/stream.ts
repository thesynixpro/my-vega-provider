import type { ProviderContext, Stream } from "../types";
import { cleanText, getMediaType, extractDirectMediaUrls, streamsFromUrls, safeHttpUrl } from "../sitePlayback";
import { isHost, readRestSettings, getHtml } from "../wpRest";

const PROVIDER_NAME = "AnimixStream";
const DEFAULT_BASE = "https://animixstream.com";
const HOST = "animixstream.com";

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
  void cleanText;

  // The watch page builds its player with a third-party obfuscated bundle and
  // exposes no plain media URL. Only a genuinely open MP4/HLS URL is returned.
  const sources = html ? extractDirectMediaUrls(html, providerContext, pageUrl) : [];
  if (sources.length) return streamsFromUrls(PROVIDER_NAME, sources, pageUrl);

  // Nothing playable was exposed. Returning [] keeps the app's graceful empty
  // state; a "webview" entry would be handed to Media3/ExoPlayer and fail.
  return [];
};
