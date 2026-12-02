import type { ProviderContext, Stream } from "../types";
import {
  safeHttpUrl,
  getMediaType,
  extractDirectMediaUrls,
  readWebSession,
  saveWebSession,
  requestHeaders,
  openUserPage,
  streamsFromUrls,
  webViewFallback,
} from "../sitePlayback";

const BASE_URL = "https://cinefreak.net/";
const SESSION_KEY = "cinefreak.webSession";
const ALLOWED_HOSTS = ["cinefreak.net", "cinecloud.top"];

function isAllowedPage(value: string): boolean {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return ALLOWED_HOSTS.some((allowed) => host === allowed || host.endsWith("." + allowed));
  } catch (_error) {
    return false;
  }
}

export const getStream = async function ({
  link,
  signal,
  providerContext,
  isDownload,
}: {
  link: string;
  type?: string;
  signal?: AbortSignal;
  providerContext: ProviderContext;
  isDownload?: boolean;
}): Promise<Stream[]> {
  if (isDownload) return [];
  const pageUrl = safeHttpUrl(link, BASE_URL);
  if (!pageUrl) return [];

  const directType = getMediaType(pageUrl);
  if (directType) {
    return [
      {
        server: "CineFreak" + (directType === "m3u8" ? " HLS" : " MP4"),
        link: pageUrl,
        type: directType,
        tag: directType === "m3u8" ? "Direct HLS stream" : "Direct MP4 stream",
      },
    ];
  }
  if (!providerContext || !isAllowedPage(pageUrl)) return [];

  const session = await readWebSession(providerContext, SESSION_KEY);
  let html = "";
  try {
    const response = await providerContext.axios.get(pageUrl, {
      headers: requestHeaders(providerContext, BASE_URL, session),
      signal,
      timeout: 20000,
    });
    html = typeof response.data === "string" ? response.data : String(response.data || "");
  } catch (_error) {
    html = "";
  }

  const sources = html ? extractDirectMediaUrls(html, providerContext, pageUrl) : [];
  if (sources.length) return streamsFromUrls("CineFreak", sources, pageUrl, session);

  // CineFreak's player is gated by Cloudflare Turnstile (one challenge per
  // visitor) and a short-lived server ticket. Let the user operate the site's
  // own player in Vega's WebView; the adapter only reads an openly exposed
  // MP4/HLS URL and never solves or bypasses the challenge.
  const web = await openUserPage(
    providerContext,
    pageUrl,
    "CineFreak playback",
    "CineFreak uses a one-per-visitor Cloudflare challenge. Complete it yourself if prompted, then use the page's own player. Vega only captures an openly exposed MP4/HLS URL and never bypasses the challenge, ads, or access gates.",
  );
  if (web && web.data) {
    await saveWebSession(providerContext, SESSION_KEY, web);
    const captured = extractDirectMediaUrls(web.data, providerContext, web.url || pageUrl);
    if (captured.length) {
      return streamsFromUrls("CineFreak", captured, web.url || pageUrl, { cookies: web.cookies, userAgent: web.userAgent });
    }
  }

  return webViewFallback(
    "CineFreak",
    (web && web.url) || pageUrl,
    "No direct MP4/HLS URL was exposed. CineFreak's player is Cloudflare-gated; continue on the source page using its own player.",
  );
};
