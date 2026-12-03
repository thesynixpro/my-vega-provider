import type { ProviderContext, Post } from "../types";
import { clean, absUrl, isHost, readRestSettings, getHtml } from "../wpRest";

const PROVIDER_ID = "hindidubanime";
const DEFAULT_BASE = "https://hindidubanime.com";
const HOST = "hindidubanime.com";

interface Card {
  title: string;
  image: string;
  tag: string;
  href: string;
}

function parseCards(html: string, context: ProviderContext, pageUrl: string, allowWatch: boolean): Post[] {
  const $ = context.cheerio.load(html);
  const map: Record<string, Card> = {};
  const order: string[] = [];

  $("a[href]").each((_index: number, element: any) => {
    const node = $(element);
    const href = absUrl(node.attr("href"), pageUrl);
    if (!href || !isHost(href, HOST)) return;
    const isAnime = /\/anime\/[^/?#]+/i.test(href);
    const isWatch = /\/watch\/[^/?#]+/i.test(href);
    if (!isAnime && !(allowWatch && isWatch)) return;

    if (!map[href]) {
      map[href] = { title: "", image: "", tag: "", href: href };
      order.push(href);
    }
    const entry = map[href];

    if (!entry.title) {
      const en = clean(node.find("[data-en-title]").first().text());
      const nt = clean(node.find("[data-nt-title]").first().text());
      const heading = clean(node.closest("h2, h3").text());
      const value = clean(node.attr("title")) || en || nt || clean(node.text()) || heading;
      if (value && value.length < 200) entry.title = value;
    }

    const scope = node.closest(".kira-anime").length ? node.closest(".kira-anime") : node.parent();
    if (!entry.image) {
      const img = scope.find("img").first().length ? scope.find("img").first() : node.find("img").first();
      const src = img.attr("data-src") || img.attr("src");
      if (src && !/^data:/i.test(src)) {
        const resolved = absUrl(src, pageUrl);
        if (resolved) entry.image = resolved;
      }
    }
    if (!entry.tag && scope.find(".status_show").length) {
      entry.tag = clean(scope.find(".status_show").first().text());
    }
  });

  return order
    .map((href) => map[href])
    .filter((card) => card.title.length > 0)
    .map((card) => ({
      title: card.title,
      link: card.href,
      image: card.image,
      provider: PROVIDER_ID,
      tag: card.tag,
    }));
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
  let url = absUrl(filter && filter !== "/" ? filter : "/homepage/", settings.baseUrl);
  if (!url || !isHost(url, HOST)) url = settings.baseUrl + "/homepage/";
  const current = Math.max(1, Math.floor(Number(page) || 1));
  if (current > 1) {
    try {
      const parsed = new URL(url);
      parsed.pathname = parsed.pathname.replace(/\/?$/, "/") + "page/" + current + "/";
      url = parsed.toString();
    } catch (_error) {
      // Keep the first page URL.
    }
  }
  try {
    const html = await getHtml(providerContext, url, settings.timeoutMs);
    return parseCards(html, providerContext, url, false);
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
  const query = clean(searchQuery);
  if (!query || !providerContext) return [];
  const settings = await readRestSettings(providerContext, DEFAULT_BASE, HOST);
  const url = settings.baseUrl + "/?s=" + encodeURIComponent(query);
  try {
    const html = await getHtml(providerContext, url, settings.timeoutMs);
    return parseCards(html, providerContext, url, true);
  } catch (_error) {
    return [];
  }
};
