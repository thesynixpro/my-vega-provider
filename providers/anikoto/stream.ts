import type { ProviderContext, Stream } from "../types";
import { PROVIDER_NAME, absoluteUrl, cleanText, fetchHtml, isAnikotoHost, readSettings, signId } from "./common";
import { ajaxUrl } from "./episodes";

const MEDIA_PATTERN = /https?:\/\/[^\s"'<>\\]+?\.(?:mp4|m3u8)(?:\?[^\s"'<>\\]*)?/gi;

function mediaUrlsFromHtml(html: string, baseUrl: string): string[] {
  const found: string[] = [];
  const seen: Record<string, boolean> = {};
  const push = (value: string) => {
    const url = absoluteUrl(value.replace(/[),;]+$/, ""), baseUrl);
    if (!url || seen[url]) return;
    if (!/\.(?:mp4|m3u8)(?:\?|$)/i.test(url)) return;
    seen[url] = true;
    found.push(url);
  };

  const source = String(html || "").replace(/\\\//g, "/");
  const matches = source.match(MEDIA_PATTERN) || [];
  matches.forEach(push);

  const fieldPattern = /["'](?:file|src|source|hls|mp4|videoUrl|contentUrl|url)["']\s*:\s*["']([^"']+)["']/gi;
  let field: RegExpExecArray | null;
  while ((field = fieldPattern.exec(source))) push(field[1]);
  return found;
}

function animeIdFromHtml(html: string): string {
  const match =
    String(html).match(/id="watch-main"[^>]*data-id="(\d+)"/i) ||
    String(html).match(/class="ani poster tip"\s+data-tip="(\d+)"/i);
  return match ? match[1] : "";
}

async function ajaxJson(
  url: string,
  referer: string,
  context: ProviderContext,
  timeoutMs: number,
): Promise<any | null> {
  try {
    const response = await context.axios.get(url, {
      headers: {
        ...(context.commonHeaders || {}),
        Accept: "application/json, text/javascript, */*; q=0.01",
        "X-Requested-With": "XMLHttpRequest",
        Referer: referer,
      },
      timeout: timeoutMs,
    });
    const payload = response.data;
    return typeof payload === "string" ? JSON.parse(payload) : payload;
  } catch (_error) {
    return null;
  }
}

/**
 * Resolve the site's server list for one episode.
 *
 * Chain (from the site's own main.js):
 *   /ajax/episode/list/<animeId>?vrf=<sign>  -> episode anchors with data-ids
 *   /ajax/server/list?servers=<ids>          -> server tabs with data-ids
 *   /ajax/server?get=<linkId>                 -> { result: { url } }
 *
 * Only plain MP4/HLS links are used. Encrypted player payloads are not
 * decrypted by this adapter; those simply yield no playable stream.
 */
async function resolveServers(
  pageUrl: string,
  context: ProviderContext,
  timeoutMs: number,
): Promise<string[]> {
  const html = await fetchHtml(pageUrl, context, timeoutMs);
  const animeId = animeIdFromHtml(html);
  if (!animeId) return [];

  const episodeNum = (pageUrl.match(/\/ep-(\d+)/i) || [])[1] || "1";
  const listUrl = ajaxUrl(pageUrl, "/ajax/episode/list/" + animeId, {
    style: "default",
    vrf: signId(animeId),
  });

  const listPayload = await ajaxJson(listUrl, pageUrl, context, timeoutMs);
  const fragment =
    listPayload && Number(listPayload.status) === 200 && typeof listPayload.result === "string" ? listPayload.result : "";
  if (!fragment) return [];

  const cheerio = context.cheerio;
  const $list = cheerio.load(fragment);
  let dataIds = "";
  $list("a[data-num]").each((_index: number, element: any) => {
    const node = $list(element);
    if (cleanText(node.attr("data-num")) === episodeNum) dataIds = cleanText(node.attr("data-ids"));
  });
  if (!dataIds) return [];

  const serverUrl = ajaxUrl(pageUrl, "/ajax/server/list", { servers: dataIds });
  const serverPayload = await ajaxJson(serverUrl, pageUrl, context, timeoutMs);
  const serverFragment =
    serverPayload && Number(serverPayload.status) === 200 && typeof serverPayload.result === "string"
      ? serverPayload.result
      : "";
  if (!serverFragment) return [];

  const $servers = cheerio.load(serverFragment);
  const linkIds: string[] = [];
  $servers("[data-ids]").each((_index: number, element: any) => {
    const value = cleanText($servers(element).attr("data-ids"));
    if (value && linkIds.indexOf(value) < 0) linkIds.push(value);
  });

  const mediaUrls: string[] = [];
  const collect = (values: string[]) => {
    values.forEach((value) => {
      if (mediaUrls.indexOf(value) < 0) mediaUrls.push(value);
    });
  };

  for (let index = 0; index < linkIds.length && index < 8; index += 1) {
    const resolveUrl = ajaxUrl(pageUrl, "/ajax/server", { get: linkIds[index] });
    const payload = await ajaxJson(resolveUrl, pageUrl, context, timeoutMs);
    const target = payload && payload.result && payload.result.url ? absoluteUrl(payload.result.url, pageUrl) : "";
    if (!target) continue;

    // A direct media URL needs no further work; an embed page is inspected for a
    // plainly exposed file only. Encrypted payloads are intentionally skipped.
    collect(mediaUrlsFromHtml(target, pageUrl));
    if (!/\.(?:mp4|m3u8)(?:\?|$)/i.test(target)) {
      let embedHtml = "";
      try {
        embedHtml = await fetchHtml(target, context, timeoutMs);
      } catch (_error) {
        embedHtml = "";
      }
      collect(mediaUrlsFromHtml(embedHtml, target));
    }
  }
  return mediaUrls;
}

export const getStream = async function ({
  link,
  providerContext,
  isDownload,
}: {
  link: string;
  type: string;
  signal?: AbortSignal;
  providerContext: ProviderContext;
  isDownload?: boolean;
}): Promise<Stream[]> {
  const settings = await readSettings(providerContext);
  const pageUrl = absoluteUrl(link, settings.baseUrl);
  if (!pageUrl) return [];

  // No verified download endpoint is published by the site; do not guess one.
  if (isDownload) return [];

  // An explicitly supplied direct media URL needs no scraping and no host
  // restriction; everything below is restricted to AniKoto itself.
  const direct = pageUrl.match(/\.(mp4|m3u8)(?:\?|$)/i);
  if (direct) {
    const type = direct[1].toLowerCase() === "m3u8" ? "m3u8" : "mp4";
    return [
      {
        server: PROVIDER_NAME + (type === "m3u8" ? " HLS" : " MP4"),
        link: pageUrl,
        type: type,
        tag: type === "m3u8" ? "Direct HLS stream" : "Direct MP4 stream",
      },
    ];
  }

  if (!providerContext || !isAnikotoHost(pageUrl)) return [];

  let urls: string[] = [];
  try {
    urls = await resolveServers(pageUrl, providerContext, settings.timeoutMs);
  } catch (_error) {
    urls = [];
  }

  if (urls.length) {
    return urls.slice(0, 12).map((url: string, index: number) => {
      const isHls = /\.m3u8(?:\?|$)/i.test(url);
      return {
        server: PROVIDER_NAME + " " + (index + 1) + (isHls ? " HLS" : " MP4"),
        link: url,
        type: isHls ? "m3u8" : "mp4",
        tag: isHls ? "Direct HLS stream" : "Direct MP4 stream",
        headers: { Referer: pageUrl },
      };
    });
  }

  // No direct MP4/HLS URL was exposed and encrypted player payloads are not
  // decrypted by this adapter, so nothing playable can be returned. Returning
  // [] yields the app's graceful empty state; the source page stays reachable
  // through Info.webUrl. A `type: "webview"` entry would be handed to
  // Media3/ExoPlayer and fail with ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED.
  return [];
};
