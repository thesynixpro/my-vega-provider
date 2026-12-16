import { Stream, ProviderContext } from "../types";
import {
  BRAND,
  DEFAULT_BASE_URL,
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
  requestJson,
  resolveBaseUrl,
} from "./common";

// Pornhub playback resolver.
//
// The full video is delivered through the player's `flashvars.mediaDefinitions`
// list, which lives in the detail page's inline `flashvars_<id>` object and in
// the `/embed/<viewkey>` page. Each entry carries the new-style keys:
//   - `quality`   resolution in px (number, numeric string, or an array)
//   - `format`    "hls" | "mp4"
//   - `videoUrl`  a signed `.m3u8`/`.mp4`, or a `.../video/get_media` endpoint
//                 that returns a JSON list of real file URLs.
//
// The page's `og:video` / JSON-LD `contentUrl` is deliberately NOT used as a
// primary source: on PornHub it points at the `_fb.mp4` Facebook share preview
// (a silent ~9 second clip), which played as a short "preview" in the player.
// It is kept as a last-resort candidate only, and `get_media` endpoints are
// resolved so the real renditions are returned instead.
//
// Every signature (`validfrom` / `validto` / `hash`) is time limited, so this
// function always re-fetches rather than caching URLs. When nothing resolves the
// original page is returned as a webview fallback - no link is ever invented.

interface Candidate {
  link: string;
  type: string;
  height: number;
  // 2 = player mediaDefinitions, 1 = og / JSON-LD / inline fallback.
  tier: number;
  headers?: Record<string, string>;
}

const VIDEO_HEADERS: Record<string, string> = {
  "User-Agent": HTML_HEADERS["User-Agent"],
  Referer: DEFAULT_BASE_URL + "/",
  Origin: DEFAULT_BASE_URL,
  Accept: "*/*",
};

function scoreHeightFromUrl(url: string): number {
  const named = url.match(/(\d{3,4})[pP][_.-]/) || url.match(/(\d{3,4})P_/);
  if (named) return Number(named[1]);
  const bare = url.match(/(\d{3,4})p\b/);
  return bare ? Number(bare[1]) : 0;
}

// A `quality` value may be a number, a numeric string, or an array of them
// (PornHub emits `quality: [1080, 720, 480, 240]` for one entry).
function heightFromQuality(value: unknown): number {
  if (Array.isArray(value)) {
    let best = 0;
    for (let i = 0; i < value.length; i++) {
      const candidate = Number(value[i]) || 0;
      if (candidate > best) best = candidate;
    }
    return best;
  }
  const direct = Number(value);
  return Number.isFinite(direct) && direct > 0 ? Math.round(direct) : 0;
}

function viewKeyFromUrl(url: string): string {
  const query = url.match(/[?&]viewkey=([A-Za-z0-9]+)/i);
  if (query) return query[1];
  const path = url.match(/\/(?:view_video\.php|embed)\/([A-Za-z0-9]+)/i);
  return path ? path[1] : "";
}

// The `validfrom`/`validto` window is seconds since the epoch; a URL whose
// window has already closed is dead and must be dropped. `remaining` lets a
// caller keep the freshest of several mirrored URLs.
function validateLink(url: string): { link: string; remaining: number; hasWindow: boolean } {
  const from = url.match(/[?&]validfrom=(\d+)/i);
  const to = url.match(/[?&]validto=(\d+)/i);
  const now = Math.floor(Date.now() / 1000);
  if (to && Number(to[1]) <= now) return { link: url, remaining: 0, hasWindow: true };
  if (from && to) {
    return { link: url, remaining: Number(to[1]) - now, hasWindow: true };
  }
  return { link: url, remaining: 0, hasWindow: false };
}

function isPreviewUrl(url: string): boolean {
  // `_fb.mp4` is the Facebook link-preview clip (~9s); `_preview`/`preview.mp4`
  // are hover previews. Neither is the full video.
  return /_fb\.mp4/i.test(url) || /[_-]preview\.(?:mp4|webm)/i.test(url) || /\/preview\//i.test(url);
}

function collectCandidates(html: string, $: any): Candidate[] {
  const candidates: Candidate[] = [];
  const seen: Record<string, boolean> = {};

  const push = function (value: unknown, type: string, tier: number): void {
    const clean = normalizeTitle(decodeEntities(value));
    if (!clean || !/^https?:\/\//i.test(clean)) return;
    if (isPreviewUrl(clean)) return;
    if (seen[clean]) return;
    seen[clean] = true;
    candidates.push({
      link: clean,
      type: /\.m3u8/i.test(clean) ? "m3u8" : type,
      height: scoreHeightFromUrl(clean),
      tier: tier,
    });
  };

  push(metaContent($, "og:video:secure_url"), "mp4", 1);
  push(metaContent($, "og:video"), "mp4", 1);

  // JSON-LD contentUrl (also a `_fb.mp4` preview on current pages).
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
          push(entry.contentUrl, "mp4", 1);
        }
        if (entry && Array.isArray(entry["@graph"])) {
          for (let g = 0; g < entry["@graph"].length; g++) {
            const node = entry["@graph"][g];
            if (node && node["@type"] === "VideoObject" && node.contentUrl) {
              push(node.contentUrl, "mp4", 1);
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
    push(match[0].replace(/\\\//g, "/"), "mp4", 1);
    match = mp4Pattern.exec(html);
  }

  return candidates;
}

function embedUrl(html: string): string {
  const match = html.match(/https?:\/\/(?:www\.|m\.)?pornhub\.com\/embed\/[A-Za-z0-9]+/i);
  return match ? match[0] : "";
}

// Extracts and parses the `mediaDefinitions` array from a page's inline
// flashvars blob. Handles the `\/` and `\u0026` escaping used in the literal.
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

  const block = html.slice(start, end + 1).replace(/\\\//g, "/").replace(/\\u0026/gi, "&");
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
    const height = heightFromQuality(entry.quality) || Number(entry.height) || 0;
    out.push({
      link: url,
      type: /\.m3u8/i.test(url) || format === "hls" ? "m3u8" : "mp4",
      height: height,
      tier: 2,
      headers: /get_media|\/video\//i.test(url) ? undefined : VIDEO_HEADERS,
    });
  }
  return out;
}

// The `.../video/get_media` endpoints return a JSON list of the real files. The
// call is unsigned (no session/cookies needed), so a plain GET resolves it.
async function resolveEndpoint(
  providerContext: ProviderContext,
  url: string,
  options: { timeoutMs: number; retries: number; signal?: AbortSignal },
): Promise<Candidate[]> {
  const out: Candidate[] = [];
  try {
    const data = await requestJson(providerContext, url, {
      timeoutMs: options.timeoutMs,
      retries: options.retries,
      signal: options.signal,
    });
    const list = Array.isArray(data) ? data : [];
    const seen: Record<string, boolean> = {};
    for (let i = 0; i < list.length; i++) {
      const media = list[i];
      if (!media || typeof media !== "object") continue;
      const link = typeof media.videoUrl === "string" ? media.videoUrl.trim() : "";
      if (!link || !/^https?:\/\//i.test(link) || seen[link]) continue;
      seen[link] = true;
      const format = typeof media.format === "string" ? media.format.toLowerCase() : "";
      out.push({
        link: link,
        type: /\.m3u8/i.test(link) || format === "hls" ? "m3u8" : /\.mp4(\?|$)/i.test(link) ? "mp4" : "mp4",
        height: heightFromQuality(media.quality) || Number(media.height) || scoreHeightFromUrl(link),
        tier: 2,
        headers: VIDEO_HEADERS,
      });
    }
  } catch (e) {
    // Endpoint may be a trap / serve HTML; ignore and keep other candidates.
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
  const includeEmbedPlayer = await readBoolSetting(providerContext, "includeEmbedPlayer", true);
  const allowed = await providerContext.kvStore.get<unknown>("allowedResolutions");
  const allowedList = Array.isArray(allowed)
    ? allowed.map(function (value) {
        return String(value);
      })
    : [];
  const preferredRaw = await providerContext.kvStore.get<unknown>("preferredQuality");
  const preferredNumber = Number(preferredRaw);
  const preferredHeight =
    Number.isFinite(preferredNumber) && preferredNumber > 0 ? Math.round(preferredNumber) : 0;
  const timeoutMs = Math.round(timeoutSecs) * 1000;
  const retryCount = Math.round(retries);

  const html = await requestHtml(providerContext, pageUrl, {
    timeoutMs: timeoutMs,
    retries: retryCount,
    signal,
    headers: HTML_HEADERS,
  });

  const $ = providerContext.cheerio.load(html);
  let candidates = collectCandidates(html, $);

  // The detail page carries the same flashvars.mediaDefinitions the player uses.
  const pageDefinitions = parseMediaDefinitions(html);
  for (let i = 0; i < pageDefinitions.length; i++) candidates.push(pageDefinitions[i]);

  // Merge the embedded player's mediaDefinitions (signed HLS master + MP4).
  // Only a real embed URL found in the page markup is used here; a viewkey-derived
  // URL carries no sources of its own, so it must not suppress the fallback below.
  const viewkey = viewKeyFromUrl(pageUrl);
  const embed = embedUrl(html) || (viewkey ? DEFAULT_BASE_URL + "/embed/" + viewkey : "");
  if (embed) {
    try {
      const embedHtml = await requestHtml(providerContext, embed, {
        timeoutMs: timeoutMs,
        retries: retryCount,
        signal,
        headers: Object.assign({}, HTML_HEADERS, { Referer: pageUrl }),
      });
      const definitions = parseMediaDefinitions(embedHtml);
      for (let i = 0; i < definitions.length; i++) candidates.push(definitions[i]);
    } catch (e) {
      // Keep whatever the detail page already yielded.
    }
  }

  // Drop dead (expired) links and, when a URL is mirrored with several validity
  // windows, keep only the freshest copy.
  const byLink: Record<string, Candidate> = {};
  const order: string[] = [];
  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    const verdict = validateLink(candidate.link);
    if (verdict.hasWindow && verdict.remaining <= 0) continue;
    const existing = byLink[candidate.link];
    if (existing) {
      // Same URL seen twice: keep the stronger (player definitions) classification.
      if ((candidate.tier || 0) > (existing.tier || 0)) byLink[candidate.link] = candidate;
      continue;
    }
    byLink[candidate.link] = candidate;
    order.push(candidate.link);
  }
  const live: Candidate[] = [];
  for (let i = 0; i < order.length; i++) live.push(byLink[order[i]]);

  // Resolve `video/get_media` endpoints into their real file URLs.
  const resolved: Candidate[] = [];
  for (let i = 0; i < live.length; i++) {
    const candidate = live[i];
    if (/\/video\/get_media\b/i.test(candidate.link)) {
      const files = await resolveEndpoint(providerContext, candidate.link, {
        timeoutMs: timeoutMs,
        retries: retryCount,
        signal,
      });
      for (let j = 0; j < files.length; j++) resolved.push(files[j]);
    } else {
      resolved.push(candidate);
    }
  }

  const entries: { stream: Stream; tier: number; height: number }[] = [];
  const seenLinks: Record<string, boolean> = {};
  for (let i = 0; i < resolved.length; i++) {
    const candidate = resolved[i];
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
    if (candidate.headers) stream.headers = candidate.headers;
    entries.push({ stream: stream, tier: candidate.tier, height: candidate.height });
  }

  // Rank player mediaDefinitions (tier 2) above the OG/JSON-LD fallback (tier 1),
  // then highest quality first for streaming, lowest first for downloads.
  entries.sort(function (a, b) {
    if (a.tier !== b.tier) return b.tier - a.tier;
    if (preferredHeight) {
      const aPref = a.height === preferredHeight ? 1 : 0;
      const bPref = b.height === preferredHeight ? 1 : 0;
      if (aPref !== bPref) return bPref - aPref;
    }
    if (isDownload) return a.height - b.height;
    return b.height - a.height;
  });
  const streams: Stream[] = entries.map(function (entry) {
    return entry.stream;
  });

  // Offer the embed to the user only when the page (or embed) actually yielded
  // playable sources; otherwise the single webview fallback below is returned so
  // the player never receives an entry that resolves to nothing.
  const embedStream = embedUrl(html);
  if (includeEmbedPlayer && embedStream && streams.length && !isDownload) {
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