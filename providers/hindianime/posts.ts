import type { ProviderContext, Post } from "../types";
import { clean, readRestSettings, getJson } from "../wpRest";

const PROVIDER_ID = "hindianime";
const DEFAULT_BASE = "https://www.hindianime.site";
const HOST = "hindianime.site";

/** Section keys published as arrays by the site's /api/series.json. */
const SECTIONS: string[] = ["latestEpisodes", "topAiring", "mostPopular", "completedSeries", "latestMovies"];

interface Item {
  title?: string;
  link?: string;
  id?: string;
  poster?: string;
  backdrop?: string;
  type?: string;
  year?: string;
  rating?: unknown;
  episodes?: number;
  totalEpisodes?: number;
  status?: string;
}

/**
 * The site stores each title's own link on a third-party host. The provider
 * never follows that host; instead the card points at the site's own detail
 * route and passes the original link through as a query parameter, exactly as
 * the site's SPA does.
 */
export function detailUrl(base: string, item: Item): string {
  const raw = item && (item.link || item.id) ? String(item.link || item.id) : "";
  const title = item && item.title ? String(item.title) : "";
  return (
    base +
    "/detail.html?link=" +
    encodeURIComponent(raw) +
    "&title=" +
    encodeURIComponent(title)
  );
}

function tagOf(item: Item): string {
  const parts: string[] = [];
  if (item.type) parts.push(String(item.type).toUpperCase());
  const episodes = item.episodes || item.totalEpisodes;
  if (episodes) parts.push(episodes + " eps");
  if (item.year) parts.push(String(item.year));
  if (item.status) parts.push(String(item.status));
  return parts.join(" · ");
}

function toPost(base: string, item: Item): Post {
  return {
    title: clean(item.title),
    link: detailUrl(base, item),
    image: String(item.poster || item.backdrop || ""),
    provider: PROVIDER_ID,
    tag: tagOf(item),
  };
}

function collectItems(data: any, key: string): Item[] {
  const value = data ? data[key] : undefined;
  return Array.isArray(value) ? (value as Item[]) : [];
}

function allItems(data: any): Item[] {
  const out: Item[] = [];
  const seen: Record<string, boolean> = {};
  const push = (item: Item) => {
    const id = String(item.link || item.id || item.title || "");
    if (!id || seen[id]) return;
    seen[id] = true;
    out.push(item);
  };
  SECTIONS.forEach((key) => collectItems(data, key).forEach(push));
  collectItems(data, "series").forEach(push);
  collectItems(data, "movies").forEach(push);
  return out;
}

export const getPosts = async function ({
  filter,
  page,
  providerContext,
}: {
  filter: string;
  page: number;
  providerValue: string;
  signal: AbortSignal;
  providerContext: ProviderContext;
}): Promise<Post[]> {
  if (!providerContext) return [];
  const settings = await readRestSettings(providerContext, DEFAULT_BASE, HOST);
  const key = SECTIONS.indexOf(filter) >= 0 ? filter : "latestEpisodes";
  try {
    const data = await getJson(providerContext, settings.baseUrl + "/api/series.json", settings.timeoutMs);
    const items = collectItems(data, key);
    const current = Math.max(1, Math.floor(Number(page) || 1));
    const perPage = 30;
    return items
      .slice((current - 1) * perPage, current * perPage)
      .map((item) => toPost(settings.baseUrl, item))
      .filter((post) => post.title && post.link);
  } catch (_error) {
    return [];
  }
};

export const getSearchPosts = async function ({
  searchQuery,
  providerContext,
}: {
  searchQuery: string;
  page: number;
  providerValue: string;
  signal: AbortSignal;
  providerContext: ProviderContext;
}): Promise<Post[]> {
  const query = clean(searchQuery).toLowerCase();
  if (!query || !providerContext) return [];
  const settings = await readRestSettings(providerContext, DEFAULT_BASE, HOST);
  try {
    const data = await getJson(providerContext, settings.baseUrl + "/api/series.json", settings.timeoutMs);
    return allItems(data)
      .filter((item) => clean(item.title).toLowerCase().indexOf(query) !== -1)
      .slice(0, 60)
      .map((item) => toPost(settings.baseUrl, item))
      .filter((post) => post.title && post.link);
  } catch (_error) {
    return [];
  }
};
