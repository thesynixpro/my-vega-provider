import { Stream, ProviderContext } from "../types";
import {
  BRAND,
  DEFAULT_RETRIES,
  DEFAULT_TIMEOUT_SECS,
  HTML_HEADERS,
  absUrl,
  decodeEntities,
  metaContent,
  normalizeTitle,
  readBoolSetting,
  readNumberSetting,
  requestHtml,
  resolveBaseUrl,
} from "./common";

// Pornhub playback resolver.
//
// Two public, page-embedded sources are used:
//  - The detail page exposes a signed progressive MP4 via `og:video`, mirrored
//    in the JSON-LD `VideoObject.contentUrl`, plus a signed HLS master when the
//    video is delivered adaptively.
//  - The `/embed/<viewkey>` page embeds `flashvars.mediaDefinitions`, which is
//    the same list the embedded player consumes: `format: "hls"` entries carry
//    a signed master.m3u8 and `format: "mp4"` entries a `get_media` redirect.
//
// Every signature (`validfrom` / `validto` / `hash`) is time limited, so this
// function always re-fetches rather than caching URLs. When nothing resolves the
// original page is returned as a webview fallback — no link is ever invented.

interface Candidate {
  link: string;
  type: string;
  height: number;
}

function scoreHeightFromUrl(url: string): number {
  const named = url.match(/(\d{3,4})[pP][_.-]/) || url.match(/(\d{3,4})P_/);
  if (named) return Number(named[1]);
  const bare = url.match(/(\d{3,4})p\b/);
  return bare ? Number(bare[1]) : 0;
}

function viewKeyFromUrl(url: string): string {
  const query = url.match(/[?&]viewkey=([A-Za-z0-9]+)/i);
  if (query) return query[1];
  const path = url.match(/\/(?:view_video\.php|embed)\/([A-Za-z0-9]+)/i);
  return path ? path[1] : "";
}

function collectCandidates(html: string, $: any): Candidate[] {
  const candidates: Candidate[] = [];
  const seen: Record<string, boolean> = {};

  const push = function (value: unknown, type: string): void {
    const clean = normalizeTitle(decodeEntities(value));
    if (!clean || !/^https?:\/\//i.test(clean)) return;
    if (seen[clean]) return;
    seen[clean] = true;
    candidates.push({
      link: clean,
      type: /\.m3u8/i.test(clean) ? "m3u8" : type,
      height: scoreHeightFromUrl(clean),
    });
  };

  push(metaContent($, "og:video:secure_url"), "mp4");
  push(metaContent($, "og:video"), "mp4");

  // JSON-LD contentUrl (mirrors the progressive MP4).
  const blocks = $('script[type="application/ld+json"]');
  blocks.each(function (this: any) {
    const raw = $(this).text();
    if (!raw || raw.indexOf("VideoObject") === -1) return;
    try {
      const parsed = JSON.parse(raw);
      const list = Array.isArray(parsed) ? parsed : [parsed];
      for (let i = 0; i < list.length; i++) {
        const entry = list[i];
        if (entry && entry["@type"] === "VideoObject" && entry.contentUrl) {
          push(entry.contentUrl, "mp4");
        }
        if (entry && Array.isArray(entry["@graph"])) {
          for (let g = 0; g < entry["@graph"].length; g++) {
            const node = entry["@graph"][g];
            if (node && node["@type"] === "VideoObject" && node.contentUrl) {
              push(node.contentUrl, "mp4");
            }
          }
        }
      }
    } catch (e) {
      // Ignore malformed JSON-LD.
    }
  });

  // Any inline .mp4 URL (escaping aware).
  const mp4Pattern = /https?:\\?\/\\?\/[^"'\s\\]+\.mp4[^"'\s\\]*/gi;
  let match = mp4Pattern.exec(html);
  while (match) {
    push(match[0].replace(/\\\//g, "/"), "mp4");
    match = mp4Pattern.exec(html);
  }

  return candidates;
}

function embedUrl(html: string): string {
  const match = html.match(/https?:\/\/(?:www\.|m\.)?pornhub\.com\/embed\/[A-Za-z0-9]+/i);
  return match ? match[0] : "";
}

// Extracts and parses the `mediaDefinitions` array from an embed flashvars blob.
// Handles the `\/` escaping used inside the flashvars object literal.
function parseMediaDefinitions(html: string): Candidate[] {
  const out: Candidate[] = [];
  const marker = html.indexOf("mediaDefinitions");
  if (marker === -1) return out;
  const start = html.indexOf("[", marker);
  if (start === -1) return out;

  let depth = 0;
  let end = -1;
  let inString = false;
  let escaped = false;
  for (let i = start; i < html.length; i++) {
    const ch = html.charAt(i);
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "[") depth++;
    else if (ch === "]") {
      depth--;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  if (end === -1) return out;

  let block = html.slice(start, end + 1).replace(/\\\//g, "/").replace(/\\u0026/gi, "&");
  let list: any = null;
  try {
    list = JSON.parse(block);
  } catch (e) {
    try {
      list = JSON.parse(block.replace(/([{,]\s*)([A-Za-z_][A-Za-z0-9_]*)\s*:/g, '$1"$2":'));
    } catch (e2) {
      return out;
    }
  }
  if (!Array.isArray(list)) return out;

  const seen: Record<string, boolean> = {};
  for (let i = 0; i < list.length; i++) {
    const entry = list[i];
    if (!entry || typeof entry !== "object") continue;
    const url = typeof entry.videoUrl === "string" ? entry.videoUrl.trim() : "";
    if (!url || !/^https?:\/\//i.test(url) || seen[url]) continue;
    seen[url] = true;
    const format = typeof entry.format === "string" ? entry.format.toLowerCase() : "";
    const height = Number(entry.height) || 0;
    out.push({
      link: url,
      type: /\.m3u8/i.test(url) || format === "hls" ? "m3u8" : format === "mp4" ? "mp4" : "mp4",
      height: height,
    });
  }
  return out;
}

export const getStream = async function ({
  link,
  type,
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
  const pageUrl = String(link || "").trim();
  if (!/^https?:\/\//i.test(pageUrl)) {
    throw new Error(BRAND + " getStream requires an absolute video URL, received: " + pageUrl);
  }

  const override = await providerContext.kvStore.get<unknown>("baseUrlOverride");
  const baseUrl = resolveBaseUrl(override);
  const timeoutSecs = await readNumberSetting(
    providerContext,
    "requestTimeoutSecs",
    DEFAULT_TIMEOUT_SECS,
  );
  const retries = await readNumberSetting(providerContext, "retryAttempts", DEFAULT_RETRIES);
  const includeHls = await readBoolSetting(providerContext, "includeHls", true);
  const allowed = await providerContext.kvStore.get<unknown>("allowedResolutions");
  const allowedList = Array.isArray(allowed)
    ? allowed.map(function (value) {
        return String(value);
      })
    : [];
  const timeoutMs = Math.round(timeoutSecs) * 1000;

  const html = await requestHtml(providerContext, pageUrl, {
    timeoutMs: timeoutMs,
    retries: Math.round(retries),
    signal,
    headers: HTML_HEADERS,
  });

  const $ = providerContext.cheerio.load(html);
  const candidates = collectCandidates(html, $);

  // Merge the embedded player's mediaDefinitions (signed HLS master + MP4).
  // Only a real embed URL found in the page markup is used here; a viewkey-derived
  // URL carries no sources of its own, so it must not suppress the fallback below.
  const viewkey = viewKeyFromUrl(pageUrl);
  const embed = embedUrl(html) || (viewkey ? "https://www.pornhub.com/embed/" + viewkey : "");
  if (embed) {
    try {
      const embedHtml = await requestHtml(providerContext, embed, {
        timeoutMs: timeoutMs,
        retries: Math.round(retries),
        signal,
        headers: Object.assign({}, HTML_HEADERS, { Referer: pageUrl }),
      });
      const definitions = parseMediaDefinitions(embedHtml);
      for (let i = 0; i < definitions.length; i++) candidates.push(definitions[i]);
    } catch (e) {
      // Keep whatever the detail page already yielded.
    }
  }

  const streams: Stream[] = [];
  const seenLinks: Record<string, boolean> = {};

  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    if (candidate.type === "m3u8" && !includeHls) continue;
    if (seenLinks[candidate.link]) continue;
    seenLinks[candidate.link] = true;

    const quality = candidate.height ? String(candidate.height) : undefined;
    if (quality && allowedList.length && allowedList.indexOf(quality) === -1) continue;

    const stream: Stream = {
      server: candidate.type === "m3u8" ? BRAND + "-HLS" : BRAND,
      link: candidate.link,
      type: candidate.type,
    };
    if (quality) stream.quality = quality;
    streams.push(stream);
  }

  // Highest quality first for streaming; lowest first for downloads.
  streams.sort(function (a, b) {
    const aq = Number(a.quality) || 0;
    const bq = Number(b.quality) || 0;
    if (isDownload) return aq - bq;
    return bq - aq;
  });

  // Offer the embed to the user only when the page (or embed) actually yielded
  // playable sources; otherwise the single webview fallback below is returned so
  // the player never receives an entry that resolves to nothing.
  const embedStream = embedUrl(html);
  if (embedStream && streams.length && !isDownload) {
    streams.push({
      server: BRAND + "-Embed",
      link: embedStream,
      type: "webview",
      tag: "Embed",
    });
  }

  if (!streams.length) {
    return [
      {
        server: BRAND + "-Web",
        link: pageUrl || absUrl(baseUrl, pageUrl),
        type: "webview",
        tag: "Open in browser",
      },
    ];
  }

  return streams;
};
