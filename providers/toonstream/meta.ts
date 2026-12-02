import type { ProviderContext, Info, EpisodeLink } from "../types";

const BASE_URL = "https://toonstream.us";
const DOMAIN = "toonstream.us";
const FALLBACK_IMAGE = "https://www.google.com/s2/favicons?domain=toonstream.us&sz=128";

function cleanText(value: unknown): string {
  return String(value || "").replace(/\s+/g, " ").replace(/&nbsp;/gi, " ").trim();
}

function safeUrl(value: unknown, base: string): string {
  const raw = cleanText(value);
  if (!raw || /^(javascript:|data:|mailto:|tel:)/i.test(raw)) return "";
  try {
    const url = new URL(raw, base);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    return url.toString();
  } catch (_error) { return ""; }
}

function isSitePage(value: string): boolean {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return host === DOMAIN || host.endsWith("." + DOMAIN);
  } catch (_error) { return false; }
}

async function fetchHtml(url: string, context: ProviderContext): Promise<string> {
  const response = await context.axios.get(url, {
    headers: { ...(context.commonHeaders || {}), Accept: "text/html,application/xhtml+xml,*/*;q=0.8", Referer: BASE_URL + "/" },
    timeout: 15000,
  });
  return typeof response.data === "string" ? response.data : String(response.data || "");
}

function extractEpisodeLinks(html: string, context: ProviderContext, pageUrl: string): EpisodeLink[] {
  const $ = context.cheerio.load(html);
  const result: EpisodeLink[] = [];
  const seen: Record<string, boolean> = {};
  const selectors = ".eplister a[href], .episodelist a[href], .episodes a[href], .episode-list a[href], .episodes-list a[href], .ep-list a[href], .ep-item a[href], .season-episodes a[href], a[href*='/episode/'], a[href*='/episodes/']";
  $(selectors).each((_index: number, element: any) => {
    const anchor = $(element);
    const link = safeUrl(anchor.attr("href"), pageUrl);
    if (!link || !isSitePage(link) || link === pageUrl || seen[link]) return;
    const title = cleanText(anchor.attr("title") || anchor.text());
    if (!title || /^(watch|play|view|download)$/i.test(title)) return;
    if (!/(episode|ep\.?\s*\d+|s\d+\s*e\d+|season\s*\d+)/i.test(title + " " + link)) return;
    seen[link] = true;
    result.push({ title, link });
  });
  return result.slice(0, 250);
}

function extractSeasonLinks(html: string, context: ProviderContext, pageUrl: string): Array<{ title: string; link: string }> {
  const $ = context.cheerio.load(html);
  const result: Array<{ title: string; link: string }> = [];
  const seen: Record<string, boolean> = {};
  $(".seasons a[href], .season-list a[href], .season-tabs a[href], .seasons-list a[href], .season a[href], a[href*='/season/']").each((_index: number, element: any) => {
    const anchor = $(element);
    const raw = cleanText(anchor.attr("href"));
    if (!raw) return;
    const link = safeUrl(raw, pageUrl);
    if (!link || !isSitePage(link) || link === pageUrl || seen[link]) return;
    const title = cleanText(anchor.attr("title") || anchor.text());
    if (!title || !/season|s\s*\d+/i.test(title)) return;
    seen[link] = true;
    result.push({ title, link });
  });
  return result.slice(0, 30);
}

function extractDirectMedia(html: string, context: ProviderContext, pageUrl: string): string[] {
  const $ = context.cheerio.load(html);
  const result: string[] = [];
  const seen: Record<string, boolean> = {};
  const add = (value: unknown) => {
    const url = safeUrl(value, pageUrl);
    if (!url || seen[url]) return;
    let path = "";
    try { path = decodeURIComponent(new URL(url).pathname).toLowerCase(); } catch (_error) { return; }
    if (!path.endsWith(".mp4") && !path.endsWith(".m3u8")) return;
    seen[url] = true;
    result.push(url);
  };
  $("video[src], video source[src], source[src], meta[property='og:video'], meta[property='og:video:url'], a[href]").each((_index: number, element: any) => {
    const node = $(element);
    add(node.attr("src") || node.attr("content") || node.attr("href"));
  });
  // Only collect literal, directly exposed media URLs. No iframe crawling,
  // shortener handling, obfuscated script execution, or external-host requests.
  const scripts = $("script").toArray ? $("script").toArray() : [];
  scripts.forEach((script: any) => {
    const text = $(script).html() || "";
    const matches = String(text).replace(/\\\//g, "/").match(/https?:\/\/[^\s"'<>]+?\.(?:mp4|m3u8)(?:\?[^\s"'<>]*)?/gi) || [];
    matches.forEach((match: string) => add(match.replace(/[),;]+$/, "")));
  });
  return result;
}

export const getMeta = async function ({ link, providerContext }: {
  link: string;
  provider: string;
  providerContext: ProviderContext;
}): Promise<Info> {
  const fallback: Info = {
    title: "ToonStream",
    image: FALLBACK_IMAGE,
    synopsis: "Metadata could not be loaded from the source page.",
    imdbId: "",
    type: "movie",
    tags: [],
    cast: [],
    linkList: [],
  };
  if (!providerContext || !isSitePage(link)) return fallback;
  try {
    const html = await fetchHtml(link, providerContext);
    const $ = providerContext.cheerio.load(html);
    const titleNode = $("h1.entry-title, .entry-title, main h1, h1").first();
    const title = cleanText(titleNode.text() || $("meta[property='og:title']").attr("content"))
      .replace(/\s*[|–-]\s*ToonStream.*$/i, "").trim() || fallback.title;
    const image = safeUrl(
      $("meta[property='og:image']").attr("content") || $("meta[name='twitter:image']").attr("content") || $(".wp-post-image, article img, main img").first().attr("src"),
      link,
    ) || FALLBACK_IMAGE;
    const descriptionParts: string[] = [];
    $(".entry-content p, .post-content p, .description p, .synopsis p, article p, main p").each((_index: number, element: any) => {
      const value = cleanText($(element).text());
      if (value.length > 40 && descriptionParts.length < 3 && !/disclaimer|we do not host|third-party/i.test(value)) descriptionParts.push(value);
    });
    const synopsis = descriptionParts.join(" ").slice(0, 1200) || cleanText($("meta[name='description']").attr("content")) || "";
    const tags: string[] = [];
    $("a[rel='tag'], .cat-links a, .genres a, .genre a").each((_index: number, element: any) => {
      const tag = cleanText($(element).text());
      if (tag && tags.indexOf(tag) < 0 && tags.length < 20) tags.push(tag);
    });

    const seasons = extractSeasonLinks(html, providerContext, link);
    const episodes = seasons.length ? [] : extractEpisodeLinks(html, providerContext, link);
    const media = extractDirectMedia(html, providerContext, link);
    const isSeries = seasons.length > 0 || episodes.length > 0 || /web[- ]series|series|season|episode/i.test(title + " " + synopsis);
    const linkList: any[] = [];
    if (media.length) {
      linkList.push({
        title: "Direct playback",
        directLinks: media.map((mediaUrl, index) => ({ title: `Source ${index + 1}`, link: mediaUrl, type: isSeries ? "series" : "movie" })),
      });
    }
    if (seasons.length) {
      seasons.forEach((season) => linkList.push({ title: season.title, episodesLink: season.link }));
    } else if (episodes.length) {
      linkList.push({
        title: "Episodes",
        directLinks: episodes.map((episode) => ({ title: episode.title, link: episode.link, type: "series" })),
      });
    }

    return {
      title,
      image,
      synopsis,
      imdbId: "",
      type: isSeries ? "series" : "movie",
      tags,
      cast: [],
      linkList,
    };
  } catch (_error) {
    return fallback;
  }
};
