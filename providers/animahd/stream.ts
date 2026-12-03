import type { ProviderContext, Stream } from "../types";
import { getMediaType, extractDirectMediaUrls, streamsFromUrls, safeHttpUrl } from "../sitePlayback";
import { isHost, readRestSettings, getHtml } from "../wpRest";

const PROVIDER_NAME = "AnimaHD";
const DEFAULT_BASE = "https://animahd.com";
const HOST = "animahd.com";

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

  if (isDownload) return [];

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

  const sources = html ? extractDirectMediaUrls(html, providerContext, pageUrl) : [];
  if (sources.length) return streamsFromUrls(PROVIDER_NAME, sources, pageUrl);

  // Nothing playable was exposed to the scraper; return [] (never a non-media
  // "webview" entry, which the player would hand to Media3/ExoPlayer).
  return [];
};
