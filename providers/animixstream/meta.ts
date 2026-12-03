import type { ProviderContext, Info } from "../types";
import { clean, absUrl, isHost, readRestSettings, getHtml } from "../wpRest";

const PROVIDER_NAME = "AnimixStream";
const DEFAULT_BASE = "https://animixstream.com";
const HOST = "animixstream.com";

interface Ld { type?: string; name?: string; description?: string; image?: string; genre?: string[]; }

function readJsonLd($: any): Ld | null {
  let found: Ld | null = null;
  $("script[type='application/ld+json']").each((_index: number, element: any) => {
    if (found) return;
    try {
      const data = JSON.parse($(element).text());
      const type = String((data && data["@type"]) || "");
      if (type === "TVSeries" || type === "Movie") {
        found = {
          type: type,
          name: clean(data.name),
          description: clean(data.description),
          image: String(data.image || ""),
          genre: Array.isArray(data.genre) ? data.genre.map((value: string) => clean(value)) : [],
        };
      }
    } catch (_error) {
      /* ignore malformed JSON-LD blocks */
    }
  });
  return found;
}

/** The watch route for the first episode, derived from the detail page's own id. */
function firstWatchUrl(pageUrl: string): string {
  const match = String(pageUrl).match(/\/anime\/(\d+)/i);
  if (!match) return pageUrl;
  try {
    return new URL("/watch/" + match[1] + "/1", pageUrl).toString();
  } catch (_error) {
    return pageUrl;
  }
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
    synopsis: "AnimixStream metadata could not be loaded. Open the source page to check availability.",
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
    const ld = readJsonLd($);

    const title = clean($("h1").first().text()) || (ld && ld.name) || fallback.title;
    const image =
      absUrl($(".detail-poster img").first().attr("src") || $(".detail-poster img").first().attr("data-src"), pageUrl) ||
      (ld && ld.image) ||
      "";
    const synopsis =
      (ld && ld.description) || clean($("meta[name='description']").attr("content")) || "";

    const tags: string[] = [];
    const push = (value: string) => {
      if (value && tags.indexOf(value) < 0 && tags.length < 20) tags.push(value);
    };
    if (ld && ld.genre) ld.genre.forEach(push);
    $(".genre-chips a.gchip").each((_index: number, element: any) => push(clean($(element).text())));
    $(".meta-pills .pill").each((_index: number, element: any) => push(clean($(element).text())));

    const type = ld && ld.type === "Movie" ? "movie" : "series";
    const rating = clean($(".pill.hot").first().text());

    // A movie has no separate episode list; a series wires its episode parser to
    // the first watch route, which carries the site's own .ep-grid.
    const linkList: Info["linkList"] = type === "series" ? [{ title: "Episodes", episodesLink: firstWatchUrl(pageUrl) }] : [];

    return {
      title: title,
      image: image,
      poster: image,
      synopsis: String(synopsis).slice(0, 2000),
      imdbId: "",
      type: type,
      tags: tags,
      cast: [],
      rating: rating,
      linkList: linkList,
      webUrl: pageUrl,
    };
  } catch (_error) {
    return fallback;
  }
};
