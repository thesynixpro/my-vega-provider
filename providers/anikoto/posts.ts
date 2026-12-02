import type { ProviderContext, Post } from "../types";
import {
  PROVIDER_ID,
  absoluteUrl,
  audioLabels,
  cleanText,
  fetchHtml,
  isAnikotoHost,
  readSettings,
} from "./common";

function listingUrl(filter: string, page: number, baseUrl: string): string {
  let url: URL;
  try {
    url = new URL(filter || "/most-viewed", baseUrl);
  } catch (_error) {
    return "";
  }
  if (!isAnikotoHost(url.toString())) return "";
  const current = Math.max(1, Math.floor(Number(page) || 1));
  if (current > 1) url.searchParams.set("page", String(current));
  else url.searchParams.delete("page");
  return url.toString();
}

export function parsePosts(html: string, context: ProviderContext, pageUrl: string): Post[] {
  const $ = context.cheerio.load(html);
  const posts: Post[] = [];
  const seen: Record<string, boolean> = {};

  const add = (card: any) => {
    const anchor = card.find("a[href*='/watch/']").first();
    if (!anchor.length) return;
    const link = absoluteUrl(anchor.attr("href"), pageUrl);
    if (!link || seen[link]) return;

    const titleNode = card.find(".info a.name, .info a.d-title, a.name.d-title, a.name, a.d-title").first();
    const title = cleanText(
      titleNode.attr("title") || titleNode.text() || card.find("img[alt]").first().attr("alt"),
    );
    if (!title) return;

    const imageNode = card.find("img").first();
    const image = absoluteUrl(
      imageNode.attr("data-src") || imageNode.attr("data-lazy-src") || imageNode.attr("src"),
      pageUrl,
    );

    const kind = cleanText(card.find(".meta .right, .right").first().text());
    const total = cleanText(card.find(".ep-status.total span").first().text());
    const parts: string[] = [];
    if (kind) parts.push(kind);
    if (total) parts.push(total + " eps");
    const labels = audioLabels(card);
    parts.push.apply(parts, labels);

    seen[link] = true;
    posts.push({
      title: title,
      link: link,
      image: image,
      provider: PROVIDER_ID,
      tag: parts.join(" · "),
    });
  };

  $("#list-items .item, .ani.items .item").each((_index: number, element: any) => add($(element)));

  // Mirror/template variants: fall back to the nearest card wrapper of a watch link.
  if (!posts.length) {
    $("a[href*='/watch/']").each((_index: number, element: any) => {
      const anchor = $(element);
      const card = anchor.closest(".item").length ? anchor.closest(".item") : anchor.closest(".inner").length ? anchor.closest(".inner") : anchor.parent();
      add(card.length ? card : anchor.parent());
    });
  }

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
  const target = new URL("/filter", settings.baseUrl);
  target.searchParams.set("keyword", query);
  const current = Math.max(1, Math.floor(Number(page) || 1));
  if (current > 1) target.searchParams.set("page", String(current));
  try {
    const html = await fetchHtml(target.toString(), providerContext, settings.timeoutMs, signal);
    return parsePosts(html, providerContext, target.toString());
  } catch (_error) {
    return [];
  }
};
