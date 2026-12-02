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
  } catch (_error) { return false; }
}

export const getStream = async function ({ link, signal, providerContext, isDownload }: {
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
    return [{
      server: "CineFreak" + (directType === "m3u8" ? " HLS" : " MP4"),
      link: pageUrl,
      type: directType,
      tag: directType === "m3u8" ? "Direct HLS stream" : "Direct MP4 stream",
    }];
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

  let sources = html ? extractDirectMediaUrls(html, providerContext, pageUrl) : [];
  if (sources.length) return streamsFromUrls("CineFreak", sources, pageUrl, session);

  // CineFreak's visible "Prepare Stream" control runs in page JavaScript. Let
  // the user operate that control in Vega's WebView, then read only a direct
  // MP4/HLS URL that appears in the resulting DOM.
  const isCineFreakPage = new URL(pageUrl).hostname.toLowerCase().endsWith("cinefreak.net");
  const web = await openUserPage(
    providerContext,
    pageUrl,
    "CineFreak playback",
    isCineFreakPage
      ? "Tap the page's own Prepare Stream button and wait for its player. Vega will use a direct MP4/HLS URL only if the page exposes one."
      : "Use the host page's own visible Play controls. Vega does not skip shorteners or access checks; it only reads a direct MP4/HLS URL after the page exposes it.",
  );
  if (web && web.data) {
    await saveWebSession(providerContext, SESSION_KEY, web);
    sources = extractDirectMediaUrls(web.data, providerContext, web.url || pageUrl);
    if (sources.length) return streamsFromUrls("CineFreak", sources, web.url || pageUrl, { cookies: web.cookies, userAgent: web.userAgent });
  }

  return webViewFallback(
    "CineFreak",
    (web && web.url) || pageUrl,
    "No direct MP4/HLS source was exposed. Continue on the source page or use a supported direct media link.",
  );
};
