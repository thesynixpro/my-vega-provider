import type { ProviderContext, Info } from "../types";
import { clean, absUrl, isHost, readRestSettings, getJson } from "../wpRest";
import { allItems, isSeries, CatalogItem } from "./sections";

const PROVIDER_NAME = "HindiAnime";
const DEFAULT_BASE = "https://www.hindianime.site";
const HOST = "hindianime.site";
const API_PATH = "/api/catalog.json";

function param(url: string, name: string): string {
  try {
    return new URL(url).searchParams.get(name) || "";
  } catch (_error) {
    return "";
  }
}

/**
 * Locate the catalogue entry a detail route points at. The card put the item's
 * own third-party link in `?link=` and its title in `?title=`; the id is used as
 * a secondary key because a few entries ship without a third-party link.
 */
function findItem(data: any, rawLink: string, rawTitle: string): CatalogItem | null {
  const wanted = [
    decodeURIComponent(String(rawLink || "")),
    decodeURIComponent(String(rawTitle || "")),
  ].filter((value, index, list) => Boolean(value) && list.indexOf(value) === index);
  if (!wanted.length) return null;

  const items = allItems(data);
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    const keys = [String(item.link || ""), String(item.id || ""), clean(item.title)];
    for (let k = 0; k < keys.length; k += 1) {
      const key = keys[k];
      if (!key) continue;
      for (let w = 0; w < wanted.length; w += 1) {
        if (key === wanted[w] || decodeURIComponent(key) === wanted[w]) return item;
      }
    }
  }
  return null;
}

export const getMeta = async function ({
  link,
  providerContext,
}: {
  link: string;
  provider: string;
  providerContext: ProviderContext;
}): Promise<Info> {
  // The detail route carries the title even before the JSON lookup succeeds.
  const rawTitle = clean(param(String(link || ""), "title")) || PROVIDER_NAME;
  const fallback: Info = {
    title: rawTitle,
    image: "",
    synopsis: "HindiAnime metadata could not be loaded. Open the source page to check availability.",
    imdbId: "",
    type: "series",
    tags: [],
    cast: [],
    // Metadata only: the playable file lives on a third-party host that this
    // adapter does not follow, so there is no Play action.
    linkList: [],
    webUrl: "",
  };

  if (!providerContext) return fallback;
  const settings = await readRestSettings(providerContext, DEFAULT_BASE, HOST);
  const pageUrl = absUrl(String(link || ""), settings.baseUrl);
  if (!pageUrl || !isHost(pageUrl, HOST)) return fallback;
  fallback.webUrl = pageUrl;

  const rawLink = param(pageUrl, "link");
  try {
    const data = await getJson(providerContext, settings.baseUrl + API_PATH, settings.timeoutMs);
    const item = findItem(data, rawLink, rawTitle);
    if (!item) return fallback;

    const image = String(item.poster || item.backdrop || item.banner || "");
    const tags: string[] = [];
    (item.genres || []).forEach((genre) => {
      const value = clean(genre);
      if (value && tags.indexOf(value) < 0) tags.push(value);
    });
    if (item.type) tags.push(String(item.type).toUpperCase());
    if (isSeries(item)) {
      const seasons = Number(item.seasonsCount) || 0;
      const episodes = Number(item.totalEpisodes) || 0;
      if (seasons > 1) tags.push(seasons + " seasons");
      if (episodes) tags.push(episodes + " eps");
    }
    if (item.year) tags.push(String(item.year));

    return {
      title: clean(item.title) || rawTitle,
      image: image,
      poster: String(item.poster || image),
      synopsis: clean(item.overview).slice(0, 2000),
      imdbId: "",
      type: isSeries(item) ? "series" : "movie",
      tags: tags,
      cast: [],
      rating: item.rating ? String(item.rating) : "",
      linkList: [],
      webUrl: pageUrl,
    };
  } catch (_error) {
    return fallback;
  }
};
