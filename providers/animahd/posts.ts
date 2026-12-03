import type { ProviderContext, Post } from "../types";
import { clean, absUrl, isHost, readRestSettings, getJson } from "../wpRest";

const PROVIDER_ID = "animahd";
const DEFAULT_BASE = "https://animahd.com";
const HOST = "animahd.com";

interface RestPost {
  title?: { rendered?: string };
  link?: string;
  excerpt?: { rendered?: string };
  date?: string;
  _embedded?: Record<string, any>;
}

function categoriesOf(post: RestPost): string[] {
  const terms = post && post._embedded ? post._embedded["wp:term"] : undefined;
  if (!Array.isArray(terms)) return [];
  for (let i = 0; i < terms.length; i += 1) {
    if (Array.isArray(terms[i])) {
      return terms[i]
        .map((term: any) => clean(term && term.name))
        .filter((name: string) => Boolean(name));
    }
  }
  return [];
}

function featuredImage(post: RestPost): string {
  const media = post && post._embedded ? post._embedded["wp:featuredmedia"] : undefined;
  if (!Array.isArray(media) || !media[0]) return "";
  const source = media[0].source_url || (media[0].media_details && media[0].media_details.sizes && media[0].media_details.sizes.medium_large ? media[0].media_details.sizes.medium_large.source_url : "");
  return String(source || "");
}

function mapPost(post: RestPost, base: string): Post {
  const categories = categoriesOf(post);
  const tag = categories.slice(0, 3).join(" · ") || clean(post.date).slice(0, 10);
  return {
    title: clean(post.title ? post.title.rendered : ""),
    link: absUrl(post.link, base),
    image: featuredImage(post),
    provider: PROVIDER_ID,
    tag: tag,
  };
}

async function categoryId(context: ProviderContext, base: string, slug: string, timeoutMs: number): Promise<number> {
  try {
    const data = await getJson(
      context,
      base + "/wp-json/wp/v2/categories?slug=" + encodeURIComponent(slug) + "&_fields=id&per_page=1",
      timeoutMs,
    );
    if (Array.isArray(data) && data[0] && Number(data[0].id)) return Number(data[0].id);
  } catch (_error) {
    /* unknown category falls back to the latest listing */
  }
  return 0;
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
  const current = Math.max(1, Math.floor(Number(page) || 1));
  const slug = clean(filter).replace(/^\/+/, "");
  let query = settings.baseUrl + "/wp-json/wp/v2/posts?_embed&per_page=24&page=" + current;
  if (slug && slug !== "latest") {
    const id = await categoryId(providerContext, settings.baseUrl, slug, settings.timeoutMs);
    if (id) query += "&categories=" + id;
  }
  try {
    const data = await getJson(providerContext, query, settings.timeoutMs);
    if (!Array.isArray(data)) return [];
    return data.map((post: RestPost) => mapPost(post, settings.baseUrl)).filter((post) => post.title && post.link);
  } catch (_error) {
    return [];
  }
};

export const getSearchPosts = async function ({
  searchQuery,
  page,
  providerContext,
}: {
  searchQuery: string;
  page: number;
  providerValue: string;
  signal: AbortSignal;
  providerContext: ProviderContext;
}): Promise<Post[]> {
  const query = clean(searchQuery);
  if (!query || !providerContext) return [];
  const settings = await readRestSettings(providerContext, DEFAULT_BASE, HOST);
  const current = Math.max(1, Math.floor(Number(page) || 1));
  const url =
    settings.baseUrl +
    "/wp-json/wp/v2/posts?search=" +
    encodeURIComponent(query) +
    "&_embed&per_page=24&page=" +
    current;
  try {
    const data = await getJson(providerContext, url, settings.timeoutMs);
    if (!Array.isArray(data)) return [];
    return data.map((post: RestPost) => mapPost(post, settings.baseUrl)).filter((post) => post.title && post.link);
  } catch (_error) {
    return [];
  }
};
