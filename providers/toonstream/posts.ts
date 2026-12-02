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

function isToonStreamPage(value: string): boolean {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return host === "toonstream.us" || host.endsWith(".toonstream.us");
  } catch (_error) {
    return false;
  }
}

function isContentPath(value: string): boolean {
  try {
    const path = new URL(value).pathname.toLowerCase();
    return /^\/(series|episode|episodes|movie|movies)\//.test(path);
  } catch (_error) {
    return false;
  }
}

function buildPageUrl(filter: string, page: number): string {
  let url: URL;
  try {
    url = new URL(filter || "/home", BASE_URL);
  } catch (_error) {
    url = new URL("/home", BASE_URL);
  }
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

export function parsePosts(html: string, context: ProviderContext, baseUrl: string): Post[] {
  const $ = context.cheerio.load(html);
  const results: Post[] = [];
  const seen: Record<string, boolean> = {};

  const add = (card: any) => {
    const anchor = card.find("a.lnk-blk[href], a[href]").first();
    if (!anchor.length) return;
    const href = safeHttpUrl(anchor.attr("href"), baseUrl);
    if (!href || !isToonStreamPage(href) || !isContentPath(href) || seen[href]) return;

    let title = cleanText(card.find("h2.entry-title, h1.entry-title, .entry-title, h3, h4, h5").first().text());
    if (!title) title = cleanText(card.find("img[alt]").first().attr("alt"));
    if (!title) {
      const slug = new URL(href).pathname.split("/").filter(Boolean).pop() || "";
      title = slugToTitle(slug.replace(/-\d+x\d+$/, ""));
    }
    if (!title || title.length < 2) return;

    const imageNode = card.find("div.post-thumbnail img, .post-thumbnail2 img, figure img, img").first();
    const image = safeHttpUrl(
      imageNode.attr("data-src") || imageNode.attr("data-lazy-src") || imageNode.attr("src"),
      baseUrl,
    );

    seen[href] = true;
    results.push({ title, link: href, image });
  };

  $("article.post, .post.dfx, article").each((_index: number, element: any) => add($(element)));

  // Fallback for a template that drops the article wrapper.
  if (!results.length) {
    $("a.lnk-blk[href]").each((_index: number, element: any) => add($(element).closest("article, .post").length ? $(element).closest("article, .post") : $(element).parent()));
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
