import type { Info, ProviderContext } from "../types";
import {
  DEFAULT_BASE_URL,
  absoluteUrl,
  animeIdFromHtml,
  cleanText,
  episodeUrl,
  fetchHtml,
  isAnimeSaltHost,
  readSettings,
  seriesUrl,
} from "./common";

/** Metadata rows on the detail block, keyed by their own label. */
function metaRows($: any): Record<string, string> {
  const rows: Record<string, string> = {};
  $(".block_area-detail .meta .item, .anime-detail .meta .item").each((_index: number, element: any) => {
    const label = cleanText($(element).find(".item-title").text()).replace(/:$/, "").toLowerCase();
    if (!label) return;
    rows[label] = cleanText($(element).find(".item-content").text());
  });
  return rows;
}

export const getMeta = async function ({
  link,
  providerContext,
  signal,
}: {
  link: string;
  providerValue?: string;
  signal?: AbortSignal;
  providerContext: ProviderContext;
}): Promise<Info> {
  const settings = await readSettings(providerContext);
  const pageUrl = seriesUrl(link, settings.baseUrl || DEFAULT_BASE_URL);
  if (!pageUrl || !isAnimeSaltHost(pageUrl)) {
    return {
      title: "",
      image: "",
      synopsis: "",
      imdbId: "",
      type: "movie",
      linkList: [],
    };
  }

  const html = await fetchHtml(pageUrl, providerContext, settings.timeoutMs, signal);
  const $ = providerContext.cheerio.load(html);
  const rows = metaRows($);

  const title = cleanText(
    $(".block_area-detail .film-name").first().text() ||
      $(".anime-detail .film-name").first().text() ||
      $("title").text().replace(/\s*[-|]\s*AnimeSalt.*$/i, ""),
  );
  const image = absoluteUrl(
    $(".anime-poster img.film-poster-img").first().attr("src") ||
      $(".anime-poster img").first().attr("data-src") ||
      "",
    pageUrl,
  );
  const synopsis = cleanText(
    $(".film-description .shorting").first().text() || $(".film-description").first().text(),
  ).slice(0, 2000);

  const genres: string[] = [];
  $(".block_area-detail .item-content a[href*='/genre/'], .anime-detail .item-content a[href*='/genre/']").each(
    (_index: number, element: any) => {
      const name = cleanText($(element).text());
      if (name && genres.indexOf(name) < 0) genres.push(name);
    },
  );

  const siteType = cleanText(rows["type"] || "").toUpperCase();
  const isMovie = /MOVIE/i.test(siteType);
  const animeId = animeIdFromHtml(html);
  const quality = cleanText(rows["quality"] || "") || "HD";

  const tags = genres.slice();
  const year = cleanText(rows["year"] || "");
  if (year && !/^unknown$/i.test(year) && tags.indexOf(year) < 0) tags.push(year);
  const status = cleanText(rows["status"] || "");
  if (status && tags.indexOf(status) < 0) tags.push(status);

  const rating = cleanText(rows["scores"] || rows["score"] || "");
  const studio = cleanText(rows["studios"] || rows["studio"] || "");

  return {
    title: title,
    image: image,
    poster: image,
    synopsis: synopsis,
    imdbId: "",
    type: isMovie ? "movie" : "series",
    tags: tags,
    rating: /^\d+(\.\d+)?$/.test(rating) ? rating : undefined,
    cast: studio ? [studio] : [],
    linkList: isMovie
      ? [
          {
            title: "Movie",
            quality: quality,
            directLinks: [
              {
                title: title || "Movie",
                link: episodeUrl(pageUrl, 1),
                type: "movie" as const,
                description: animeId ? "Movie / single file" : undefined,
              },
            ],
          },
        ]
      : [{ title: "Episodes", episodesLink: pageUrl }],
    webUrl: pageUrl,
  };
};