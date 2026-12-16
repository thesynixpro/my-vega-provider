import type { ProviderContext, Stream } from "../types";
import {
  PROVIDER_NAME,
  absoluteUrl,
  aes256CbcDecryptBase64Url,
  cleanText,
  fetchHtml,
  isAnikotoHost,
  readSettings,
  signId,
} from "./common";
import { ajaxUrl } from "./episodes";

const MEDIA_PATTERN = /https?:\/\/[^\s"'<>\\]+?\.(?:mp4|m3u8)(?:\?[^\s"'<>\\]*)?/gi;

// Defaults published by MegaPlay's e1-player. They are re-read from the
// player's own script when it is reachable, so a rotation keeps working.
const MEGAPLAY_DEFAULT_KEY = "i?LMTAx0Q6,:}50U";
const MEGAPLAY_DEFAULT_IV = "W0;27ToaUpl_P%'c";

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

function megaPlayerId(html: string): string {
  const tagged = String(html).match(/id="megaplay-player"[^>]*data-id="([^"]+)"/i) ||
    String(html).match(/data-id="([^"]+)"[^>]*id="megaplay-player"/i);
  if (tagged) return tagged[1];
  const generic = String(html).match(/(?:id="[^"]*player[^"]*"|class="[^"]*player[^"]*")[^>]*data-id="([^"]+)"/i);
  return generic ? generic[1] : "";
}

function megaBaseUrl(html: string, embedUrl: string): string {
  const inline = String(html).match(/base_url\s*[:=]\s*['"]([^'"]+)['"]/i);
  if (inline && /^https?:\/\//i.test(inline[1])) return inline[1];
  try {
    return new URL(embedUrl).origin + "/";
  } catch (_error) {
    return "";
  }
}

async function megaSourceKeys(
  embedHtml: string,
  embedUrl: string,
  context: ProviderContext,
  timeoutMs: number,
): Promise<{ key: string; iv: string }> {
  const fallback = { key: MEGAPLAY_DEFAULT_KEY, iv: MEGAPLAY_DEFAULT_IV };
  const scripts = String(embedHtml).match(/<script[^>]+src=["']([^"']+)["']/gi) || [];
  for (let index = 0; index < scripts.length; index += 1) {
    const src = (scripts[index].match(/src=["']([^"']+)["']/i) || [])[1] || "";
    if (!/e1-player|player/i.test(src) || /hls|jquery/i.test(src)) continue;
    const scriptUrl = absoluteUrl(src, embedUrl);
    if (!scriptUrl) continue;
    try {
      const response = await context.axios.get(scriptUrl, {
        headers: {
          ...(context.commonHeaders || {}),
          Referer: embedUrl,
          Accept: "*/*",
        },
        timeout: timeoutMs,
      });
      const body = typeof response.data === "string" ? response.data : String(response.data || "");
      // The published key/IV contain quotes and commas, so the closing quote is
      // matched by backreference instead of an exclusive character class.
      const match =
        body.match(/SOURCE_ENC_KEY\s*=\s*(["'])([\s\S]*?)\1\s*,\s*SOURCE_ENC_IV\s*=\s*(["'])([\s\S]*?)\3/i) ||
        body.match(
          /SOURCE_ENC_KEY\s*=\s*(["'])([\s\S]*?)\1[\s\S]{0,200}?SOURCE_ENC_IV\s*=\s*(["'])([\s\S]*?)\3/i,
        );
      if (match) return { key: match[2], iv: match[4] };
    } catch (_error) {
      // Fall back to the published defaults.
    }
  }
  return fallback;
}

function sourceFileUrls(value: any, baseUrl: string, output: string[]): void {
  if (!value) return;
  if (typeof value === "string") {
    const url = absoluteUrl(value, baseUrl);
    if (url && /\.(?:mp4|m3u8)(?:\?|$)/i.test(url) && output.indexOf(url) < 0) output.push(url);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((entry) => sourceFileUrls(entry, baseUrl, output));
    return;
  }
  if (typeof value === "object") {
    ["file", "src", "url", "source", "videoUrl", "contentUrl"].forEach((key) => {
      if (value[key] !== undefined) sourceFileUrls(value[key], baseUrl, output);
    });
  }
}

/**
 * MegaPlay returns its sources AES-CBC encrypted. Resolve the player's own
 * `getSources` call, decrypt the payload and return the plain HLS/MP4 file.
 */
async function resolveMegaPlaySources(
  embedHtml: string,
  embedUrl: string,
  context: ProviderContext,
  timeoutMs: number,
): Promise<string[]> {
  const playerId = megaPlayerId(embedHtml);
  const baseUrl = megaBaseUrl(embedHtml, embedUrl);
  if (!playerId || !baseUrl) return [];
  let streamParam = "bcdn";
  try {
    streamParam = new URL(embedUrl).searchParams.get("s") || "bcdn";
  } catch (_error) {
    // Keep the default CDN selector.
  }
  const endpoint =
    absoluteUrl("stream/getSources", baseUrl) +
    "?id=" + encodeURIComponent(playerId) +
    "&platform=OTHER&st=other&s=" + encodeURIComponent(streamParam);
  const payload = await ajaxJson(endpoint, embedUrl, context, timeoutMs);
  if (!payload) return [];

  const output: string[] = [];
  if (typeof payload.enc === "string" && payload.enc) {
    const keys = await megaSourceKeys(embedHtml, embedUrl, context, timeoutMs);
    try {
      const decrypted = aes256CbcDecryptBase64Url(payload.enc, keys.key, keys.iv);
      if (decrypted) sourceFileUrls(JSON.parse(decrypted), embedUrl, output);
    } catch (_error) {
      // A rotated key or malformed payload simply yields no verified source.
    }
  }
  if (!output.length && payload.sources) sourceFileUrls(payload.sources, embedUrl, output);
  return output;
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
  // Current markup uses `data-link-id`; older mirrors used `data-ids`.
  $servers("[data-link-id], [data-ids]").each((_index: number, element: any) => {
    const node = $servers(element);
    const value = cleanText(node.attr("data-link-id") || node.attr("data-ids"));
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
      if (embedHtml) {
        collect(mediaUrlsFromHtml(embedHtml, target));
        // Hosts such as MegaPlay keep the real file behind an encrypted
        // `getSources` call made by their own player.
        if (/megaplay|vidtube|megaplay-player|getSources/i.test(target + " " + embedHtml)) {
          collect(await resolveMegaPlaySources(embedHtml, target, context, timeoutMs));
        }
      }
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
