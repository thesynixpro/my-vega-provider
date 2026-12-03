import type { ProviderContext, Post } from "../types";
import { clean, absUrl, isHost, readRestSettings, getHtml } from "../wpRest";

const PROVIDER_ID = "animixstream";
const DEFAULT_BASE = "https://animixstream.com";
const HOST = "animixstream.com";

function parseCards(html: string, context: ProviderContext, pageUrl: string): Post[] {
  const $ = context.cheerio.load(html);
  const posts: Post[] = [];
  const seen: Record<string, boolean> = {};

  $("a.card[href]").each((_index: number, element: any) => {
    const node = $(element);
    const href = absUrl(node.attr("href"), pageUrl);
    if (!href || !isHost(href, HOST) || !/\/anime\/[^/?#]+/i.test(href) || seen[href]) return;

    const title = clean(node.find("h4").first().text()) || clean(node.find("img").first().attr("alt"));
    if (!title) return;

    const img = node.find("img.poster, img").first();
    const src = img.attr("data-src") || img.attr("src");
    const image = src && !/^data:/i.test(src) ? absUrl(src, pageUrl) : "";

    const parts: string[] = [];
    const kind = clean(node.find(".mini.t").first().text());
    if (kind) parts.push(kind);
    const rating = clean(node.find(".mini.r").first().text());
    if (rating) parts.push(rating);
    const sub = node.find(".card-sub span").last();
    const subText = clean(sub.text());
    if (subText) parts.push(subText);

    seen[href] = true;
    posts.push({
      title: title,
      link: href,
      image: image,
      provider: PROVIDER_ID,
      tag: parts.join(" · "),
    });
  });

  return posts.slice(0, 60);
}

function withPage(url: string, page: number): string {
  const current = Math.max(1, Math.floor(Number(page) || 1));
  if (current <= 1) return url;
  try {
    const parsed = new URL(url);
    parsed.searchParams.set("page", String(current));
    return parsed.toString();
  } catch (_error) {
    return url;
  }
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
  let url = absUrl(filter && filter !== "/" ? filter : "/browse/trending", settings.baseUrl);
  if (!url || !isHost(url, HOST)) url = settings.baseUrl + "/browse/trending";
  url = withPage(url, page);
  try {
    const html = await getHtml(providerContext, url, settings.timeoutMs);
    return parseCards(html, providerContext, url);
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
  const url = withPage(settings.baseUrl + "/search?q=" + encodeURIComponent(query), page);
  try {
    const html = await getHtml(providerContext, url, settings.timeoutMs);
    return parseCards(html, providerContext, url);
  } catch (_error) {
    return [];
  }
};
