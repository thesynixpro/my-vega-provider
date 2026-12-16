import type { Info, ProviderContext } from "../types";
import { PROVIDER_NAME, absoluteUrl, cleanText, fetchPage, isDesiHost, readSettings } from "./common";

function infoPairs($: any): Record<string, string> {
  const map: Record<string, string> = {};
  $("dt").each((_index: number, element: any) => {
    const key = cleanText($(element).text()).toLowerCase();
    const value = cleanText($(element).next("dd").first().text());
    if (key && value && !map[key]) map[key] = value;
  });
  return map;
}

function pageTitle($: any): string {
  const heading = $("h1").first();
  const english = cleanText(heading.find("span").first().text());
  if (english) return english;
  const inline = cleanText(heading.text());
  if (inline) return inline;
  const documentTitle = cleanText($("title").text()).replace(/\s*-\s*Desi Dub Anime\s*$/i, "");
  if (documentTitle) return documentTitle;
  return cleanText($("meta[property='og:title']").first().attr("content")).replace(
    /\s*-\s*Desi Dub Anime\s*$/i,
    "",
  );
}

function synopsis($: any): string {
  const overview = cleanText($("section[aria-label='Anime Overview']").first().text());
  if (overview) return overview;
  return cleanText($("meta[name='description']").first().attr("content"));
}

function seasonIds($: any): { label: string; id: string }[] {
  const seasons: { label: string; id: string }[] = [];
  const seen: Record<string, boolean> = {};
  $("#seasonButtonsContainer button").each((_index: number, element: any) => {
    const node = $(element);
    const id = cleanText(node.attr("data-season"));
    if (!id || seen[id]) return;
    seen[id] = true;
    seasons.push({ label: cleanText(node.text()) || "Season " + (seasons.length + 1), id: id });
  });
  if (!seasons.length) {
    const container = $("#seasonContent");
    const id = cleanText(container.attr("data-season"));
    if (id) seasons.push({ label: "Episodes", id: id });
  }
  return seasons;
}

export const getMeta = async function ({
  link,
  providerContext,
}: {
  link: string;
  provider: string;
  providerContext: ProviderContext;
}): Promise<Info> {
  const fallback: Info = {
    title: PROVIDER_NAME,
    image: "",
    synopsis: "DesiDubAnime metadata could not be loaded. Open the source page to check availability.",
    imdbId: "",
    type: "series",
    tags: [],
    cast: [],
    linkList: [],
    webUrl: "",
  };
  if (!providerContext) return fallback;

  const settings = await readSettings(providerContext);
  const pageUrl = absoluteUrl(link, settings.baseUrl);
  if (!pageUrl || !isDesiHost(pageUrl)) return fallback;
  fallback.webUrl = pageUrl;

  try {
    const result = await fetchPage(pageUrl, providerContext, settings);
    if (!result.html) return fallback;
    const $ = providerContext.cheerio.load(result.html);
    const sourceUrl = result.url || pageUrl;

    const title = pageTitle($) || fallback.title;
    const poster = $(".anime-main-image").first();
    const posterSrc = poster.attr("data-src") || poster.attr("src") || "";
    const image = /^data:/i.test(posterSrc)
      ? ""
      : absoluteUrl(posterSrc, sourceUrl) || absoluteUrl($("meta[property='og:image']").first().attr("content"), sourceUrl);

    const pairs = infoPairs($);
    const type = /movie/i.test(pairs.type || "") ? "movie" : "series";

    const tags: string[] = [];
    $("dt").each((_index: number, element: any) => {
      if (cleanText($(element).text()).toLowerCase() !== "genres") return;
      $(element)
        .next("dd")
        .find("a")
        .each((_i: number, anchor: any) => {
          const value = cleanText($(anchor).text());
          if (value && tags.indexOf(value) < 0 && tags.length < 12) tags.push(value);
        });
    });

    const ratingElement = $(".lucide-star").first().parent();
    const rating = cleanText(ratingElement.length ? ratingElement.text() : "");

    const seasons = seasonIds($);
    const watchLink = absoluteUrl(
      $("a[href*='/watch/']").first().attr("href") || "",
      sourceUrl,
    );

    const linkList: Info["linkList"] = [];
    if (type === "movie") {
      if (watchLink) {
        linkList.push({
          title: title,
          quality: "HD",
          directLinks: [{ title: title, link: watchLink, type: "movie" }],
        });
      } else if (seasons.length) {
        linkList.push({
          title: seasons[0].label,
          episodesLink: settings.baseUrl + "/?season=" + seasons[0].id,
        });
      }
    } else if (seasons.length) {
      seasons.forEach((season) => {
        linkList.push({
          title: season.label,
          episodesLink: settings.baseUrl + "/?season=" + season.id,
        });
      });
    } else {
      linkList.push({ title: "Episodes", episodesLink: sourceUrl });
    }

    return {
      title: title,
      image: image,
      poster: image,
      synopsis: synopsis($) || fallback.synopsis,
      imdbId: "",
      type: type,
      tags: tags,
      cast: [],
      rating: rating,
      linkList: linkList,
      webUrl: sourceUrl,
    };
  } catch (_error) {
    return fallback;
  }
};
