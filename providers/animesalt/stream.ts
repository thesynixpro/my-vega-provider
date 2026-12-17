import type { ProviderContext, Stream } from "../types";
import { megaPlayStream, isMegaPlayUrl, resolveMegaPlayStream } from "../megaplay";
import {
  DEFAULT_BASE_URL,
  DEFAULT_USER_AGENT,
  absoluteUrl,
  animeIdFromHtml,
  cleanText,
  episodeNumberFromUrl,
  fetchHtml,
  fetchJson,
  isAnimeSaltHost,
  qualityRank,
  readSettings,
  seriesUrl,
  stripTrailingSlash,
} from "./common";

const MEDIA_PATTERN = /https?:\/\/[^\s"'<>\\]+?\.(?:mp4|m3u8)(?:\?[^\s"'<>\\]*)?/gi;

interface ServerEntry {
  name: string;
  audio: string;
  id: string;
}

/** Plain media URLs visible in an embed page (used when MegaPlay is not involved). */
function mediaUrlsFromHtml(html: string, baseUrl: string): string[] {
  const found: string[] = [];
  const seen: Record<string, boolean> = {};
  const source = String(html || "").replace(/\\\//g, "/");
  const push = (value: string) => {
    const url = absoluteUrl(value.replace(/[),;]+$/, ""), baseUrl);
    if (!url || seen[url]) return;
    if (!/\.(?:mp4|m3u8)(?:\?|$)/i.test(url)) return;
    seen[url] = true;
    found.push(url);
  };
  (source.match(MEDIA_PATTERN) || []).forEach(push);
  const fieldPattern = /["'](?:file|src|source|hls|mp4|videoUrl|contentUrl)["']\s*:\s*["']([^"']+)["']/gi;
  let field: RegExpExecArray | null;
  while ((field = fieldPattern.exec(source))) push(field[1]);
  return found;
}

/** Episode tokens are the site's own opaque handles; they are re-read per run. */
async function episodeToken(
  animeId: string,
  episodeNumber: number,
  pageUrl: string,
  baseUrl: string,
  context: ProviderContext,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<string> {
  const listUrl = stripTrailingSlash(baseUrl) + "/ajax/episode/list/" + animeId;
  const payload = await fetchJson(listUrl, pageUrl, context, timeoutMs, signal);
  const fragment = payload && typeof payload.html === "string" ? payload.html : "";
  if (!fragment) return "";
  const $ = context.cheerio.load(fragment);
  let token = "";
  $(".ep-item").each((_index: number, element: any) => {
    const node = $(element);
    if (token) return;
    const number = Math.floor(Number(node.attr("data-number") || ""));
    if (number === episodeNumber) token = cleanText(node.attr("data-id"));
  });
  return token;
}

/** `/ajax/server/list?servers=<token>` → SUB/DUB buttons with their own ids. */
async function serverList(
  token: string,
  pageUrl: string,
  baseUrl: string,
  context: ProviderContext,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<ServerEntry[]> {
  const url = stripTrailingSlash(baseUrl) + "/ajax/server/list?servers=" + encodeURIComponent(token);
  const payload = await fetchJson(url, pageUrl, context, timeoutMs, signal);
  const fragment = payload && typeof payload.html === "string" ? payload.html : "";
  if (!fragment) return [];
  const $ = context.cheerio.load(fragment);
  const servers: ServerEntry[] = [];
  $(".server-item").each((_index: number, element: any) => {
    const node = $(element);
    const id = cleanText(node.attr("data-id"));
    if (!id) return;
    servers.push({
      name: cleanText(node.find(".btn").text()) || "Server " + String(servers.length + 1),
      audio: /dub/i.test(cleanText(node.attr("data-type"))) ? "DUB" : "SUB",
      id: id,
    });
  });
  return servers;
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
  const baseUrl = settings.baseUrl || DEFAULT_BASE_URL;
  const rawLink = absoluteUrl(link, baseUrl);
  if (!rawLink) return [];

  // A direct media URL needs no scraping.
  const direct = rawLink.match(/\.(mp4|m3u8)(?:\?|$)/i);
  if (direct) {
    const isHls = direct[1].toLowerCase() === "m3u8";
    return [
      {
        server: "AnimeSalt Direct",
        link: rawLink,
        type: isHls ? "m3u8" : "mp4",
        tag: isHls ? "Direct HLS stream" : "Direct MP4 stream",
      },
    ];
  }

  const pageUrl = seriesUrl(rawLink, baseUrl);
  if (!pageUrl || !isAnimeSaltHost(pageUrl)) return [];
  const episodeNumber = episodeNumberFromUrl(rawLink);

  let streams: Stream[] = [];
  try {
    const html = await fetchHtml(pageUrl, providerContext, settings.timeoutMs, signal);
    const animeId = animeIdFromHtml(html);
    if (!animeId) return [];

    const token = await episodeToken(
      animeId,
      episodeNumber,
      pageUrl,
      baseUrl,
      providerContext,
      settings.timeoutMs,
      signal,
    );
    if (!token) return [];

    const servers = await serverList(
      token,
      pageUrl,
      baseUrl,
      providerContext,
      settings.timeoutMs,
      signal,
    );
    const wanted = servers.filter((server) => settings.includeDub || server.audio !== "DUB");

    const collected: Stream[] = [];
    for (let index = 0; index < wanted.length && index < 10; index += 1) {
      if (signal && signal.aborted) break;
      const server = wanted[index];
      const resolveUrl =
        stripTrailingSlash(baseUrl) + "/ajax/server?get=" + encodeURIComponent(server.id);
      const payload = await fetchJson(resolveUrl, pageUrl, providerContext, settings.timeoutMs, signal);
      if (!payload) continue;

      const embed = absoluteUrl(payload.link || (payload.result && payload.result.url) || "", pageUrl);
      const label = server.name + " " + server.audio;

      // Some buttons answer with ready-made sources.
      if (Array.isArray(payload.sources) && payload.sources.length) {
        const first = payload.sources[0];
        const file = absoluteUrl((first && (first.file || first.url)) || "", pageUrl);
        if (file) {
          collected.push({
            server: label,
            link: file,
            type: /\.m3u8(?:\?|$)/i.test(file) ? "m3u8" : "mp4",
            tag: server.audio,
            headers: { Referer: pageUrl },
          });
        }
        continue;
      }
      if (!embed) continue;

      if (isMegaPlayUrl(embed)) {
        const resolved = await resolveMegaPlayStream(embed, providerContext, {
          timeoutMs: settings.timeoutMs,
          signal: signal,
        });
        if (resolved) {
          const stream = megaPlayStream(resolved, label, server.audio + " · Adaptive HLS");
          stream.quality = resolved.quality || undefined;
          collected.push(stream);
        }
        continue;
      }

      // Other embed styles: accept only a plainly exposed media file.
      let embedHtml = "";
      try {
        embedHtml = await fetchHtml(embed, providerContext, settings.timeoutMs, signal);
      } catch (_error) {
        embedHtml = "";
      }
      mediaUrlsFromHtml(embedHtml, embed).forEach((file) => {
        collected.push({
          server: label,
          link: file,
          type: /\.m3u8(?:\?|$)/i.test(file) ? "m3u8" : "mp4",
          tag: server.audio,
          headers: {
            "User-Agent": DEFAULT_USER_AGENT,
            Referer: embed,
          },
        });
      });
    }

    // The same CDN file is offered by several buttons; keep one row per file.
    const seen: Record<string, boolean> = {};
    streams = collected.filter((stream) => {
      const key = stream.link;
      if (seen[key]) return false;
      seen[key] = true;
      return true;
    });

    streams = streams.filter((stream) => {
      if (!stream.quality) return true;
      return settings.allowedResolutions.indexOf(String(stream.quality)) >= 0;
    });

    streams.sort((left, right) => {
      const rank = qualityRank(String(left.quality || ""), settings) - qualityRank(String(right.quality || ""), settings);
      if (rank !== 0) return rank;
      if (isDownload) return 0;
      return left.server.localeCompare(right.server);
    });
  } catch (_error) {
    streams = [];
  }

  return streams;
};