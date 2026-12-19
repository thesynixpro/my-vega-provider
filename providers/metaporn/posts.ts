import type { Post, ProviderContext } from "../types";
import {
  DEFAULT_BASE_URL,
  absoluteUrl,
  cleanText,
  fetchPage,
  isMetaHost,
  readSettings,
} from "./common";

/** Catalogue filters arrive with or without a leading slash. */
function filterUrl(filter: string, page: number, baseUrl: string): string {
  const raw = cleanText(filter) || "/new";
  let path = raw;
  if (/^https?:\/\//i.test(path)) {
    // An absolute filter is only honoured when it points back at this site.
    try {
      const absolute = new URL(path);
      if (!isMetaHost(absolute.toString())) return "";
      path = absolute.pathname + absolute.search;
    } catch (_error) {
      return "";
    }
  }
  const withSlash = path.charAt(0) === "/" ? path : "/" + path;
  let url: URL;
  try {
    url = new URL(withSlash, baseUrl || DEFAULT_BASE_URL);
  } catch (_error) {
    return "";
  }
  if (!isMetaHost(url.toString())) return "";
  const current = Math.max(1, Math.floor(Number(page) || 1));
  if (current > 1) url.searchParams.set("page", String(current));
  else url.searchParams.delete("page");
  return url.toString();
}

/** One `.card` element: title, poster, source tube and duration. */
function cardToPost($: any, card: any, pageUrl: string): Post | null {
  const anchor = card.find("a.item-link[href*='/out/']").first();
  const href = anchor.attr("href");
  if (!href) return null;
  const link = absoluteUrl(String(href).replace(/&amp;/g, "&"), pageUrl);
  if (!link) return null;

  const title = cleanText(anchor.attr("title") || card.find(".item-title").first().text() || card.find("img").first().attr("alt"));
  if (!title) return null;

  const image = absoluteUrl(
    card.find("img.item-image").first().attr("src") ||
      card.find("img.item-image").first().attr("data-src") ||
      card.find("img").first().attr("src"),
    pageUrl,
  );

  const source = cleanText(card.find("a.item-source").first().text());
  const score = cleanText(card.find(".item-score").first().text());
  const badge = cleanText(card.find(".item-meta-container .badge").first().text());
  // The badge mixes an optional quality label with the duration: "HD 5:15".
  const duration = (badge.match(/\b\d{1,3}:\d{2}(?::\d{2})?\b/) || [""])[0];
  const quality = (badge.match(/\b(4K|HD|SD)\b/i) || [""])[0];

  const tagParts: string[] = [];
  if (source) tagParts.push(source);
  if (score) tagParts.push(score);

  return {
    title: title,
    link: link,
    image: image,
    provider: "metaporn",
    tag: tagParts.length ? tagParts.join(" · ") : undefined,
    cornerTag: duration || (quality ? quality.toUpperCase() : undefined),
  };
}

export function parsePosts(html: string, context: ProviderContext, pageUrl: string): Post[] {
  const $ = context.cheerio.load(html);
  const posts: Post[] = [];
  const seen: Record<string, boolean> = {};
  $(".cards-container .card, .card[data-public-id]").each((_index: number, element: any) => {
    const post = cardToPost($, $(element), pageUrl);
    if (!post || seen[post.link]) return;
    seen[post.link] = true;
    posts.push(post);
  });
  return posts;
}

export const getPosts = async function ({
  filter,
  page,
  signal,
  providerContext,
}: {
  filter: string;
  page: number;
  providerValue?: string;
  signal?: AbortSignal;
  providerContext: ProviderContext;
}): Promise<Post[]> {
  const settings = await readSettings(providerContext);
  const url = filterUrl(filter, page, settings.baseUrl);
  if (!url) return [];
  const result = await fetchPage(url, providerContext, settings, {
    signal: signal,
    referer: settings.baseUrl + "/",
  });
  return parsePosts(result.html, providerContext, result.url || url);
};

export const getSearchPosts = async function ({
  searchQuery,
  page,
  signal,
  providerContext,
}: {
  searchQuery: string;
  page: number;
  providerValue?: string;
  signal?: AbortSignal;
  providerContext: ProviderContext;
}): Promise<Post[]> {
  const settings = await readSettings(providerContext);
  const query = cleanText(searchQuery);
  if (!query) return [];

  const search = new URL("/search", settings.baseUrl || DEFAULT_BASE_URL);
  search.searchParams.set("search_query[query]", query);
  const current = Math.max(1, Math.floor(Number(page) || 1));
  if (current > 1) search.searchParams.set("page", String(current));

  const result = await fetchPage(search.toString(), providerContext, settings, {
    signal: signal,
    referer: settings.baseUrl + "/",
  });
  return parsePosts(result.html, providerContext, result.url || search.toString());
};