import type { ProviderContext, EpisodeLink } from "../types";
import {
  absoluteUrl,
  cleanText,
  fetchHtml,
  isAnikotoHost,
  readSettings,
  signId,
} from "./common";

function animeIdFromHtml($: any, html: string): string {
  const fromAttr = cleanText($("#watch-main").attr("data-id"));
  if (/^\d+$/.test(fromAttr)) return fromAttr;
  const fromPoster = String(html).match(/class="ani poster tip"\s+data-tip="(\d+)"/);
  if (fromPoster) return fromPoster[1];
  const fromPlay = String(html).match(/id="watch-main"[^>]*data-id="(\d+)"/);
  return fromPlay ? fromPlay[1] : "";
}

/**
 * The AJAX routes are rooted at the site origin, not at the /watch page, so the
 * URL is anchored explicitly. Resolving "ajax/..." against a /watch/<slug> page
 * would otherwise produce /watch/ajax/... .
 */
export function ajaxUrl(pageUrl: string, route: string, params?: Record<string, string>): string {
  const url = new URL(route, new URL(pageUrl).origin);
  if (params) {
    Object.keys(params).forEach((key) => {
      if (params[key] !== undefined && params[key] !== "") url.searchParams.set(key, params[key]);
    });
  }
  return url.toString();
}

/** The AJAX episode list returns an HTML fragment in `result` when status is 200. */
async function fetchEpisodeListFragment(
  animeId: string,
  pageUrl: string,
  context: ProviderContext,
  timeoutMs: number,
): Promise<string> {
  const endpoint = ajaxUrl(pageUrl, "/ajax/episode/list/" + animeId, {
    style: "default",
    vrf: signId(animeId),
  });
  try {
    const response = await context.axios.get(endpoint, {
      headers: {
        ...(context.commonHeaders || {}),
        Accept: "application/json, text/javascript, */*; q=0.01",
        "X-Requested-With": "XMLHttpRequest",
        Referer: pageUrl,
      },
      timeout: timeoutMs,
    });
    const payload = response.data;
    const body = typeof payload === "string" ? JSON.parse(payload) : payload;
    if (!body || Number(body.status) !== 200) return "";
    return typeof body.result === "string" ? body.result : "";
  } catch (_error) {
    return "";
  }
}

function episodeUrlFromAnchor(
  anchor: any,
  pageUrl: string,
  cleanNum: (value: unknown) => string,
): string {
  const num = cleanNum(anchor.attr("data-num") || anchor.text());
  const rawHref = cleanText(anchor.attr("href"));
  if (rawHref && rawHref !== "#" && !/^javascript:/i.test(rawHref)) {
    const href = absoluteUrl(rawHref, pageUrl);
    if (href && isAnikotoHost(href) && /\/ep-\d+/i.test(href)) return href;
  }
  // Current AniKoto markup uses href="#" plus data-num/data-slug and opens the
  // episode with an AJAX call. Rebuild the stable /watch/<slug>/ep-<n> URL.
  if (!/^\d+$/.test(num)) return "";
  const watchBase = pageUrl.match(/\/watch\/[^/?#]+/i);
  if (!watchBase) return "";
  return absoluteUrl(watchBase[0] + "/ep-" + num, pageUrl);
}

function parseEpisodeAnchors(fragmentHtml: string, context: ProviderContext, pageUrl: string): EpisodeLink[] {
  const $ = context.cheerio.load(fragmentHtml);
  const episodes: EpisodeLink[] = [];
  const seen: Record<string, boolean> = {};

  $("a[data-num], a[data-id], a[href*='/watch/']").each((_index: number, element: any) => {
    const anchor = $(element);
    const href = episodeUrlFromAnchor(anchor, pageUrl, cleanText);
    if (!href || seen[href]) return;
    const num = cleanText(anchor.attr("data-num") || anchor.text());
    const title = /^\d+$/.test(num) ? "Episode " + num : cleanText(anchor.attr("title") || anchor.text()) || "Episode";
    seen[href] = true;
    episodes.push({ title: title, link: href });
  });

  episodes.sort((a, b) => {
    const left = Number((a.title.match(/(\d+)/) || [])[1] || 0);
    const right = Number((b.title.match(/(\d+)/) || [])[1] || 0);
    return left - right;
  });
  return episodes;
}

/** Last resort: the watch page lists its own episode range as plain links. */
function parsePageEpisodes(html: string, context: ProviderContext, pageUrl: string): EpisodeLink[] {
  const $ = context.cheerio.load(html);
  const episodes: EpisodeLink[] = [];
  const seen: Record<string, boolean> = {};
  $("#w-episodes a[href], .ep-range a[href], a[href*='/ep-']").each((_index: number, element: any) => {
    const anchor = $(element);
    const href = absoluteUrl(anchor.attr("href"), pageUrl);
    if (!href || !isAnikotoHost(href) || !/\/ep-\d+/i.test(href) || seen[href]) return;
    const num = cleanText(anchor.attr("data-num") || anchor.text());
    seen[href] = true;
    episodes.push({ title: /^\d+$/.test(num) ? "Episode " + num : "Episode", link: href });
  });
  return episodes;
}

export const getEpisodes = async function ({
  url,
  providerContext,
}: {
  url: string;
  providerContext: ProviderContext;
}): Promise<EpisodeLink[]> {
  const settings = await readSettings(providerContext);
  const pageUrl = absoluteUrl(url, settings.baseUrl);
  if (!providerContext || !pageUrl || !isAnikotoHost(pageUrl)) return [];

  let html = "";
  try {
    html = await fetchHtml(pageUrl, providerContext, settings.timeoutMs);
  } catch (_error) {
    html = "";
  }
  if (!html) return [];

  const $ = providerContext.cheerio.load(html);
  const animeId = animeIdFromHtml($, html);
  if (animeId) {
    const fragment = await fetchEpisodeListFragment(animeId, pageUrl, providerContext, settings.timeoutMs);
    if (fragment) {
      const fromAjax = parseEpisodeAnchors(fragment, providerContext, pageUrl);
      if (fromAjax.length) return fromAjax;
    }
  }

  const embedded = parsePageEpisodes(html, providerContext, pageUrl);
  if (embedded.length) return embedded;

  // Fail visibly instead of returning an empty list: the page itself is a
  // legitimate target that the app can open.
  return [
    {
      title: "Open episode list on AniKoto",
      link: pageUrl,
      description:
        "AniKoto did not publish an episode list to this app. Its episode panels load through a signed AJAX request; open the source page to see the current list.",
    },
  ];
};