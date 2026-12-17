import type { Post, ProviderContext } from "../types";
import {
  DEFAULT_BASE_URL,
  absoluteUrl,
  audioLabels,
  cleanText,
  fetchHtml,
  fetchJson,
  isAnimeSaltHost,
  readSettings,
  seriesUrl,
} from "./common";

/** Catalog filters arrive with or without a leading slash. */
function filterUrl(filter: string, page: number, baseUrl: string): string {
  const raw = cleanText(filter) || "/latest-updated";
  const withSlash = raw.charAt(0) === "/" ? raw : "/" + raw;
  let url: URL;
  try {
    url = new URL(withSlash, baseUrl || DEFAULT_BASE_URL);
  } catch (_error) {
    return "";
  }
  if (!isAnimeSaltHost(url.toString())) return "";
  const current = Math.max(1, Math.floor(Number(page) || 1));
  if (current > 1) url.searchParams.set("page", String(current));
  else url.searchParams.delete("page");
  return url.toString();
}

/** Episode links on the cards point at the newest episode; metadata needs the series page. */
export function parsePosts(html: string, context: ProviderContext, pageUrl: string): Post[] {
  const $ = context.cheerio.load(html);
  const posts: Post[] = [];
  const seen: Record<string, boolean> = {};

  const add = (anchorHref: string, titleNode: any, card: any) => {
    const link = seriesUrl(anchorHref, pageUrl);
    if (!link || seen[link]) return;
    if (!/\/watch\/[^/]+/i.test(new URL(link).pathname)) return;

    const title = cleanText(
      (titleNode && (titleNode.attr("title") || titleNode.text())) ||
        card.find("img[alt]").first().attr("alt") ||
        "",
    );
    if (!title) return;

    const imageNode = card.find("img").first();
    const image = absoluteUrl(
      imageNode.attr("data-src") || imageNode.attr("src") || imageNode.attr("data-lazy-src"),
      pageUrl,
    );

    const ticks: string[] = [];
    card.find(".tick-item").each((_index: number, element: any) => {
      ticks.push(cleanText($(element).text()));
    });
    const labels = audioLabels(ticks);
    if (/\bHD\b/i.test(ticks.join(" ")) && labels.indexOf("HD") < 0) labels.unshift("HD");
    const episodeCount = ticks.filter((value) => /^ep\b/i.test(value)).join(" ");

    seen[link] = true;
    posts.push({
      title: title,
      link: link,
      image: image,
      provider: "animesalt",
      tag: labels.length ? labels.join(" · ") : undefined,
      cornerTag: episodeCount || undefined,
    });
  };

  // Listing grids (home, /latest-updated, /type/*, /genre/*, /filter).
  $(".flw-item").each((_index: number, element: any) => {
    const card = $(element);
    const anchor = card.find("h3.film-name a").first().length
      ? card.find("h3.film-name a").first()
      : card.find("a.film-poster-ahref").first();
    add(anchor.attr("href") || "", card.find("h3.film-name a").first(), card);
  });

  // A-Z and "not yet aired" lists use plain <li> rows instead of .flw-item
  // cards. Only used when the page has no grid, so sidebar lists on grid pages
  // cannot leak into the catalogue.
  if (!$(".flw-item").length) {
    $("li .film-detail .film-name a[href*='/watch/']").each((_index: number, element: any) => {
      const anchor = $(element);
      const card = anchor.closest("li");
      add(anchor.attr("href") || "", anchor, card.length ? card : anchor.closest(".film-detail"));
    });
  }

  // Search-suggestion markup: <a class="nav-item"> with .srp-detail.
  $("a.nav-item[href*='/watch/']").each((_index: number, element: any) => {
    const anchor = $(element);
    add(anchor.attr("href") || "", anchor.find("h3.film-name").first(), anchor);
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
  const html = await fetchHtml(url, providerContext, settings.timeoutMs, signal);
  return parsePosts(html, providerContext, url);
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

  const search = new URL("/filter", settings.baseUrl || DEFAULT_BASE_URL);
  search.searchParams.set("keyword", query);
  const current = Math.max(1, Math.floor(Number(page) || 1));
  if (current > 1) search.searchParams.set("page", String(current));

  const html = await fetchHtml(search.toString(), providerContext, settings.timeoutMs, signal);
  const posts = parsePosts(html, providerContext, search.toString());
  if (posts.length) return posts;

  // The filter page can come back empty for very new or oddly named titles;
  // the site's own search suggestions still index them.
  const suggest = new URL("/ajax/anime/search", settings.baseUrl || DEFAULT_BASE_URL);
  suggest.searchParams.set("keyword", query);
  const payload = await fetchJson(
    suggest.toString(),
    search.toString(),
    providerContext,
    settings.timeoutMs,
    signal,
  );
  const fragment = payload && typeof payload.html === "string" ? payload.html : "";
  return fragment ? parsePosts(fragment, providerContext, search.toString()) : [];
};