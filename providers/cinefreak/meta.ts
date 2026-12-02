import type { ProviderContext, Info } from "../types";
import { cleanText, safeHttpUrl, extractDirectMediaUrls } from "../sitePlayback";

const BASE_URL = "https://cinefreak.net";
const DOMAIN = "cinefreak.net";
const FALLBACK_IMAGE = "https://www.google.com/s2/favicons?domain=cinefreak.net&sz=128";

function isSitePage(value: string): boolean {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return host === DOMAIN || host.endsWith("." + DOMAIN);
  } catch (_error) { return false; }
}

async function fetchHtml(url: string, context: ProviderContext): Promise<string> {
  const response = await context.axios.get(url, {
    headers: { ...(context.commonHeaders || {}), Accept: "text/html,application/xhtml+xml,*/*;q=0.8", Referer: BASE_URL + "/" },
    timeout: 20000,
  });
  return typeof response.data === "string" ? response.data : String(response.data || "");
}

export const getMeta = async function ({ link, providerContext }: {
  link: string;
  provider: string;
  providerContext: ProviderContext;
}): Promise<Info> {
  const fallback: Info = {
    title: "CineFreak",
    image: FALLBACK_IMAGE,
    synopsis: "CineFreak metadata could not be loaded. Open the source page to check its current availability.",
    imdbId: "",
    type: "movie",
    tags: [],
    cast: [],
    linkList: [{ title: "Source page", directLinks: [{ title: "Open CineFreak", link: safeHttpUrl(link, BASE_URL) || BASE_URL, type: "movie" }] }],
    webUrl: safeHttpUrl(link, BASE_URL) || BASE_URL,
  };
  const pageUrl = safeHttpUrl(link, BASE_URL);
  if (!providerContext || !pageUrl || !isSitePage(pageUrl)) return fallback;

  try {
    const html = await fetchHtml(pageUrl, providerContext);
    const $ = providerContext.cheerio.load(html);
    const title = cleanText(
      $("h1.entry-title, .entry-title, main h1, h1").first().text() || $("meta[property='og:title']").attr("content") || $("title").text(),
    ).replace(/\s*[|–-]\s*CineFreak.*$/i, "").trim() || fallback.title;
    const image = safeHttpUrl(
      $("meta[property='og:image']").attr("content") || $("meta[name='twitter:image']").attr("content") || $(".wp-post-image, article img, main img").first().attr("src"),
      pageUrl,
    ) || FALLBACK_IMAGE;

    const descriptionParts: string[] = [];
    $(".entry-content p, .post-content p, .description p, .synopsis p, article p, main p").each((_index: number, element: any) => {
      const value = cleanText($(element).text());
      if (value.length > 40 && descriptionParts.length < 4 && !/disclaimer|we do not host|third-party/i.test(value)) descriptionParts.push(value);
    });
    const synopsis = descriptionParts.join(" ").slice(0, 1400) || cleanText($("meta[name='description']").attr("content")) || "";

    const tags: string[] = [];
    $("a[rel='tag'], .cat-links a, .genres a, .genre a").each((_index: number, element: any) => {
      const tag = cleanText($(element).text());
      if (tag && tags.indexOf(tag) < 0 && tags.length < 30) tags.push(tag);
    });

    const pageText = cleanText($("body").text() || html);
    const isSeries = /web[- ]series|series|season\s*\d+|episode\s*\d+/i.test(title + " " + synopsis + " " + pageText.slice(0, 5000));
    const media = extractDirectMediaUrls(html, providerContext, pageUrl);
    const linkList: any[] = [];

    if (media.length) {
      linkList.push({
        title: "Direct playback",
        directLinks: media.map((mediaUrl, index) => ({ title: `Source ${index + 1}`, link: mediaUrl, type: isSeries ? "series" : "movie" })),
      });
    }

    // The live CineFreak article puts episode names in the content area but
    // links "Watch" to cinecloud.top. getEpisodes parses that list separately.
    if (isSeries) linkList.push({ title: "Episodes", episodesLink: pageUrl });
    if (!linkList.length) {
      linkList.push({ title: "Source page", directLinks: [{ title: "Open CineFreak page", link: pageUrl, type: "movie" }] });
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
      webUrl: pageUrl,
    };
  } catch (_error) {
    return fallback;
  }
};
