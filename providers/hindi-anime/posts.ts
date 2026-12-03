import type { ProviderContext, Post } from "../types";
import { clean, absUrl, isHost, readRestSettings, getHtml } from "../wpRest";

const PROVIDER_ID = "hindi-anime";
const DEFAULT_BASE = "https://hindi-anime.com";
const HOST = "hindi-anime.com";

/**
 * hindi-anime.com is a Next.js App Router site: its listing routes (/latest,
 * /popular, /movies, /genre/<slug>) are server-rendered, so the catalogue can
 * be read straight from the HTML response. The site's own search page is
 * rendered client-side, so getSearchPosts reads the site's sitemap instead.
 *
 * Each card is a single <a> wrapping a poster image and a heading. /latest
 * cards link to /watch/<slug>/ep-N-M, so the canonical /anime/<slug> detail URL
 * is derived from them.
 */
function deriveAnimeLink(href: string, pageUrl: string): string {
  if (/\/anime\/[^/?#]+/i.test(href)) return href;
  const slug = (href.match(/\/watch\/([^/?#]+)/i) || [])[1];
  if (!slug) return "";
  try {
    return new URL("/anime/" + slug, pageUrl).toString();
  } catch (_error) {
    return "";
  }
}

function parseCards(html: string, context: ProviderContext, pageUrl: string): Post[] {
  const $ = context.cheerio.load(html);
  const posts: Post[] = [];
  const seen: Record<string, boolean> = {};

  $("a[href]").each((_index: number, element: any) => {
    const node = $(element);
    const href = absUrl(node.attr("href"), pageUrl);
    if (!href || !isHost(href, HOST)) return;
    if (!/\/anime\/[^/?#]+/i.test(href) && !/\/watch\/[^/?#]+/i.test(href)) return;

    const link = deriveAnimeLink(href, pageUrl);
    if (!link || seen[link]) return;

    const title = clean(
      node.find("h3, h4").first().text() ||
        node.find("p[class*='font-semibold']").first().text() ||
        node.find("p[class*='line-clamp']").first().text(),
    );
    if (!title) return;

    const img = node.find("img").first();
    let image = absUrl(img.attr("src"), pageUrl);
    if (!image) {
      const first = String(img.attr("srcset") || "").split(",")[0].trim().split(/\s+/)[0];
      image = absUrl(first, pageUrl);
    }
    if (!image) image = absUrl(img.attr("data-src"), pageUrl);

    const genreNode = node.find("a[href^='/genre/']").first();
    const tag = genreNode.length ? clean(genreNode.text()) : "";

    seen[link] = true;
    posts.push({ title: title, link: link, image: image, provider: PROVIDER_ID, tag: tag });
  });

  return posts.slice(0, 80);
}

function listingUrl(filter: string, page: number, baseUrl: string): string {
  let url: URL;
  try {
    url = new URL(filter && filter !== "/" ? filter : "/latest", baseUrl);
  } catch (_error) {
    return "";
  }
  if (!isHost(url.toString(), HOST)) return "";
  const current = Math.max(1, Math.floor(Number(page) || 1));
  if (current > 1) url.searchParams.set("page", String(current));
  else url.searchParams.delete("page");
  return url.toString();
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
  const url = listingUrl(filter, page, settings.baseUrl);
  if (!url) return [];
  try {
    const html = await getHtml(providerContext, url, settings.timeoutMs);
    return parseCards(html, providerContext, url);
  } catch (_error) {
    return [];
  }
};

function slugToTitle(value: string): string {
  return decodeURIComponent(String(value || ""))
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (letter: string) => letter.toUpperCase());
}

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
    const xml = await getHtml(providerContext, settings.baseUrl + "/sitemap.xml", settings.timeoutMs);
    const posts: Post[] = [];
    const seen: Record<string, boolean> = {};
    const regex = /\/anime\/([^<\s/?#"']+)/gi;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(xml)) !== null) {
      const slug = match[1];
      if (seen[slug]) continue;
      seen[slug] = true;
      const title = slugToTitle(slug);
      if (title.toLowerCase().indexOf(query) < 0) continue;
      posts.push({ title: title, link: settings.baseUrl + "/anime/" + slug, image: "", provider: PROVIDER_ID, tag: "" });
      if (posts.length >= 60) break;
    }
    return posts;
  } catch (_error) {
    return [];
  }
};
