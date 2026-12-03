import type { ProviderContext, Post } from "../types";
import { clean, readRestSettings, getJson } from "../wpRest";
import { allItems, isSeries, CatalogItem } from "./sections";

const PROVIDER_ID = "hindianime";
const DEFAULT_BASE = "https://www.hindianime.site";
const HOST = "hindianime.site";
const API_PATH = "/api/catalog.json";

/**
 * The site stores each title's own link on a third-party host. The provider
 * never follows that host; instead the card points at the site's own detail
 * route and passes the original link through as a query parameter, exactly as
 * the site's SPA does (detail.html?v=26&link=...&title=...).
 */
export function detailUrl(base: string, item: CatalogItem): string {
  const raw = item && (item.link || item.id) ? String(item.link || item.id) : "";
  const title = item && item.title ? String(item.title) : "";
  return base + "/detail.html?link=" + encodeURIComponent(raw) + "&title=" + encodeURIComponent(title);
}

function tagOf(item: CatalogItem): string {
  const parts: string[] = [];
  if (item.type) parts.push(String(item.type).toUpperCase());
  if (isSeries(item)) {
    const episodes = Number(item.totalEpisodes) || 0;
    const seasons = Number(item.seasonsCount) || 0;
    if (seasons > 1) parts.push(seasons + " seasons");
    if (episodes) parts.push(episodes + " eps");
  }
  if (item.year) parts.push(String(item.year));
  return parts.join(" · ");
}

function toPost(base: string, item: CatalogItem): Post {
  return {
    title: clean(item.title),
    link: detailUrl(base, item),
    image: String(item.poster || item.backdrop || item.banner || ""),
    provider: PROVIDER_ID,
    tag: tagOf(item),
  };
}

/**
 * Resolve a catalogue filter to the published array it names. An empty value or
 * one the endpoint does not publish (for example a stale filter left in an
 * installed copy) falls back to the full catalogue rather than returning [].
 */
function itemsFor(data: any, filter: string): CatalogItem[] {
  const key = String(filter || "")
    .replace(/^\/+/, "")
    .toLowerCase();
  const source = data || {};
  if (key === "movies" && Array.isArray(source.movies)) return source.movies as CatalogItem[];
  if ((key === "series" || key === "latest") && Array.isArray(source.series)) {
    return source.series as CatalogItem[];
  }
  return allItems(data);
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
  try {
    const data = await getJson(providerContext, settings.baseUrl + API_PATH, settings.timeoutMs);
    const items = itemsFor(data, filter);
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
    const data = await getJson(providerContext, settings.baseUrl + API_PATH, settings.timeoutMs);
    return allItems(data)
      .filter((item) => clean(item.title).toLowerCase().indexOf(query) !== -1)
      .slice(0, 60)
      .map((item) => toPost(settings.baseUrl, item))
      .filter((post) => post.title && post.link);
  } catch (_error) {
    return [];
  }
};
