import type { ProviderContext, Info } from "../types";
import { clean, absUrl, isHost, readRestSettings, getHtml } from "../wpRest";

const DEFAULT_BASE = "https://hindi-anime.com";
const HOST = "hindi-anime.com";

/** Drop the site's "Hindi Dubbed | Hindi Anime" title decoration. */
function stripSuffix(value: string): string {
  return clean(value)
    .replace(/\s*[|\u2013\u2014-]\s*Hindi Anime\s*$/i, "")
    .replace(/\s+Hindi Dubbed\s*$/i, "")
    .trim();
}

export const getMeta = async function ({
  link,
  providerContext,
}: {
  link: string;
  provider: string;
  providerContext: ProviderContext;
}): Promise<Info> {
  const settings = await readRestSettings(providerContext, DEFAULT_BASE, HOST);
  const pageUrl = absUrl(link, settings.baseUrl);
  const fallback: Info = {
    title: "Hindi Anime",
    image: "",
    synopsis: "Hindi Anime metadata could not be loaded. Open the source page to check its current availability.",
    imdbId: "",
    type: "series",
    tags: [],
    cast: [],
    linkList: pageUrl
      ? [{ title: "Source page", directLinks: [{ title: "Open Hindi Anime", link: pageUrl, type: "series" }] }]
      : [],
    webUrl: pageUrl || settings.baseUrl,
  };
  if (!providerContext || !pageUrl || !isHost(pageUrl, HOST)) return fallback;

  try {
    const html = await getHtml(providerContext, pageUrl, settings.timeoutMs);
    const $ = providerContext.cheerio.load(html);
    const metaContent = (selector: string): string => clean($(selector).attr("content") || "");

    // The detail page is server-rendered, so its Open Graph tags carry the full
    // title, poster and synopsis on a plain fetch (no browser needed).
    const title = stripSuffix(
      metaContent("meta[property='og:title']") || clean($("title").first().text()) || "Hindi Anime",
    );
    const image = absUrl(metaContent("meta[property='og:image']"), pageUrl);
    const synopsis = metaContent("meta[property='og:description']") || metaContent("meta[name='description']");
    const ogType = metaContent("meta[property='og:type']");

    // Genres render as body links (the footer repeats some - skip those).
    const tags: string[] = [];
    $("a[href^='/genre/']").each((_index: number, element: any) => {
      const node = $(element);
      if (node.closest("footer").length) return;
      const value = clean(node.text());
      if (value && tags.indexOf(value) < 0) tags.push(value);
    });

    const ratingMatch = String(html).match(/\\?"rating\\?":\s*([0-9.]+)/);
    const rating = ratingMatch ? ratingMatch[1] : "";

    // A series detail page server-renders its episode links; a movie does not.
    let episodeAnchors = 0;
    $("a[href]").each((_index: number, element: any) => {
      const href = absUrl($(element).attr("href"), pageUrl);
      if (href && /\/watch\/[^/?#]+\/ep-?\d+/i.test(href)) episodeAnchors += 1;
    });
    const isMovie = /movie/i.test(ogType) || episodeAnchors === 0;

    const linkList: Info["linkList"] = episodeAnchors
      ? [{ title: "Episodes", episodesLink: pageUrl }]
      : [
          {
            title: isMovie ? "Movie" : "Watch",
            directLinks: [{ title: title, link: pageUrl, type: isMovie ? "movie" : "series" }],
          },
        ];

    const info: Info = {
      title: title,
      image: image,
      poster: image,
      synopsis: synopsis,
      imdbId: "",
      type: isMovie ? "movie" : "series",
      tags: tags,
      cast: [],
      linkList: linkList,
      webUrl: pageUrl,
    };
    if (rating) info.rating = rating;
    return info;
  } catch (_error) {
    return fallback;
  }
};
