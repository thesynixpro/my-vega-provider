import type { ProviderContext, Info } from "../types";
import { clean, absUrl, isHost, readRestSettings, getHtml } from "../wpRest";

const PROVIDER_NAME = "HindiDubAnime";
const DEFAULT_BASE = "https://hindidubanime.com";
const HOST = "hindidubanime.com";

function metaContent($: any, selector: string): string {
  return clean($(selector).first().attr("content"));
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
    synopsis: "HindiDubAnime metadata could not be loaded. Open the source page to check availability.",
    imdbId: "",
    type: "series",
    tags: [],
    cast: [],
    linkList: [],
    webUrl: "",
  };
  if (!providerContext) return fallback;

  const settings = await readRestSettings(providerContext, DEFAULT_BASE, HOST);
  const pageUrl = absUrl(String(link || ""), settings.baseUrl);
  if (!pageUrl || !isHost(pageUrl, HOST)) return fallback;
  fallback.webUrl = pageUrl;

  try {
    const html = await getHtml(providerContext, pageUrl, settings.timeoutMs);
    const $ = providerContext.cheerio.load(html);

    const title =
      metaContent($, "meta[property='og:title']") ||
      clean($("h1").first().text()) ||
      fallback.title;
    const image = absUrl(
      metaContent($, "meta[property='og:image']") ||
        $("[class*='poster'] img, .ki-anime img").first().attr("data-src") ||
        $("[class*='poster'] img, .ki-anime img").first().attr("src"),
      pageUrl,
    );
    const synopsis =
      metaContent($, "meta[name='description']") ||
      clean($("[class*='synopsis'], [class*='description']").first().text()).slice(0, 2000);

    const tags: string[] = [];
    $("a[href*='/genre/']").each((_index: number, element: any) => {
      const value = clean($(element).text());
      if (value && tags.indexOf(value) < 0 && tags.length < 12) tags.push(value);
    });
    const statusText = clean($(".status_show").first().text());
    if (statusText && tags.indexOf(statusText) < 0) tags.push(statusText);

    // Episode lists are embedded on the /anime/ and /watch/ pages, so the
    // episode parser gets the same URL.
    const linkList: Info["linkList"] = [{ title: "Episodes", episodesLink: pageUrl }];

    return {
      title: title,
      image: image,
      poster: image,
      synopsis: synopsis,
      imdbId: "",
      type: "series",
      tags: tags,
      cast: [],
      linkList: linkList,
      webUrl: pageUrl,
    };
  } catch (_error) {
    return fallback;
  }
};
