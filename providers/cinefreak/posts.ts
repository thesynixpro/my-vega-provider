import type { ProviderContext, Post } from "../types";
import { cleanText, safeHttpUrl } from "../sitePlayback";

const BASE_URL = "https://cinefreak.net";

function isCineFreakPage(value: string): boolean {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return host === "cinefreak.net" || host.endsWith(".cinefreak.net");
  } catch (_error) {
    return false;
  }
}

function buildPageUrl(filter: string, page: number): string {
  let url: URL;
  try {
    url = new URL(filter || "/", BASE_URL);
  } catch (_error) {
    url = new URL("/", BASE_URL);
  }
  if (page > 1) {
    if (url.searchParams.has("s")) url.searchParams.set("paged", String(page));
    else url.pathname = url.pathname.replace(/\/+$/, "") + `/page/${page}/`;
  }
  return url.toString();
}

async function fetchHtml(url: string, context: ProviderContext, signal?: AbortSignal): Promise<string> {
  const response = await context.axios.get(url, {
    headers: {
      ...(context.commonHeaders || {}),
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      Referer: BASE_URL + "/",
    },
    signal,
    timeout: 15000,
  });
  return typeof response.data === "string" ? response.data : String(response.data || "");
}

function cardImage(card: any, baseUrl: string): string {
  const node = card.find("img.wp-post-image, .movie-card-image img, img").first();
  const raw =
    node.attr("data-src") ||
    node.attr("data-lazy-src") ||
    node.attr("data-original") ||
    node.attr("src") ||
    "";
  return safeHttpUrl(raw, baseUrl);
}

/** Parse CineFreak's current .movie-card listing markup. */
export function parsePosts(html: string, context: ProviderContext, baseUrl: string): Post[] {
  const $ = context.cheerio.load(html);
  const results: Post[] = [];
  const seen: Record<string, boolean> = {};

  const add = (card: any) => {
    const href = safeHttpUrl(card.attr("href"), baseUrl);
    if (!href || !isCineFreakPage(href) || seen[href]) return;
    let pathname = "";
    try {
      pathname = new URL(href).pathname.toLowerCase();
    } catch (_error) {
      return;
    }
    if (/^\/(category|tag|author|page|wp-|feed|genre|collection|ott|collection)(\/|$)/.test(pathname)) return;
    if (pathname === "/" || pathname === "") return;

    const title =
      cleanText(card.find("h3.movie-card-title, .movie-card-title, h3, h2").first().text()) ||
      cleanText(card.attr("aria-label")) ||
      cleanText(card.find("img[alt]").first().attr("alt"));
    if (!title || title.length < 2) return;

    const tags: string[] = [];
    card.find(".movie-card-format, .quality-badges span").each((_index: number, element: any) => {
      const value = cleanText($(element).text());
      if (value && tags.indexOf(value) < 0 && tags.length < 4) tags.push(value);
    });

    seen[href] = true;
    results.push({ title, link: href, image: cardImage(card, baseUrl), tag: tags.join(" · ") });
  };

  $("a.movie-card, article a.movie-card, .movie-card").each((_index: number, element: any) => {
    const node = $(element);
    add(node.is("a") ? node : node.find("a[href]").first());
  });

  // Fallback for any theme variant that renders plain article/post links.
  if (!results.length) {
    $("main a[href], #content a[href], .site-main a[href]").each((_index: number, element: any) => {
      const anchor = $(element);
      if (anchor.find("img").first().length === 0) return;
      add(anchor);
    });
  }

  return results.slice(0, 48);
}

export const getPosts = async function ({
  filter,
  page,
  signal,
  providerContext,
}: {
  filter: string;
  page: number;
  providerValue: string;
  signal: AbortSignal;
  providerContext: ProviderContext;
}): Promise<Post[]> {
  if (!providerContext) return [];
  const url = buildPageUrl(filter, Math.max(1, Number(page) || 1));
  if (!isCineFreakPage(url)) return [];
  try {
    const html = await fetchHtml(url, providerContext, signal);
    return parsePosts(html, providerContext, url);
  } catch (_error) {
    return [];
  }
};

export const getSearchPosts = async function ({
  searchQuery,
  page,
  signal,
  providerContext,
}: {
  searchQuery: string;
  page: number;
  providerValue: string;
  signal: AbortSignal;
  providerContext: ProviderContext;
}): Promise<Post[]> {
  const query = cleanText(searchQuery);
  if (!query || !providerContext) return [];
  const url = new URL("/", BASE_URL);
  url.searchParams.set("s", query);
  if (page > 1) url.searchParams.set("paged", String(page));
  try {
    const html = await fetchHtml(url.toString(), providerContext, signal);
    return parsePosts(html, providerContext, url.toString());
  } catch (_error) {
    return [];
  }
};
