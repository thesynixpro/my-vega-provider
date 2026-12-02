import type { ProviderContext, Info } from "../types";
import {
  cleanText,
  safeHttpUrl,
  extractDirectMediaUrls,
  readWebSession,
  requestHeaders,
} from "../sitePlayback";

const BASE_URL = "https://toonstream.us/";
const DOMAIN = "toonstream.us";
const SESSION_KEY = "toonstream.webSession";

function isSitePage(value: string): boolean {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return host === DOMAIN || host.endsWith("." + DOMAIN);
  } catch (_error) {
    return false;
  }
}

async function fetchHtml(url: string, context: ProviderContext, session?: { cookies?: string; userAgent?: string }): Promise<string> {
  const response = await context.axios.get(url, {
    headers: requestHeaders(context, BASE_URL, session),
    timeout: 20000,
  });
  return typeof response.data === "string" ? response.data : String(response.data || "");
}

function pageKind(url: string): "series" | "episode" | "other" {
  try {
    const path = new URL(url).pathname.toLowerCase();
    if (/^\/series\//.test(path)) return "series";
    if (/^\/episode(?:s)?\//.test(path)) return "episode";
  } catch (_error) {
    /* ignore */
  }
  return "other";
}

export const getMeta = async function ({
  link,
  providerContext,
}: {
  link: string;
  provider: string;
  providerContext: ProviderContext;
}): Promise<Info> {
  const pageUrl = safeHttpUrl(link, BASE_URL);
  const fallback: Info = {
    title: "ToonStream",
    image: "",
    synopsis: "ToonStream metadata could not be loaded. Open the source page to check availability.",
    imdbId: "",
    type: "movie",
    tags: [],
    cast: [],
    linkList: pageUrl ? [{ title: "Source page", directLinks: [{ title: "Open ToonStream", link: pageUrl, type: "movie" }] }] : [],
    webUrl: pageUrl || BASE_URL,
  };
  if (!providerContext || !pageUrl || !isSitePage(pageUrl)) return fallback;

  try {
    const session = await readWebSession(providerContext, SESSION_KEY);
    const html = await fetchHtml(pageUrl, providerContext, session);
    const $ = providerContext.cheerio.load(html);
    const kind = pageKind(pageUrl);

    const title =
      cleanText(
        $("h1.entry-title, h2.entry-title, .entry-title, main h1, h1").first().text() ||
          $("meta[property='og:title']").attr("content") ||
          $("title").text(),
      )
        .replace(/\s*[|\u2013-]\s*ToonStream.*$/i, "")
        .trim() || fallback.title;

    const image =
      safeHttpUrl(
        $("meta[property='og:image']").attr("content") ||
          $("meta[name='twitter:image']").attr("content") ||
          $("div.post-thumbnail img, .wp-post-image, article img, main img").first().attr("src"),
        pageUrl,
      ) || "";

    const descriptionParts: string[] = [];
    $(".entry-content p, .post-content p, .description p, .synopsis p, article p, main p").each((_index: number, element: any) => {
      const value = cleanText($(element).text());
      if (value.length > 40 && descriptionParts.length < 3 && !/disclaimer|we do not host|third-party/i.test(value)) descriptionParts.push(value);
    });
    const synopsis = descriptionParts.join(" ").slice(0, 1200) || cleanText($("meta[name='description']").attr("content") || "");

    const tags: string[] = [];
    $(".cat-links a, .genres a, .genre a, a[rel='category tag']").each((_index: number, element: any) => {
      const tag = cleanText($(element).text());
      if (tag && tags.indexOf(tag) < 0 && tags.length < 30) tags.push(tag);
    });

    const media = extractDirectMediaUrls(html, providerContext, pageUrl);
    const linkList: Info["linkList"] = [];
    if (kind === "series") {
      linkList.push({ title: "Episodes", episodesLink: pageUrl });
    } else if (kind === "episode") {
      // Episode pages expose no media URL in their HTML; the player is built by
      // page JavaScript. Route to getStream, which uses a WebView fallback.
      linkList.push({ title: "Episode playback", directLinks: [{ title: "Open episode player", link: pageUrl, type: "series" }] });
    } else {
      const directLinks = media.map((mediaUrl, index) => ({ title: `Direct source ${index + 1}`, link: mediaUrl, type: "movie" as const }));
      linkList.push({ title: "Source page", directLinks: directLinks.length ? directLinks : [{ title: "Open ToonStream page", link: pageUrl, type: "movie" as const }] });
    }

    return {
      title,
      image,
      synopsis,
      imdbId: "",
      type: kind === "movie" ? "movie" : kind === "other" ? "movie" : "series",
      tags,
      cast: [],
      linkList,
      webUrl: pageUrl,
    };
  } catch (_error) {
    return fallback;
  }
};
