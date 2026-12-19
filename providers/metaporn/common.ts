import type { ProviderContext } from "../types";

export const PROVIDER_ID = "metaporn";
export const PROVIDER_NAME = "MetaPorn";
export const DEFAULT_BASE_URL = "https://www.metaporn.com";
export const HOST = "metaporn.com";

/**
 * Cloudflare fingerprints the TLS handshake rather than just the headers, so a
 * plain Node request is challenged even with a complete browser header set.
 * Every request therefore advertises the mobile Chrome UA used by the site's
 * own pages and is retried before any WebView is offered to the user.
 */
export const DEFAULT_USER_AGENT =
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36";

const SESSION_KEY = "metaporn.waf";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function cleanText(value: unknown): string {
  return String(value == null ? "" : value)
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, " ")
    .trim();
}

export function absoluteUrl(value: unknown, base: string): string {
  const raw = cleanText(value);
  if (!raw || /^(javascript:|data:|mailto:|tel:|blob:)/i.test(raw)) return "";
  try {
    const url = new URL(raw, base || DEFAULT_BASE_URL);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    if (url.username || url.password) return "";
    return url.toString();
  } catch (_error) {
    return "";
  }
}

export function isMetaHost(value: string): boolean {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return host === HOST || host.endsWith("." + HOST);
  } catch (_error) {
    return false;
  }
}

export interface MetaSettings {
  baseUrl: string;
  timeoutMs: number;
  preferredQuality: string;
  allowedResolutions: string[];
}

export async function readSettings(context: ProviderContext): Promise<MetaSettings> {
  const settings: MetaSettings = {
    baseUrl: DEFAULT_BASE_URL,
    timeoutMs: 25000,
    preferredQuality: "auto",
    allowedResolutions: ["2160", "1440", "1080", "720", "480", "360", "240"],
  };
  try {
    const override = await context.kvStore.get<string>("baseUrlOverride");
    const candidate = absoluteUrl(override, DEFAULT_BASE_URL);
    if (candidate && isMetaHost(candidate)) settings.baseUrl = stripTrailingSlash(candidate);
  } catch (_error) {
    // Missing or unsupported storage must not break browsing.
  }
  try {
    const seconds = await context.kvStore.get<number>("requestTimeoutSecs");
    if (typeof seconds === "number" && isFinite(seconds) && seconds >= 5 && seconds <= 90) {
      settings.timeoutMs = Math.round(seconds) * 1000;
    }
  } catch (_error) {
    // Keep the default timeout.
  }
  try {
    const quality = await context.kvStore.get<string>("preferredQuality");
    if (quality && /^(auto|2160|1440|1080|720|480|360|240)$/.test(quality)) {
      settings.preferredQuality = quality;
    }
  } catch (_error) {
    // Keep the default preference.
  }
  try {
    const allowed = await context.kvStore.get<string[]>("allowedResolutions");
    if (Array.isArray(allowed) && allowed.length) {
      const cleaned = allowed
        .map((value) => String(value))
        .filter((value) => /^(2160|1440|1080|720|480|360|240)$/.test(value));
      if (cleaned.length) settings.allowedResolutions = cleaned;
    }
  } catch (_error) {
    // Keep the default list.
  }
  return settings;
}

export function stripTrailingSlash(value: string): string {
  return String(value || "").replace(/\/+$/, "");
}

export function looksLikeChallenge(status: number, body: string): boolean {
  if (status !== 403 && status !== 503 && status !== 429) return false;
  return /cf_chl_opt|challenge-platform|Just a moment|cf-mitigated|Attention Required|Enable JavaScript and cookies/i.test(
    body,
  );
}

interface WafSession {
  cookie: string;
  userAgent: string;
  savedAt: number;
}

async function readSession(context: ProviderContext): Promise<WafSession | null> {
  try {
    const session = await context.kvStore.get<WafSession>(SESSION_KEY);
    if (session && session.cookie && Date.now() - Number(session.savedAt || 0) < SESSION_TTL_MS) {
      return session;
    }
  } catch (_error) {
    // Fall through to a fresh request.
  }
  return null;
}

async function saveSession(context: ProviderContext, session: WafSession): Promise<void> {
  try {
    await context.kvStore.set(SESSION_KEY, session);
  } catch (_error) {
    // A read-only store still lets the current call continue.
  }
}

export function browserHeaders(
  session: WafSession | null,
  referer: string,
  ajax: boolean,
): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: ajax
      ? "application/json, text/javascript, */*; q=0.01"
      : "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "User-Agent": (session && session.userAgent) || DEFAULT_USER_AGENT,
    "sec-ch-ua": '"Chromium";v="158", "Not?A_Brand";v="24"',
    "sec-ch-ua-mobile": "?1",
    "sec-ch-ua-platform": '"Android"',
    "Sec-Fetch-Dest": ajax ? "empty" : "document",
    "Sec-Fetch-Mode": ajax ? "cors" : "navigate",
    "Sec-Fetch-Site": ajax ? "same-origin" : "none",
    Referer: referer || DEFAULT_BASE_URL + "/",
  };
  if (!ajax) {
    headers["Sec-Fetch-User"] = "?1";
    headers["Upgrade-Insecure-Requests"] = "1";
  }
  if (session && session.cookie) headers.Cookie = session.cookie;
  return headers;
}

export interface PageResult {
  html: string;
  status: number;
  url: string;
}

function responseUrl(response: any, fallback: string): string {
  const request = response && response.request;
  if (request && request.res && request.res.responseUrl) return String(request.res.responseUrl);
  return fallback;
}

async function getOnce(
  url: string,
  context: ProviderContext,
  settings: MetaSettings,
  session: WafSession | null,
  ajax: boolean,
  referer: string,
  signal?: AbortSignal,
): Promise<PageResult> {
  const response = await context.axios.get(url, {
    headers: browserHeaders(session, referer, ajax),
    timeout: settings.timeoutMs,
    signal: signal,
    validateStatus: () => true,
    maxRedirects: 5,
  });
  const data = response.data;
  const html = typeof data === "string" ? data : String(data == null ? "" : JSON.stringify(data));
  return {
    html: html,
    status: Number(response.status || 0),
    url: responseUrl(response, url),
  };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * GET a page with browser headers. Cloudflare challenges are retried with a
 * backoff (the challenge is per-connection, so a fresh request usually passes);
 * if the first-party site still refuses, the user can complete the check once in
 * Vega's WebView and the clearance cookie is reused afterwards.
 */
export async function fetchPage(
  url: string,
  context: ProviderContext,
  settings: MetaSettings,
  options?: { signal?: AbortSignal; ajax?: boolean; referer?: string; firstParty?: boolean },
): Promise<PageResult> {
  const ajax = Boolean(options && options.ajax);
  const referer = (options && options.referer) || settings.baseUrl + "/";
  const firstParty = options && options.firstParty !== undefined ? options.firstParty : isMetaHost(url);
  const signal = options && options.signal;
  let session = await readSession(context);
  let result: PageResult = { html: "", status: 0, url: url };

  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (signal && signal.aborted) break;
    try {
      result = await getOnce(url, context, settings, session, ajax, referer, signal);
    } catch (_error) {
      // A transport error is worth one more try before giving up.
      result = { html: "", status: 0, url: url };
    }
    if (result.status && !looksLikeChallenge(result.status, result.html)) return result;
    await sleep(700 * (attempt + 1));
  }

  const challenged = looksLikeChallenge(result.status, result.html);
  if (!firstParty || (!challenged && result.status)) return result;

  // User-mediated fallback: no challenge is solved or bypassed by provider code.
  if (typeof context.openWebView !== "function") return result;
  try {
    const web = await context.openWebView(url, {
      title: PROVIDER_NAME + " verification",
      description:
        "The site asked for a browser check. Complete it in this window once; Vega then reuses the clearance cookie for browsing.",
      headers: { Referer: referer },
      timeoutMs: Math.max(45000, settings.timeoutMs * 2),
    });
    if (web && web.cookies && !session) {
      const next: WafSession = {
        cookie: String(web.cookies),
        userAgent: cleanText(web.userAgent) || DEFAULT_USER_AGENT,
        savedAt: Date.now(),
      };
      await saveSession(context, next);
      session = next;
    }
    if (web && web.data && !looksLikeChallenge(200, web.data)) {
      return { html: String(web.data), status: 200, url: absoluteUrl(web.url, url) || url };
    }
    if (session && session.cookie) {
      const retry = await getOnce(url, context, settings, session, ajax, referer, signal);
      if (!looksLikeChallenge(retry.status, retry.html)) return retry;
    }
  } catch (_error) {
    // The user may dismiss the dialog; the caller degrades gracefully.
  }
  return result;
}

// ---------------------------------------------------------------------------
// `/out/?l=...` decoding
//
// Every catalogue card points at MetaPorn's own redirect, whose `l` parameter
// is a base64 blob that embeds the destination tube URL as plain text. Decoding
// it locally means the adapter never has to request the redirect (which is
// itself challenge-protected) and keeps every link inside this provider.
// ---------------------------------------------------------------------------

const URL_SAFE = /^[A-Za-z0-9._~%!$&'()*+,;=:@/?#-]+$/;

function decodeBase64Text(value: string): string {
  const text = value.replace(/-/g, "+").replace(/_/g, "/");
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (let i = 0; i < text.length; i += 1) {
    const char = text.charAt(i);
    if (char === "=") break;
    const index = alphabet.indexOf(char);
    if (index < 0) continue;
    buffer = (buffer << 6) | index;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 255);
    }
  }
  let out = "";
  for (let i = 0; i < bytes.length; i += 1) out += String.fromCharCode(bytes[i]);
  return out;
}

/** Destination URL embedded in a MetaPorn `/out/?l=` link, or "" when unreadable. */
export function decodeOutLink(href: unknown): string {
  const raw = cleanText(href).replace(/&amp;/gi, "&");
  const match = raw.match(/[?&]l=([^&]+)/);
  if (!match) return "";
  let encoded = match[1];
  try {
    encoded = decodeURIComponent(encoded);
  } catch (_error) {
    // Keep the raw value when it contains a malformed escape.
  }
  const marker = encoded.indexOf("aHR0c");
  const start = marker >= 0 ? marker : 0;
  const decoded = decodeBase64Text(encoded.slice(start));
  const found = decoded.match(/https?:\/\/[\x21-\x7e]+/);
  if (!found) return "";
  let url = found[0];
  while (url.length && !URL_SAFE.test(url)) url = url.slice(0, -1);
  return url;
}

/**
 * The destination a card leads to: a decoded link when the card is a MetaPorn
 * redirect, otherwise the URL itself (a plain target link).
 */
export function targetUrl(link: string, baseUrl: string): string {
  const absolute = absoluteUrl(link, baseUrl);
  if (!absolute) return "";
  if (!isMetaHost(absolute)) return absolute;
  if (!/\/out\//i.test(new URL(absolute).pathname)) return absolute;
  return decodeOutLink(absolute);
}

/**
 * MetaPorn's thumbnail CDN address for a card (`c1.ttcache.com/thumbnail/<id>/…`).
 * The id lives in the first base64 segment of `l`, which makes it available as a
 * poster fallback for `getMeta` without a second request.
 */
export function publicIdFromLink(link: string): string {
  const absolute = absoluteUrl(link, DEFAULT_BASE_URL);
  if (!absolute || !isMetaHost(absolute)) return "";
  const match = absolute.match(/[?&]l=([^&]+)/);
  if (!match) return "";
  let encoded = match[1];
  try {
    encoded = decodeURIComponent(encoded);
  } catch (_error) {
    // Keep the raw value when it contains a malformed escape.
  }
  const first = encoded.split("/")[0] || "";
  const found = decodeBase64Text(first).match(/[A-Za-z0-9]{8,16}/);
  return found ? found[0] : "";
}

export function thumbnailUrl(publicId: string): string {
  const id = cleanText(publicId);
  if (!/^[A-Za-z0-9]{8,16}$/.test(id)) return "";
  return "https://c1.ttcache.com/thumbnail/" + id + "/288x162/poster-1280.jpg";
}

/**
 * Destination of a link: decoded locally when the link is a MetaPorn redirect.
 * If the `l` blob cannot be read (the site re-encodes it), the redirect itself
 * is followed once so playback and metadata keep working.
 */
export async function resolveTarget(
  link: string,
  context: ProviderContext,
  settings: MetaSettings,
  signal?: AbortSignal,
): Promise<string> {
  const absolute = absoluteUrl(link, settings.baseUrl);
  if (!absolute) return "";
  if (!isMetaHost(absolute)) return absolute;
  if (!/\/out\//i.test(new URL(absolute).pathname)) return absolute;
  const decoded = decodeOutLink(absolute);
  if (decoded) return decoded;
  try {
    const page = await fetchPage(absolute, context, settings, { signal: signal, referer: settings.baseUrl + "/" });
    if (page.url && page.url !== absolute && !isMetaHost(page.url)) return page.url;
  } catch (_error) {
    // A failed redirect read simply yields no destination.
  }
  return "";
}

/** Host of a destination URL, used for stream labels and referer headers. */
export function hostLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch (_error) {
    return "";
  }
}

/** Sorts resolved streams by the user's quality preference (best first). */
export function qualityRank(quality: string, settings: MetaSettings): number {
  const order =
    settings.preferredQuality === "auto"
      ? ["2160", "1440", "1080", "720", "480", "360", "240"]
      : [settings.preferredQuality, "2160", "1440", "1080", "720", "480", "360", "240"];
  const index = order.indexOf(String(quality || ""));
  return index < 0 ? order.length : index;
}

/** Resolution declared in a media URL (`/720.mp4`, `_1080.mp4`, `240.mp4`). */
export function qualityFromUrl(url: string): string {
  const match = String(url).match(/(?:^|[/_-])(\d{3,4})p?\.mp4\/?\s*(?:\?|$)/i);
  if (!match) return "";
  const value = match[1];
  if (/^(144|240|360|480|576|720|1080|1440|2160)$/.test(value)) return value;
  // Some CDNs name the file after the pixel width instead of the height.
  const byWidth: Record<string, string> = {
    "426": "240",
    "640": "360",
    "854": "480",
    "960": "540",
    "1280": "720",
    "1920": "1080",
    "2560": "1440",
    "3840": "2160",
  };
  return byWidth[value] || value;
}
