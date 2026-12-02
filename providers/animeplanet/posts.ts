import type { ProviderContext, Post } from "../types";
import {
  PROVIDER_ID,
  absoluteUrl,
  animeSlug,
  cleanText,
  fetchHtml,
  isAnimePlanetHost,
  readSettings,
} from "./common";

function listingUrl(filter: string, page: number, baseUrl: string): string {
  const raw = cleanText(filter) || "all";
  try {
    const url = new URL("/anime/" + raw.replace(/^\/+/, ""), baseUrl);
    if (!isAnimePlanetHost(url.toString())) return "";
    const current = Math.max(1, Math.floor(Number(page) || 1));
    if (current > 1) url.searchParams.set("page", String(current));
    return url.toString();
  } catch (_error) {
    return "";
  }
}

function cardImage(card: any, baseUrl: string): string {
  const node = card.find("img").first();
  const raw =
    node.attr("data-src") ||
    node.attr("data-srcset") ||
    node.attr("srcset") ||
    node.attr("src") ||
    card.attr("data-src") ||
    "";
  const first = String(raw).split(",")[0].trim().split(/\s+/)[0];
  return absoluteUrl(first, baseUrl);
}

export function parsePosts(html: string, context: ProviderContext, pageUrl: string): Post[] {
  const $ = context.cheerio.load(html);
  const posts: Post[] = [];
  const seen: Record<string, boolean> = {};

  const push = (card: any) => {
    const href = absoluteUrl(card.attr("href"), pageUrl);
    if (!href || !animeSlug(href) || seen[href]) return;
    const title = cleanText(card.find("h3.cardName, .cardName, h3").first().text()) || cleanText(card.find("img[alt]").first().attr("alt"));
    if (!title) return;
    seen[href] = true;
    posts.push({
      title: title,
      link: href,
      image: cardImage(card, pageUrl),
      provider: PROVIDER_ID,
      tag: "Metadata only",
    });
  };

  $("a[href^='/anime/']").each((_index: number, element: any) => push($(element)));
  if (!posts.length) $("a[href*='/anime/']").each((_index: number, element: any) => push($(element)));
  return posts.slice(0, 60);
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
  const settings = await readSettings(providerContext);
  const url = listingUrl(filter, page, settings.baseUrl);
  if (!url) return [];
  try {
    const html = await fetchHtml(url, providerContext, settings.timeoutMs, signal);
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
  const settings = await readSettings(providerContext);
  try {
    const url = new URL("/anime/all", settings.baseUrl);
    url.searchParams.set("name", query);
    const current = Math.max(1, Math.floor(Number(page) || 1));
    if (current > 1) url.searchParams.set("page", String(current));
    const html = await fetchHtml(url.toString(), providerContext, settings.timeoutMs, signal);
    return parsePosts(html, providerContext, url.toString());
  } catch (_error) {
    return [];
  }
};
