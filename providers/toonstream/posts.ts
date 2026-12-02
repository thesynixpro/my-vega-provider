import type { ProviderContext, Post } from "../types";
import {
  cleanText,
  safeHttpUrl,
  readWebSession,
  requestHeaders,
  slugToTitle,
} from "../sitePlayback";

const BASE_URL = "https://toonstream.us/";
const SESSION_KEY = "toonstream.webSession";
const FALLBACK_IMAGE = "https://www.google.com/s2/favicons?domain=toonstream.us&sz=128";

function isToonStreamPage(value: string): boolean {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return host === "toonstream.us" || host.endsWith(".toonstream.us");
  } catch (_error) { return false; }
}

function isContentPath(value: string): boolean {
  try {
    const path = new URL(value).pathname.toLowerCase();
    return /^\/(series|episode|episodes|movie|movies)\//.test(path);
  } catch (_error) { return false; }
}

function buildPageUrl(filter: string, page: number): string {
  let url: URL;
  try { url = new URL(filter || "/home", BASE_URL); } catch (_error) { url = new URL("/home", BASE_URL); }
  if (page > 1) {
    if (url.searchParams.has("s")) url.searchParams.set("paged", String(page));
    else url.pathname = url.pathname.replace(/\/+$/, "") + `/page/${page}/`;
  }
  return url.toString();
}

async function fetchHtml(url: string, context: ProviderContext, signal?: AbortSignal): Promise<string> {
  const session = await readWebSession(context, SESSION_KEY);
  const response = await context.axios.get(url, {
    headers: requestHeaders(context, BASE_URL, session),
    signal,
    timeout: 20000,
  });
  return typeof response.data === "string" ? response.data : String(response.data || "");
}

function slugEpisodeLabel(link: string): string {
  try {
    const slug = new URL(link).pathname.split("/").filter(Boolean).pop() || "";
    const match = slug.match(/(?:^|[-_])(\d{1,2})x(\d{1,3})(?:[-_]|$)/i);
    if (match) return `${match[1]}x${match[2]}`;
    const ep = slug.match(/(?:episode|ep)[-_ ]?0*(\d{1,3})/i);
    if (ep) return `Episode ${Number(ep[1])}`;
  } catch (_error) { /* ignore */ }
  return "";
}

function extractCardData(anchor: any, baseUrl: string): { title: string; image: string } {
  let current = anchor;
  let bestTitle = "";
  let bestImage = "";

  for (let depth = 0; depth < 9; depth += 1) {
    if (!current || !current.length) break;
    const heading = cleanText(current.find("h1, h2, h3, h4, h5, .entry-title, .post-title, .title, .tt").first().text());
    const imageNode = current.find("img").first();
    const imageRaw = imageNode.attr("data-src") || imageNode.attr("data-lazy-src") || imageNode.attr("data-original") || imageNode.attr("src") || "";
    if (!bestTitle && heading && !/^(view|watch|play|read more|latest episodes|fresh anime series|anime|movies|series|popular)$/i.test(heading)) bestTitle = heading;
    if (!bestTitle && imageNode.attr("alt")) {
      const alt = cleanText(imageNode.attr("alt"));
      if (alt && !/^(image|thumbnail|poster)$/i.test(alt)) bestTitle = alt;
    }
    if (!bestImage && imageRaw) bestImage = safeHttpUrl(imageRaw, baseUrl);
    if (bestTitle && bestImage) break;
    current = current.parent();
  }
  return { title: bestTitle, image: bestImage || FALLBACK_IMAGE };
}

function parsePosts(html: string, context: ProviderContext, baseUrl: string): Post[] {
  const $ = context.cheerio.load(html);
  const results: Post[] = [];
  const seen: Record<string, boolean> = {};

  const addAnchor = (element: any) => {
    const anchor = $(element);
    const href = safeHttpUrl(anchor.attr("href"), baseUrl);
    if (!href || !isToonStreamPage(href) || !isContentPath(href) || seen[href]) return;

    const card = extractCardData(anchor, baseUrl);
    const anchorTitle = cleanText(anchor.attr("title") || anchor.text());
    const label = slugEpisodeLabel(href);
    let title = card.title || anchorTitle;
    if (!title || /^(view|watch|play|read more)$/i.test(title)) {
      title = slugToTitle(new URL(href).pathname.split("/").filter(Boolean).pop() || "");
    }
    if (label && /^\d{1,2}x\d{1,3}$/.test(label)) title = `${title} · ${label}`;
    if (!title || title.length < 2) return;

    seen[href] = true;
    results.push({ title, link: href, image: card.image });
  };

  // On the live home page the latest-episode tile's click target is a generic
  // "View" anchor, while the title and 1xN badge are siblings in its card.
  $("a[href*='/episode/'], a[href*='/episodes/'], a[href*='/series/'], a[href*='/movie/'], a[href*='/movies/']").each((_index: number, element: any) => addAnchor(element));

  // Fallback for themes that use ordinary WordPress article links.
  if (results.length === 0) {
    $("article, .bs, .bsx, .flw-item, .animepost, .movie-item, .film-item, .item, .post-item, .entry").each((_index: number, element: any) => {
      const card = $(element);
      const anchor = card.find("a[href]").first();
      if (anchor.length) addAnchor(anchor.get(0));
    });
  }

  return results.slice(0, 60);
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
  if (!isToonStreamPage(url)) return [];
  try {
    const html = await fetchHtml(url, providerContext, signal);
    return parsePosts(html, providerContext, url);
  } catch (_error) { return []; }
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
  } catch (_error) { return []; }
};
