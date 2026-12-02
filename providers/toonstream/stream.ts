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

const BASE_URL = "https://toonstream.us/";
const SESSION_KEY = "toonstream.webSession";

function isSitePage(value: string): boolean {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return host === "toonstream.us" || host.endsWith(".toonstream.us");
  } catch (_error) {
    return false;
  }
}

async function fetchHtml(url: string, context: ProviderContext, session: { cookies?: string; userAgent?: string }, signal?: AbortSignal): Promise<string> {
  const response = await context.axios.get(url, {
    headers: requestHeaders(context, BASE_URL, session),
    signal,
    timeout: 20000,
  });
  return typeof response.data === "string" ? response.data : String(response.data || "");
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
        server: "ToonStream" + (directType === "m3u8" ? " HLS" : " MP4"),
        link: pageUrl,
        type: directType,
        tag: directType === "m3u8" ? "Direct HLS stream" : "Direct MP4 stream",
      },
    ];
  }
  if (!providerContext || !isSitePage(pageUrl)) return [];

  let session = await readWebSession(providerContext, SESSION_KEY);
  let html = "";
  try {
    html = await fetchHtml(pageUrl, providerContext, session, signal);
  } catch (_error) {
    html = "";
  }

  let sources = html ? extractDirectMediaUrls(html, providerContext, pageUrl) : [];
  if (sources.length) return streamsFromUrls("ToonStream", sources, pageUrl, session);

  // ToonStream builds its player with page JavaScript, so episode pages expose
  // no media URL. Let the user use its own player in Vega's WebView; the
  // adapter only reads an openly exposed MP4/HLS URL.
  const web = await openUserPage(
    providerContext,
    pageUrl,
    "ToonStream playback",
    "Use the page's own player controls. Vega only captures an openly exposed MP4/HLS URL; it never bypasses ads, shorteners, or protected players.",
  );
  if (web) {
    await saveWebSession(providerContext, SESSION_KEY, web);
    session = { cookies: web.cookies, userAgent: web.userAgent };
    sources = web.data ? extractDirectMediaUrls(web.data, providerContext, web.url || pageUrl) : [];
    if (sources.length) return streamsFromUrls("ToonStream", sources, web.url || pageUrl, session);
  }

  return webViewFallback(
    "ToonStream",
    (web && web.url) || pageUrl,
    "No direct MP4/HLS URL was exposed to Vega. Continue on the source page using its own player.",
  );
};
