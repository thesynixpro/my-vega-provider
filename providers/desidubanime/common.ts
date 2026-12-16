import type { ProviderContext } from "../types";

export const PROVIDER_ID = "desidubanime";
export const PROVIDER_NAME = "DesiDubAnime";
export const DEFAULT_BASE_URL = "https://www.desidubanime.me";
export const HOST = "desidubanime.me";

/**
 * Cloudflare evaluates the UA against the `cf_clearance` cookie, so every
 * request that carries the clearance cookie must use the WebView's own UA.
 * This value is only the fallback for browsers that cannot report one.
 */
export const DEFAULT_USER_AGENT =
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36";

const SESSION_KEY = "desidubanime.waf";
const NONCE_KEY = "desidubanime.searchNonce";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const NONCE_TTL_MS = 30 * 60 * 1000;

export function cleanText(value: unknown): string {
  return String(value == null ? "" : value)
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function absoluteUrl(value: unknown, base: string): string {
  const raw = cleanText(value);
  if (!raw || /^(javascript:|data:|mailto:|tel:|blob:)/i.test(raw)) return "";
  try {
    const url = new URL(raw, base);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    if (url.username || url.password) return "";
    return url.toString();
  } catch (_error) {
    return "";
  }
}

export function isDesiHost(value: string): boolean {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return host === HOST || host.endsWith("." + HOST);
  } catch (_error) {
    return false;
  }
}

export interface DesiSettings {
  baseUrl: string;
  timeoutMs: number;
  preferredAudio: string;
}

export async function readSettings(context: ProviderContext): Promise<DesiSettings> {
  let baseUrl = DEFAULT_BASE_URL;
  let timeoutMs = 25000;
  let preferredAudio = "any";
  try {
    const override = await context.kvStore.get<string>("baseUrlOverride");
    const candidate = absoluteUrl(override, DEFAULT_BASE_URL);
    if (candidate && isDesiHost(candidate)) baseUrl = candidate.replace(/\/+$/, "");
  } catch (_error) {
    // Missing or unsupported storage must not break browsing.
  }
  try {
    const seconds = await context.kvStore.get<number>("requestTimeoutSecs");
    if (typeof seconds === "number" && isFinite(seconds) && seconds >= 5 && seconds <= 90) {
      timeoutMs = Math.round(seconds) * 1000;
    }
  } catch (_error) {
    // Keep the default timeout.
  }
  try {
    const audio = await context.kvStore.get<string>("preferredAudio");
    if (audio === "dub" || audio === "sub" || audio === "any") preferredAudio = audio;
  } catch (_error) {
    // Keep the default preference.
  }
  return { baseUrl: baseUrl, timeoutMs: timeoutMs, preferredAudio: preferredAudio };
}

interface WafSession {
  cookie: string;
  userAgent: string;
  savedAt: number;
}

function browserHeaders(
  session: WafSession | null,
  baseUrl: string,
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
    Referer: referer || baseUrl + "/",
  };
  if (!ajax) {
    headers["Sec-Fetch-User"] = "?1";
    headers["Upgrade-Insecure-Requests"] = "1";
  }
  if (session && session.cookie) headers.Cookie = session.cookie;
  return headers;
}

async function readSession(context: ProviderContext): Promise<WafSession | null> {
  try {
    const session = await context.kvStore.get<WafSession>(SESSION_KEY);
    if (session && session.cookie && Date.now() - Number(session.savedAt || 0) < SESSION_TTL_MS) {
      return session;
    }
  } catch (_error) {
    // Fall through to a fresh challenge.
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

export function looksLikeChallenge(status: number, body: string): boolean {
  if (status !== 403 && status !== 503 && status !== 429) return false;
  return /cf_chl_opt|challenge-platform|Just a moment|cf-mitigated|Attention Required/i.test(body);
}

interface WebViewOutcome {
  session: WafSession | null;
  data: string;
  url: string;
}

async function solveChallenge(
  context: ProviderContext,
  url: string,
  baseUrl: string,
  timeoutMs: number,
): Promise<WebViewOutcome> {
  const outcome: WebViewOutcome = { session: null, data: "", url: url };
  if (typeof context.openWebView !== "function") return outcome;
  try {
    const result = await context.openWebView(url, {
      title: "DesiDubAnime verification",
      description:
        "Complete the Cloudflare check in this window once. Vega then reuses the clearance cookie for browsing.",
      headers: { Referer: baseUrl + "/" },
      waitForCookie: "cf_clearance",
      timeoutMs: Math.max(45000, timeoutMs * 2),
    });
    if (result && result.cookies) {
      outcome.session = {
        cookie: String(result.cookies),
        userAgent: cleanText(result.userAgent) || DEFAULT_USER_AGENT,
        savedAt: Date.now(),
      };
      await saveSession(context, outcome.session);
    }
    if (result && result.data && !looksLikeChallenge(200, result.data)) {
      outcome.data = String(result.data);
      outcome.url = absoluteUrl(result.url, url) || url;
    }
  } catch (_error) {
    // The user may dismiss the dialog; the caller degrades gracefully.
  }
  return outcome;
}

export interface PageResult {
  html: string;
  status: number;
  url: string;
}

async function getOnce(
  url: string,
  context: ProviderContext,
  settings: DesiSettings,
  session: WafSession | null,
  ajax: boolean,
  referer: string,
  signal?: AbortSignal,
): Promise<PageResult> {
  const response = await context.axios.get(url, {
    headers: browserHeaders(session, settings.baseUrl, referer, ajax),
    timeout: settings.timeoutMs,
    signal: signal,
    validateStatus: () => true,
  });
  const data = response.data;
  const html = typeof data === "string" ? data : String(data == null ? "" : JSON.stringify(data));
  const status = Number(response.status || 0);
  let finalUrl = url;
  const request = (response as any).request;
  if (request && request.res && request.res.responseUrl) finalUrl = String(request.res.responseUrl);
  return { html: html, status: status, url: finalUrl };
}

/** GET a page, transparently solving the Cloudflare check when it appears. */
export async function fetchPage(
  url: string,
  context: ProviderContext,
  settings: DesiSettings,
  options?: { signal?: AbortSignal; ajax?: boolean; referer?: string },
): Promise<PageResult> {
  const ajax = Boolean(options && options.ajax);
  const referer = (options && options.referer) || settings.baseUrl + "/";
  const signal = options && options.signal;
  let session = await readSession(context);
  let result = await getOnce(url, context, settings, session, ajax, referer, signal);
  if (!looksLikeChallenge(result.status, result.html)) return result;

  const solved = await solveChallenge(context, url, settings.baseUrl, settings.timeoutMs);
  if (solved.session) {
    session = solved.session;
    result = await getOnce(url, context, settings, session, ajax, referer, signal);
    if (!looksLikeChallenge(result.status, result.html)) return result;
  }
  if (solved.data) {
    return { html: solved.data, status: 200, url: solved.url };
  }
  return result;
}

/** GET a JSON endpoint using the same clearance session as page requests. */
export async function fetchJson(
  url: string,
  context: ProviderContext,
  settings: DesiSettings,
  referer?: string,
): Promise<any | null> {
  try {
    const page = await fetchPage(url, context, settings, {
      ajax: true,
      referer: referer || settings.baseUrl + "/",
    });
    if (!page.html) return null;
    if (looksLikeChallenge(page.status, page.html)) return null;
    return JSON.parse(page.html);
  } catch (_error) {
    return null;
  }
}

function encodeForm(fields: Record<string, string>): string {
  const parts: string[] = [];
  Object.keys(fields).forEach((key) => {
    parts.push(encodeURIComponent(key) + "=" + encodeURIComponent(String(fields[key])));
  });
  return parts.join("&");
}

/** POST a form to admin-ajax.php; Cloudflare is handled like any other page. */
export async function postForm(
  url: string,
  fields: Record<string, string>,
  context: ProviderContext,
  settings: DesiSettings,
  referer: string,
): Promise<any | null> {
  const body = encodeForm(fields);
  const headersFor = (session: WafSession | null): Record<string, string> => {
    const headers = browserHeaders(session, settings.baseUrl, referer, true);
    headers["Content-Type"] = "application/x-www-form-urlencoded; charset=UTF-8";
    headers["X-Requested-With"] = "XMLHttpRequest";
    headers.Origin = settings.baseUrl;
    return headers;
  };
  const send = async (session: WafSession | null): Promise<PageResult> => {
    const response = await context.axios.post(url, body, {
      headers: headersFor(session),
      timeout: settings.timeoutMs,
      validateStatus: () => true,
    });
    const data = response.data;
    const html = typeof data === "string" ? data : String(data == null ? "" : JSON.stringify(data));
    return { html: html, status: Number(response.status || 0), url: url };
  };
  try {
    let session = await readSession(context);
    let result = await send(session);
    if (looksLikeChallenge(result.status, result.html)) {
      const solved = await solveChallenge(context, referer, settings.baseUrl, settings.timeoutMs);
      if (solved.session) result = await send(solved.session);
    }
    if (!result.html || looksLikeChallenge(result.status, result.html)) return null;
    return JSON.parse(result.html);
  } catch (_error) {
    return null;
  }
}

/** The site signs search requests with a nonce printed in every page header. */
export async function getSearchNonce(
  context: ProviderContext,
  settings: DesiSettings,
  force: boolean,
): Promise<string> {
  if (!force) {
    try {
      const cached = await context.kvStore.get<{ value: string; at: number }>(NONCE_KEY);
      if (cached && cached.value && Date.now() - Number(cached.at || 0) < NONCE_TTL_MS) {
        return cached.value;
      }
    } catch (_error) {
      // Fall through to a fresh read.
    }
  }
  try {
    const page = await fetchPage(settings.baseUrl + "/", context, settings);
    const match = page.html.match(/"search_actions"\s*:\s*"([0-9a-zA-Z]+)"/);
    if (match) {
      try {
        await context.kvStore.set(NONCE_KEY, { value: match[1], at: Date.now() });
      } catch (_error) {
        // Caching is optional.
      }
      return match[1];
    }
  } catch (_error) {
    // The caller will fall back to the public REST search.
  }
  return "";
}

// ---------------------------------------------------------------------------
// Base64 helpers
//
// `data-embed-id` values are `base64(serverName):base64(iframeMarkup|url)`.
// The sandbox does not guarantee `atob`, so decoding is implemented locally.
// ---------------------------------------------------------------------------

const B64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function base64DecodeBytes(value: string): number[] {
  const text = String(value || "").replace(/-/g, "+").replace(/_/g, "/");
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (let i = 0; i < text.length; i += 1) {
    const char = text.charAt(i);
    if (char === "=") break;
    const index = B64_ALPHABET.indexOf(char);
    if (index < 0) continue;
    buffer = ((buffer << 6) | index) & 0xffffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 255);
    }
  }
  return bytes;
}

function utf8FromBytes(bytes: number[]): string {
  let text = "";
  for (let i = 0; i < bytes.length; ) {
    const first = bytes[i];
    if (first < 0x80) {
      text += String.fromCharCode(first);
      i += 1;
    } else if (first < 0xe0) {
      text += String.fromCharCode(((first & 31) << 6) | (bytes[i + 1] & 63));
      i += 2;
    } else if (first < 0xf0) {
      text += String.fromCharCode(
        ((first & 15) << 12) | ((bytes[i + 1] & 63) << 6) | (bytes[i + 2] & 63),
      );
      i += 3;
    } else {
      const codePoint =
        ((first & 7) << 18) |
        ((bytes[i + 1] & 63) << 12) |
        ((bytes[i + 2] & 63) << 6) |
        (bytes[i + 3] & 63);
      text += String.fromCodePoint(codePoint);
      i += 4;
    }
  }
  return text;
}

export function base64Decode(value: string): string {
  return utf8FromBytes(base64DecodeBytes(value));
}

export interface EmbedEntry {
  name: string;
  audio: string;
  payload: string;
}

/** Decode one `data-embed-id` attribute; unknown shapes are ignored. */
export function decodeEmbedId(value: string): EmbedEntry | null {
  const raw = cleanText(value);
  if (!raw) return null;
  const parts = raw.split(":");
  if (parts.length < 2) return null;
  const name = base64Decode(parts[0]);
  const payload = base64Decode(parts.slice(1).join(":"));
  if (!name || !payload) return null;
  let audio = "";
  const lower = name.toLowerCase();
  if (/dub$/.test(lower)) audio = "DUB";
  else if (/sub$/.test(lower)) audio = "SUB";
  return {
    name: name.replace(/(?:dub|sub)$/i, "") || name,
    audio: audio,
    payload: payload,
  };
}

/** Pull the first iframe src (or plain URL) out of a decoded embed payload. */
export function embedTarget(payload: string, baseUrl: string): string {
  const text = String(payload || "").replace(/\\\//g, "/");
  const iframe = text.match(/<iframe[^>]+src\s*=\s*['"]([^'"]+)['"]/i);
  if (iframe) return absoluteUrl(iframe[1], baseUrl);
  return absoluteUrl(text, baseUrl);
}

const MEDIA_PATTERN = /https?:\/\/[^\s"'\\<>]+?\.(?:m3u8|mp4)(?:\?[^\s"'\\<>]*)?/gi;

/** Collect direct media URLs from an embed page (handles escaped JSON). */
export function extractMediaUrls(html: string, baseUrl: string): string[] {
  const text = String(html || "").replace(/\\\//g, "/");
  const found: string[] = [];
  MEDIA_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = MEDIA_PATTERN.exec(text)) !== null) {
    const url = absoluteUrl(match[0], baseUrl);
    if (url && found.indexOf(url) < 0) found.push(url);
  }
  return found;
}

export function originOf(url: string): string {
  try {
    return new URL(url).origin + "/";
  } catch (_error) {
    return "";
  }
}
