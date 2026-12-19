import type { ProviderContext, Stream } from "../types";
import {
  DEFAULT_USER_AGENT,
  absoluteUrl,
  cleanText,
  fetchPage,
  hostLabel,
  qualityFromUrl,
  qualityRank,
  readSettings,
  resolveTarget,
  type MetaSettings,
} from "./common";

const MEDIA_PATTERN = /https?:\/\/[^\s"'<>\\]+?\.(?:mp4|m3u8)\/?(?:\?[^\s"'<>\\]*)?/gi;

/** Previews, ad creatives, thumbnails and heatmap stills are never the main file. */
const MEDIA_IGNORE =
  /(?:preview|heat-preview|ads?\/|\/native\/|banner|popunder|thepornapi|thumb-|\/?thumbs?\.|\/thumbs?\/|\/tmb\/|\.mp4\.jpg)/i;

function pushMedia(value: unknown, base: string, output: string[], via: string): void {
  if (!value) return;
  const list = Array.isArray(value) ? value : [value];
  list.forEach((entry: any) => {
    const raw = typeof entry === "string" ? entry : entry && (entry.url || entry.contentUrl || entry.file || entry.src);
    if (!raw) return;
    const url = absoluteUrl(String(raw).replace(/&amp;/g, "&"), base);
    if (!url || MEDIA_IGNORE.test(url)) return;
    if (!/\.(?:mp4|m3u8)\/?(?:\?|$)/i.test(url)) return;
    if (output.indexOf(url) < 0) output.push(url);
    void via;
  });
}

function jsonLdSources($: any, base: string, output: string[]): void {
  $('script[type="application/ld+json"]').each((_index: number, element: any) => {
    let parsed: any;
    try {
      parsed = JSON.parse(cleanText($(element).text()));
    } catch (_error) {
      return;
    }
    const items = Array.isArray(parsed) ? parsed : parsed && parsed["@graph"] ? parsed["@graph"] : [parsed];
    items.forEach((item: any) => {
      if (!item) return;
      pushMedia(item.contentUrl, base, output, "ld");
      pushMedia(item.embedUrl, base, output, "ld-embed");
      if (item.subjectOf) pushMedia(item.subjectOf.contentUrl, base, output, "ld-subject");
    });
  });
}

function metaVideoSources($: any, base: string, output: string[]): void {
  ["og:video", "og:video:url", "og:video:secure_url", "video:content_url", "twitter:player:stream"].forEach(
    (property) => {
      $('meta[property="' + property + '"]').each((_index: number, element: any) => {
        pushMedia($(element).attr("content"), base, output, "meta");
      });
    },
  );
  $("video source, video").each((_index: number, element: any) => {
    pushMedia($(element).attr("src"), base, output, "video-tag");
  });
}

/**
 * Faphouse-family players publish the rendition map and HLS master as data
 * attributes instead of JSON.
 */
function playerDataSources(html: string, base: string, output: string[]): void {
  const source = String(html || "");
  const hls = source.match(/data-el-hls-url="([^"]+)"/);
  if (hls) pushMedia(hls[1], base, output, "el-hls");
  const formats = source.match(/data-el-formats="([^"]+)"/);
  if (formats) {
    try {
      const map = JSON.parse(formats[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&"));
      Object.keys(map)
        .sort((left, right) => Number(right) - Number(left))
        .forEach((key) => pushMedia(map[key], base, output, "el-format"));
    } catch (_error) {
      // Attribute is not JSON here; the generic pass still applies.
    }
  }
  // KVS players keep the file in flashvars.
  ["video_url", "video_alt_url", "video_alt_url2"].forEach((key) => {
    const found = source.match(new RegExp(key + "\\s*:\\s*['\"]([^'\"]+)['\"]", "i"));
    if (found) pushMedia(found[1], base, output, "flashvars:" + key);
  });
}

function genericSources(html: string, base: string, output: string[]): void {
  const matches = String(html || "").match(MEDIA_PATTERN) || [];
  matches.forEach((value) => pushMedia(value, base, output, "generic"));
}

async function collectSources(
  html: string,
  pageUrl: string,
  context: ProviderContext,
  settings: MetaSettings,
  signal?: AbortSignal,
): Promise<string[]> {
  const output: string[] = [];
  if (!html) return output;
  const $ = context.cheerio.load(html);
  jsonLdSources($, pageUrl, output);
  metaVideoSources($, pageUrl, output);
  playerDataSources(html, pageUrl, output);
  genericSources(html, pageUrl, output);
  if (output.length) return output;

  // Some hosts only expose the file inside their embed frame.
  const iframe = String(html).match(/<iframe[^>]*src=["']([^"']*\/embed\/[^"']+)["']/i);
  if (!iframe) return output;
  let embed = iframe[1].replace(/&amp;/g, "&");
  if (embed.indexOf("//") === 0) embed = "https:" + embed;
  else if (embed.charAt(0) === "/") embed = absoluteUrl(embed, pageUrl);
  if (!embed) return output;
  try {
    const frame = await fetchPage(embed, context, settings, {
      signal: signal,
      referer: pageUrl,
      firstParty: false,
    });
    if (frame.html) {
      const frame$ = context.cheerio.load(frame.html);
      jsonLdSources(frame$, embed, output);
      metaVideoSources(frame$, embed, output);
      playerDataSources(frame.html, embed, output);
      genericSources(frame.html, embed, output);
    }
  } catch (_error) {
    // A blocked embed simply yields no extra source.
  }
  return output;
}

export const getStream = async function ({
  link,
  providerContext,
  signal,
  isDownload,
}: {
  link: string;
  type: string;
  signal?: AbortSignal;
  providerContext: ProviderContext;
  isDownload?: boolean;
}): Promise<Stream[]> {
  const settings = await readSettings(providerContext);
  const destination = await resolveTarget(link, providerContext, settings, signal);
  if (!destination) return [];
  if (!/^https?:\/\//i.test(destination)) return [];

  let html = "";
  let pageUrl = destination;
  try {
    const page = await fetchPage(destination, providerContext, settings, {
      signal: signal,
      referer: settings.baseUrl + "/",
      firstParty: false,
    });
    html = page.html;
    pageUrl = page.url || destination;
  } catch (_error) {
    html = "";
  }
  if (!html) return [];

  const files = await collectSources(html, pageUrl, providerContext, settings, signal);
  const origin = (() => {
    try {
      return new URL(pageUrl).origin + "/";
    } catch (_error) {
      return settings.baseUrl + "/";
    }
  })();
  const source = hostLabel(pageUrl);

  // The same file is often published twice: once with the CDN's signed query
  // (JSON-LD) and once bare in the page source. Renditions differ by path, so
  // the path is the right dedupe key.
  const byPath: Record<string, string> = {};
  const unique: string[] = [];
  files.forEach((file) => {
    let key = file;
    try {
      const url = new URL(file);
      key = url.origin + url.pathname;
    } catch (_error) {
      key = file;
    }
    if (byPath[key]) return;
    byPath[key] = file;
    unique.push(file);
  });

  const streams: Stream[] = [];
  const STANDARD = ["240", "360", "480", "720", "1080", "1440", "2160"];
  unique.forEach((file) => {
    const quality = qualityFromUrl(file);
    // Only hide a rendition the user explicitly excluded; unusual widths pass.
    if (quality && STANDARD.indexOf(quality) >= 0 && settings.allowedResolutions.indexOf(quality) < 0) return;
    const isHls = /\.m3u8\/?(?:\?|$)/i.test(file);
    streams.push({
      server: (source || "MetaPorn") + " " + (quality ? quality + "p " : "") + (isHls ? "HLS" : "MP4"),
      link: file,
      type: isHls ? "m3u8" : "mp4",
      quality: quality || undefined,
      tag: isHls ? "Adaptive stream" : "Direct file",
      headers: {
        "User-Agent": DEFAULT_USER_AGENT,
        Referer: origin,
        Origin: origin.replace(/\/+$/, ""),
      },
    });
  });

  streams.sort((left, right) => {
    if (isDownload) {
      // Downloads prefer a plain MP4 over an adaptive playlist.
      const leftHls = left.type === "m3u8" ? 1 : 0;
      const rightHls = right.type === "m3u8" ? 1 : 0;
      if (leftHls !== rightHls) return leftHls - rightHls;
    }
    const rank = qualityRank(String(left.quality || ""), settings) - qualityRank(String(right.quality || ""), settings);
    if (rank !== 0) return rank;
    return left.server.localeCompare(right.server);
  });

  // Two files can share a label (mirrors of the same rendition); number them.
  const seen: Record<string, number> = {};
  streams.forEach((stream) => {
    const count = (seen[stream.server] = (seen[stream.server] || 0) + 1);
    if (count > 1) stream.server = stream.server + " " + count;
  });

  return streams;
};