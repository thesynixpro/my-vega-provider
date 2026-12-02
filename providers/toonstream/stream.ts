import type { ProviderContext, Stream } from "../types";

const BASE_URL = "https://toonstream.us";
const DOMAIN = "toonstream.us";

function cleanText(value: unknown): string { return String(value || "").trim(); }
function sitePage(value: string): boolean {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return host === DOMAIN || host.endsWith("." + DOMAIN);
  } catch (_error) { return false; }
}
function mediaType(value: string): "mp4" | "m3u8" | "" {
  try {
    const path = decodeURIComponent(new URL(value).pathname).toLowerCase();
    if (path.endsWith(".mp4")) return "mp4";
    if (path.endsWith(".m3u8")) return "m3u8";
  } catch (_error) {}
  return "";
}
function safeMedia(value: unknown, base: string): string {
  const raw = cleanText(value);
  if (!raw || /^(javascript:|data:|mailto:|tel:)/i.test(raw)) return "";
  try {
    const url = new URL(raw, base);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    return mediaType(url.toString()) ? url.toString() : "";
  } catch (_error) { return ""; }
}
async function fetchHtml(url: string, context: ProviderContext, signal?: AbortSignal): Promise<string> {
  const response = await context.axios.get(url, {
    headers: { ...(context.commonHeaders || {}), Accept: "text/html,application/xhtml+xml,*/*;q=0.8", Referer: BASE_URL + "/" },
    signal,
    timeout: 15000,
  });
  return typeof response.data === "string" ? response.data : String(response.data || "");
}
function extractDirectSources(html: string, context: ProviderContext, pageUrl: string): string[] {
  const $ = context.cheerio.load(html);
  const urls: string[] = [];
  const seen: Record<string, boolean> = {};
  const add = (value: unknown) => {
    const media = safeMedia(value, pageUrl);
    if (media && !seen[media]) { seen[media] = true; urls.push(media); }
  };
  $("video[src], video source[src], source[src], meta[property='og:video'], meta[property='og:video:url'], a[href]").each((_index: number, element: any) => {
    const node = $(element);
    add(node.attr("src") || node.attr("content") || node.attr("href"));
  });
  // Literal direct file URLs only; intentionally do not inspect iframe URLs or
  // contact third-party file hosts, ad shorteners, CAPTCHA, or protected players.
  const scripts = $("script").toArray ? $("script").toArray() : [];
  scripts.forEach((script: any) => {
    const text = String($(script).html() || "").replace(/\\\//g, "/");
    const matches = text.match(/https?:\/\/[^\s"'<>]+?\.(?:mp4|m3u8)(?:\?[^\s"'<>]*)?/gi) || [];
    matches.forEach((match: string) => add(match.replace(/[),;]+$/, "")));
  });
  return urls;
}

export const getStream = async function ({ link, signal, providerContext, isDownload }: {
  link: string;
  type?: string;
  signal?: AbortSignal;
  providerContext: ProviderContext;
  isDownload?: boolean;
}): Promise<Stream[]> {
  if (isDownload) return [];
  const direct = safeMedia(link, link);
  if (direct) {
    const type = mediaType(direct);
    return [{
      server: "ToonStream" + (type === "m3u8" ? " HLS" : " MP4"),
      link: direct,
      type,
      tag: type === "m3u8" ? "Direct HLS stream" : "Direct MP4 stream",
    }];
  }
  if (!providerContext || !sitePage(link)) return [];
  try {
    const html = await fetchHtml(link, providerContext, signal);
    const sources = extractDirectSources(html, providerContext, link);
    return sources.map((source, index) => {
      const type = mediaType(source);
      return {
        server: "ToonStream" + (sources.length > 1 ? ` ${index + 1}` : "") + (type === "m3u8" ? " HLS" : " MP4"),
        link: source,
        type,
        tag: type === "m3u8" ? "Direct HLS stream" : "Direct MP4 stream",
        headers: { ...(providerContext.commonHeaders || {}), Referer: link },
      };
    });
  } catch (_error) {
    return [];
  }
};
