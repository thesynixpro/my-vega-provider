import type { ProviderContext, Info } from "../types";
import { clean, absUrl, isHost, readRestSettings, getJson } from "../wpRest";

const PROVIDER_NAME = "HindiAnime";
const DEFAULT_BASE = "https://www.hindianime.site";
const HOST = "hindianime.site";

interface Item {
  title?: string;
  link?: string;
  id?: string;
  poster?: string;
  backdrop?: string;
  banner?: string;
  overview?: string;
  genres?: string[];
  type?: string;
  year?: string;
  rating?: unknown;
}

function param(url: string, name: string): string {
  try {
    return new URL(url).searchParams.get(name) || "";
  } catch (_error) {
    return "";
  }
}

function findItem(data: any, rawLink: string, title: string): Item | null {
  const sections = ["latestEpisodes", "topAiring", "mostPopular", "completedSeries", "latestMovies", "series", "movies"];
  const wantTitle = clean(title).toLowerCase();
  for (let s = 0; s < sections.length; s += 1) {
    const value = data ? data[sections[s]] : undefined;
    if (!Array.isArray(value)) continue;
    for (let i = 0; i < value.length; i += 1) {
      const item = value[i] as Item;
      const link = String(item.link || "");
      const id = String(item.id || "");
      if (rawLink && (link === rawLink || id === rawLink)) return item;
      if (!rawLink && wantTitle && clean(item.title).toLowerCase() === wantTitle) return item;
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
    const data = await getJson(providerContext, settings.baseUrl + "/api/series.json", settings.timeoutMs);
    const item = findItem(data, rawLink, rawTitle);
    if (!item) return fallback;

    const image = String(item.poster || item.backdrop || item.banner || "");
    const tags: string[] = [];
    (item.genres || []).forEach((genre) => {
      const value = clean(genre);
      if (value && tags.indexOf(value) < 0) tags.push(value);
    });
    if (item.type) tags.push(String(item.type).toUpperCase());
    if (item.year) tags.push(String(item.year));

    return {
      title: clean(item.title) || rawTitle,
      image: image,
      poster: String(item.poster || image),
      synopsis: clean(item.overview).slice(0, 2000),
      imdbId: "",
      type: String(item.type || "").toLowerCase() === "movie" ? "movie" : "series",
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
