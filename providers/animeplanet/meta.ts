import type { ProviderContext, Info } from "../types";
import {
  PROVIDER_NAME,
  absoluteUrl,
  animeSlug,
  cleanText,
  fetchHtml,
  isAnimePlanetHost,
  readSettings,
} from "./common";

function tooltipValue(html: string, label: string): string {
  const pattern = new RegExp("<li[^>]*>" + label + "</li>\\s*([^<]{1,80})", "i");
  const match = html.match(pattern);
  return match ? cleanText(match[1]) : "";
}

export const getMeta = async function ({
  link,
  providerContext,
}: {
  link: string;
  provider: string;
  providerContext: ProviderContext;
}): Promise<Info> {
  const settings = await readSettings(providerContext);
  const pageUrl = absoluteUrl(link, settings.baseUrl);
  // Anime-Planet has no playable stream, so `linkList` stays empty and the app
  // shows no Play action. The source page is reachable through `webUrl`, which
  // the Info screen wires to its "Web" button.
  const fallback: Info = {
    title: PROVIDER_NAME,
    image: "",
    synopsis: "Anime-Planet metadata could not be loaded. Open the source page to check availability.",
    imdbId: "",
    type: "series",
    tags: ["Metadata only"],
    cast: [],
    linkList: [],
    webUrl: pageUrl || settings.baseUrl,
  };
  if (!providerContext || !pageUrl || !isAnimePlanetHost(pageUrl) || !animeSlug(pageUrl)) return fallback;

  try {
    const html = await fetchHtml(pageUrl, providerContext, settings.timeoutMs);
    const $ = providerContext.cheerio.load(html);

    const title =
      cleanText($("h1[itemprop='name']").first().text()) ||
      cleanText($("meta[property='og:title']").attr("content") || "") ||
      fallback.title;

    const aka = cleanText($("h2.aka").first().text()).replace(/^\s*(alt(ernative)? titles?|aka)\s*:?\s*/i, "");

    const image = absoluteUrl($("meta[property='og:image']").attr("content"), pageUrl);

    const paragraphs: string[] = [];
    $("div.synopsis p, .synopsis p, section#synopsis p, p").each((_index: number, element: any) => {
      const value = cleanText($(element).text());
      if (value.length > 60 && paragraphs.length < 3 && paragraphs.indexOf(value) < 0) paragraphs.push(value);
    });
    const synopsis = paragraphs.join("\n\n").slice(0, 2000) || cleanText($("meta[name='description']").attr("content") || "");

    const tags: string[] = ["Metadata only"];
    $("div.tags a, .tags a, ul.tagList a").each((_index: number, element: any) => {
      const tag = cleanText($(element).text());
      if (tag && tags.indexOf(tag) < 0 && tags.length < 20) tags.push(tag);
    });

    const cast: string[] = [];
    $("meta[property='video:actor']").each((_index: number, element: any) => {
      const actor = cleanText($(element).attr("content"));
      if (actor && cast.indexOf(actor) < 0 && cast.length < 12) cast.push(actor);
    });

    const year = tooltipValue(html, "iconYear") || cleanText($("div.iconYear, span.iconYear").first().text());
    const rating = cleanText($("div.ttRating, .ttRating").first().text());

    return {
      title: title,
      image: image,
      poster: image,
      synopsis: aka ? synopsis + (synopsis ? "\n\n" : "") + "Alternative titles: " + aka : synopsis,
      imdbId: "",
      type: "series",
      tags: year ? tags.concat([year]) : tags,
      cast: cast,
      rating: rating,
      // Metadata only: no seasons/episodes and therefore no Play action. The
      // page is opened through `webUrl` instead.
      linkList: [],
      webUrl: pageUrl,
    };
  } catch (_error) {
    return fallback;
  }
};
