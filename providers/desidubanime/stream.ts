import type { ProviderContext, Stream } from "../types";
import {
  DEFAULT_USER_AGENT,
  absoluteUrl,
  cleanText,
  decodeEmbedId,
  embedTarget,
  extractMediaUrls,
  fetchPage,
  originOf,
  readSettings,
} from "./common";

interface MediaCandidate {
  url: string;
  referer: string;
}

const EMBED_IGNORE =
  /(?:googlesyndication|doubleclick|googleadservices|histats|cloudflareinsights|google-analytics|fonts\.google|gstatic|facebook\.net|adservice|popads|onclickads|propellerads)/i;

function mediaType(url: string): string {
  if (/\.m3u8(?:\?|$)/i.test(url)) return "m3u8";
  if (/\.mp4(?:\?|$)/i.test(url)) return "mp4";
  if (/\.mkv(?:\?|$)/i.test(url)) return "mkv";
  return "";
}

function streamHeaders(referer: string): Record<string, string> {
  const headers: Record<string, string> = {
    "User-Agent": DEFAULT_USER_AGENT,
    Accept: "*/*",
  };
  if (referer) {
    headers.Referer = referer;
    const origin = originOf(referer);
    if (origin) headers.Origin = origin;
  }
  return headers;
}

/** Fetch an embed host without sending the site's Cloudflare cookie to it. */
async function fetchEmbedPage(
  url: string,
  context: ProviderContext,
  timeoutMs: number,
  referer: string,
): Promise<string> {
  try {
    const response = await context.axios.get(url, {
      headers: {
        "User-Agent": DEFAULT_USER_AGENT,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
        Referer: referer || url,
      },
      timeout: timeoutMs,
      validateStatus: () => true,
    });
    const data = response.data;
    return typeof data === "string" ? data : String(data == null ? "" : JSON.stringify(data));
  } catch (_error) {
    return "";
  }
}

/** Resolve one player URL into direct media URLs (follows one embed hop). */
async function resolvePlayer(
  target: string,
  referer: string,
  context: ProviderContext,
  timeoutMs: number,
  depth: number,
  visited: Record<string, boolean>,
): Promise<MediaCandidate[]> {
  if (!target || visited[target] || EMBED_IGNORE.test(target)) return [];
  visited[target] = true;

  const html = await fetchEmbedPage(target, context, timeoutMs, referer);
  if (!html) return [];

  const found: MediaCandidate[] = [];
  extractMediaUrls(html, target).forEach((url) => {
    if (url && !EMBED_IGNORE.test(url)) found.push({ url: url, referer: originOf(target) });
  });
  if (found.length || depth >= 2) return found;

  const $ = context.cheerio.load(html);
  const children: string[] = [];
  $("iframe[src]").each((_index: number, element: any) => {
    const url = absoluteUrl($(element).attr("src"), target);
    if (url && !EMBED_IGNORE.test(url) && children.indexOf(url) < 0) children.push(url);
  });

  for (let index = 0; index < children.length && index < 2; index += 1) {
    const resolved = await resolvePlayer(
      children[index],
      target,
      context,
      timeoutMs,
      depth + 1,
      visited,
    );
    resolved.forEach((candidate) => found.push(candidate));
    if (found.length) break;
  }
  return found;
}

/** Map the tallest HLS variant to the ladder the player displays. */
function standardQuality(height: number): string {
  const ladder = [2160, 1440, 1080, 720, 480, 360, 240];
  for (let i = 0; i < ladder.length; i += 1) {
    if (height >= ladder[i] - 40) return String(ladder[i]);
  }
  return "";
}

/**
 * StreamRuby style CDNs name variants in the master URL itself
 * (`..._ ,l,n,h,.urlset/master.m3u8`). The manifest request is blocked for
 * non-browser clients, so fall back to that variant list for the badge.
 */
const VARIANT_HEIGHT: Record<string, number> = {
  l: 360,
  n: 480,
  h: 720,
  hh: 1080,
};

function qualityFromUrl(url: string): string {
  const path = String(url || "").split("?")[0];
  const segments = path.split("/");
  let tallest = 0;
  segments.forEach((segment) => {
    if (segment.indexOf(",") < 0) return;
    segment.split(",").forEach((token) => {
      const key = token.replace(/^_+/, "").toLowerCase();
      const height = VARIANT_HEIGHT[key];
      if (height && height > tallest) tallest = height;
    });
  });
  return tallest ? String(tallest) : "";
}

async function hlsQuality(
  url: string,
  headers: Record<string, string>,
  context: ProviderContext,
  timeoutMs: number,
): Promise<string> {
  try {
    const response = await context.axios.get(url, {
      headers: headers,
      timeout: timeoutMs,
      validateStatus: () => true,
    });
    const body = typeof response.data === "string" ? response.data : "";
    let tallest = 0;
    const pattern = /RESOLUTION\s*=\s*\d+x(\d+)/gi;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(body)) !== null) {
      const height = Number(match[1]);
      if (isFinite(height) && height > tallest) tallest = height;
    }
    return tallest ? standardQuality(tallest) : "";
  } catch (_error) {
    return "";
  }
}

async function readPreferredAudio(context: ProviderContext): Promise<string> {
  try {
    const value = await context.kvStore.get<string>("preferredAudio");
    return value === "dub" || value === "sub" ? value : "any";
  } catch (_error) {
    return "any";
  }
}

export const getStream = async function ({
  link,
  signal,
  providerContext,
  isDownload,
}: {
  link: string;
  type: string;
  signal?: AbortSignal;
  providerContext: ProviderContext;
  isDownload?: boolean;
}): Promise<Stream[]> {
  if (!providerContext || !link) return [];
  const settings = await readSettings(providerContext);
  const watchUrl = absoluteUrl(link, settings.baseUrl);
  if (!watchUrl) return [];

  let html = "";
  try {
    // The watch page sits behind the site's Cloudflare check; `fetchPage`
    // reuses the cached clearance and opens the WebView only when needed.
    const result = await fetchPage(watchUrl, providerContext, settings, { signal: signal });
    html = result.html;
  } catch (_error) {
    return [];
  }
  if (!html) return [];

  const $ = providerContext.cheerio.load(html);
  const players: { name: string; audio: string; target: string }[] = [];
  const seenTargets: Record<string, boolean> = {};

  $("[data-embed-id]").each((_index: number, element: any) => {
    const decoded = decodeEmbedId($(element).attr("data-embed-id") || "");
    if (!decoded) return;
    const target = embedTarget(decoded.payload, watchUrl);
    if (!target || seenTargets[target] || EMBED_IGNORE.test(target)) return;
    seenTargets[target] = true;
    players.push({ name: decoded.name, audio: decoded.audio, target: target });
  });

  if (!players.length) {
    $("iframe[src]").each((_index: number, element: any) => {
      const target = absoluteUrl($(element).attr("src"), watchUrl);
      if (!target || seenTargets[target] || EMBED_IGNORE.test(target)) return;
      seenTargets[target] = true;
      players.push({ name: "Player " + (players.length + 1), audio: "", target: target });
    });
  }
  if (!players.length) return [];

  const preferredAudio = await readPreferredAudio(providerContext);
  const streams: Stream[] = [];
  const seenLinks: Record<string, boolean> = {};
  const visited: Record<string, boolean> = {};

  for (let index = 0; index < players.length; index += 1) {
    const player = players[index];
    let candidates = await resolvePlayer(
      player.target,
      watchUrl,
      providerContext,
      settings.timeoutMs,
      0,
      visited,
    );

    // p2pplay exposes a tiny resolve API for its `#code` player.
    if (!candidates.length && /p2pplay/i.test(player.target)) {
      const match = player.target.match(/#([A-Za-z0-9_-]+)/);
      if (match) {
        const endpoint =
          originOf(player.target) +
          "api/public/resolve?file1=" +
          encodeURIComponent(match[1]) +
          "&host=" +
          encodeURIComponent(player.target.replace(/^https?:\/\//i, "").split("/")[0]);
        const page = await fetchEmbedPage(
          endpoint,
          providerContext,
          settings.timeoutMs,
          player.target,
        );
        try {
          const payload = JSON.parse(page);
          const resolved = absoluteUrl(payload && payload.url, player.target);
          if (resolved && mediaType(resolved)) {
            candidates = [{ url: resolved, referer: originOf(player.target) }];
          }
        } catch (_error) {
          // No usable resolve payload.
        }
      }
    }

    for (let candidateIndex = 0; candidateIndex < candidates.length; candidateIndex += 1) {
      const candidate = candidates[candidateIndex];
      const type = mediaType(candidate.url);
      if (!type || seenLinks[candidate.url]) continue;
      seenLinks[candidate.url] = true;

      const headers = streamHeaders(candidate.referer || originOf(player.target));
      let quality = "";
      if (type === "m3u8") {
        quality = await hlsQuality(candidate.url, headers, providerContext, settings.timeoutMs);
        if (!quality) quality = qualityFromUrl(candidate.url);
      }

      const stream: Stream = {
        server: cleanText(player.name) || "DesiDubAnime",
        link: candidate.url,
        type: type,
        quality: quality,
        headers: headers,
      };
      if (player.audio) {
        stream.tag = player.audio;
        stream.tags = [player.audio];
      }
      streams.push(stream);
    }
  }

  if (!streams.length) return [];

  const audioRank = (stream: Stream): number => {
    const tag = String(stream.tag || "").toUpperCase();
    if (preferredAudio === "dub") return tag === "DUB" ? 0 : 1;
    if (preferredAudio === "sub") return tag === "SUB" ? 0 : 1;
    return 0;
  };
  const typeRank = (stream: Stream): number => {
    if (isDownload) return stream.type === "mp4" ? 0 : 1;
    return stream.type === "m3u8" ? 0 : 1;
  };

  streams.sort((left, right) => {
    const byType = typeRank(left) - typeRank(right);
    if (byType !== 0) return byType;
    return audioRank(left) - audioRank(right);
  });

  return streams;
};
