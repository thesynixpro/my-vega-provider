import type { Post, ProviderContext } from "../types";
import {
  PROVIDER_ID,
  absoluteUrl,
  cleanText,
  fetchPage,
  getSearchNonce,
  isDesiHost,
  postForm,
  readSettings,
} from "./common";

interface OrderedFilter {
  orderby: string;
  extra: Record<string, string>;
}

/** Feeds that only exist behind the theme's advanced-search endpoint. */
const ORDERED_FILTERS: Record<string, OrderedFilter> = {
  popular: { orderby: "popular", extra: {} },
  updated: { orderby: "updated", extra: {} },
  date: { orderby: "date", extra: {} },
  movies: { orderby: "date", extra: { "type[]": "movie" } },
};

function cardTitle(article: any, $: any): string {
  const heading = article.find("h3 a").first();
  const english = cleanText(heading.find("span").first().text());
  if (english) return english;
  const titled = cleanText(heading.attr("title"));
  if (titled) return titled;
  const inline = cleanText(heading.text());
  if (inline) return inline;
  return cleanText(article.find("h3").first().text());
}

function animeLink(article: any, $: any, pageUrl: string): string {
  const onclick = article
    .find("[onclick]")
    .toArray()
    .map((node: any) => String($(node).attr("onclick") || ""))
    .join(" ");
  const match = onclick.match(/\/anime\/[^'"\s)]+\//i);
  if (match) {
    const url = absoluteUrl(match[0], pageUrl);
    if (url) return url;
  }
  const anchor = absoluteUrl(article.find("a[href*='/anime/']").first().attr("href"), pageUrl);
  if (anchor) return anchor;

  const watch = absoluteUrl(article.find("a[href*='/watch/']").first().attr("href"), pageUrl);
  const derived = watch.match(/^(https?:\/\/[^/]+)\/watch\/(.+?)-episode-[^/]+\/?$/i);
  return derived ? derived[1] + "/anime/" + derived[2] + "/" : "";
}

function cardTag(article: any, $: any): string {
  const labels = article
    .find("span")
    .toArray()
    .map((node: any) => cleanText($(node).text()))
    .filter((text: string) => text.length > 0 && text.length < 24);
  for (let i = 0; i < labels.length; i += 1) {
    if (/(?:hindi|tamil|telugu|english|japanese)\s+dub/i.test(labels[i])) return labels[i];
  }
  for (let i = 0; i < labels.length; i += 1) {
    if (/^(?:completed|airing|upcoming|on hold)$/i.test(labels[i])) return labels[i];
  }
  return "";
}

/** Parse the article cards used by archives and advanced-search responses. */
export function parseCards(html: string, context: ProviderContext, pageUrl: string): Post[] {
  const $ = context.cheerio.load(html);
  const posts: Post[] = [];
  const seen: Record<string, boolean> = {};

  $("article").each((_index: number, element: any) => {
    const article = $(element);
    const link = animeLink(article, $, pageUrl);
    if (!link || seen[link]) return;
    const title = cardTitle(article, $);
    if (!title) return;

    const image = article.find("img").first();
    const src = image.attr("data-src") || image.attr("src") || "";
    const imageUrl = /^data:/i.test(src) ? "" : absoluteUrl(src, pageUrl);

    seen[link] = true;
    posts.push({
      title: title,
      link: link,
      image: imageUrl,
      provider: PROVIDER_ID,
      tag: cardTag(article, $),
    });
  });

  return posts;
}

/** Parse the quick-search markup returned by `/wp-json/kiranime/v1/anime/search`. */
function parseQuickSearch(html: string, context: ProviderContext, pageUrl: string): Post[] {
  const $ = context.cheerio.load(html);
  const posts: Post[] = [];
  const seen: Record<string, boolean> = {};

  $("a[href*='/anime/']").each((_index: number, element: any) => {
    const node = $(element);
    const link = absoluteUrl(node.attr("href"), pageUrl);
    if (!link || seen[link] || !isDesiHost(link)) return;
    const image = node.find("img").first();
    const src = image.attr("data-src") || image.attr("src") || "";
    const title =
      cleanText(node.find("h3 span").first().text()) ||
      cleanText(node.find("h3").first().text()) ||
      cleanText(image.attr("alt")) ||
      cleanText(node.attr("title"));
    if (!title) return;
    seen[link] = true;
    posts.push({
      title: title,
      link: link,
      image: /^data:/i.test(src) ? "" : absoluteUrl(src, pageUrl),
      provider: PROVIDER_ID,
    });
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
  providerValue: string;
  signal: AbortSignal;
  providerContext: ProviderContext;
}): Promise<Post[]> {
  if (!providerContext) return [];
  const settings = await readSettings(providerContext);
  const current = Math.max(1, Math.floor(Number(page) || 1));
  const key = cleanText(filter || "/").replace(/^\/+|\/+$/g, "").toLowerCase();

  const ordered = ORDERED_FILTERS[key];
  if (ordered) {
    let nonce = await getSearchNonce(providerContext, settings, false);
    if (!nonce) return [];
    const fields: Record<string, string> = {
      action: "advanced_search",
      nonce: nonce,
      orderby: ordered.orderby,
      order: "DESC",
      page: String(current),
    };
    Object.keys(ordered.extra).forEach((name) => {
      fields[name] = ordered.extra[name];
    });
    let payload = await postForm(
      settings.baseUrl + "/wp-admin/admin-ajax.php",
      fields,
      providerContext,
      settings,
      settings.baseUrl + "/search/",
    );
    if (!payload || !payload.success) {
      nonce = await getSearchNonce(providerContext, settings, true);
      if (!nonce) return [];
      fields.nonce = nonce;
      payload = await postForm(
        settings.baseUrl + "/wp-admin/admin-ajax.php",
        fields,
        providerContext,
        settings,
        settings.baseUrl + "/search/",
      );
    }
    if (!payload || !payload.success || !payload.data) return [];
    const html = String(payload.data.html || "");
    return html ? parseCards(html, providerContext, settings.baseUrl + "/search/") : [];
  }

  let pageUrl = absoluteUrl(filter, settings.baseUrl) || settings.baseUrl;
  if (!isDesiHost(pageUrl)) pageUrl = settings.baseUrl + "/";
  if (current > 1) {
    try {
      const url = new URL(pageUrl);
      url.pathname = url.pathname.replace(/\/+$/, "") + "/page/" + current + "/";
      pageUrl = url.toString();
    } catch (_error) {
      // Keep the first page URL.
    }
  }
  try {
    const result = await fetchPage(pageUrl, providerContext, settings, { signal: signal });
    if (!result.html) return [];
    return parseCards(result.html, providerContext, result.url || pageUrl);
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
  const current = Math.max(1, Math.floor(Number(page) || 1));

  let nonce = await getSearchNonce(providerContext, settings, false);
  if (nonce) {
    const fields: Record<string, string> = {
      action: "advanced_search",
      nonce: nonce,
      s_keyword: query,
      orderby: "popular",
      order: "DESC",
      page: String(current),
    };
    let payload = await postForm(
      settings.baseUrl + "/wp-admin/admin-ajax.php",
      fields,
      providerContext,
      settings,
      settings.baseUrl + "/search/",
    );
    if (payload && !payload.success) {
      nonce = await getSearchNonce(providerContext, settings, true);
      if (nonce) {
        fields.nonce = nonce;
        payload = await postForm(
          settings.baseUrl + "/wp-admin/admin-ajax.php",
          fields,
          providerContext,
          settings,
          settings.baseUrl + "/search/",
        );
      }
    }
    const html = payload && payload.success && payload.data ? String(payload.data.html || "") : "";
    if (html) {
      const posts = parseCards(html, providerContext, settings.baseUrl + "/search/");
      if (posts.length) return posts;
    }
  }

  if (current > 1) return [];
  const endpoint =
    settings.baseUrl + "/wp-json/kiranime/v1/anime/search?query=" + encodeURIComponent(query);
  try {
    const result = await fetchPage(endpoint, providerContext, settings, {
      signal: signal,
      ajax: true,
      referer: settings.baseUrl + "/",
    });
    if (!result.html) return [];
    const payload = JSON.parse(result.html);
    const html = payload && payload.result ? String(payload.result) : "";
    return html ? parseQuickSearch(html, providerContext, settings.baseUrl + "/") : [];
  } catch (_error) {
    return [];
  }
};
