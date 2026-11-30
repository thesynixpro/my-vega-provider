import { ProviderContext } from "../types";
import {
  heAesGcmOpen,
  heAesGcmSeal,
  heB64UrlDecode,
  heB64UrlEncode,
  heRandomBytes,
  heSha256Bytes,
  heSha256Hex,
  heUtf8Decode,
  heUtf8Encode,
} from "./crypto";

// Shared helpers for the Hanime provider.
//
// This file is intentionally dependency-free: it only touches the injected
// `providerContext` (axios + cheerio + kvStore). esbuild inlines it into each
// provider module (posts/meta/stream), so it never lands in its own dist file
// and never becomes a runtime import.

export const DEFAULT_BASE_URL = "https://hanime.tv";
export const DEFAULT_TIMEOUT_SECS = 20;
export const DEFAULT_RETRIES = 2;
export const BRAND = "Hanime";
export const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0";

export const HTML_HEADERS: Record<string, string> = {
  "User-Agent": USER_AGENT,
  "Accept-Language": "en-US,en;q=0.9",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
};

export const JSON_HEADERS: Record<string, string> = {
  "User-Agent": USER_AGENT,
  "Accept-Language": "en-US,en;q=0.9",
  Accept: "application/json, text/plain, */*",
};

export function clampPage(page: unknown): number {
  const value = Math.floor(Number(page));
  return Number.isFinite(value) && value > 0 ? value : 1;
}

export function resolveBaseUrl(override: unknown): string {
  if (typeof override === "string" && /^https?:\/\//i.test(override.trim())) {
    return override.trim().replace(/\/+$/, "");
  }
  return DEFAULT_BASE_URL;
}

export function absUrl(baseUrl: string, value: unknown): string {
  const url = String(value == null ? "" : value).trim();
  if (!url) return "";
  if (/^https?:\/\//i.test(url)) return url;
  if (url.indexOf("//") === 0) return "https:" + url;
  return baseUrl + (url.charAt(0) === "/" ? url : "/" + url);
}

export function normalizeTitle(value: unknown): string {
  return String(value == null ? "" : value)
    .replace(/\s+/g, " ")
    .trim();
}

export function firstNonEmpty(values: unknown[]): string {
  for (let i = 0; i < values.length; i++) {
    const value = values[i];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#039;": "'",
  "&#39;": "'",
  "&apos;": "'",
  "&nbsp;": " ",
  "&hellip;": "...",
  "&mdash;": "-",
  "&ndash;": "-",
  "&rsquo;": "'",
  "&lsquo;": "'",
  "&ldquo;": '"',
  "&rdquo;": '"',
};

// Decodes the handful of HTML entities the target sites emit in titles.
export function decodeEntities(value: unknown): string {
  return String(value == null ? "" : value)
    .replace(/&#(\d+);/g, function (_match, digits: string) {
      return String.fromCharCode(Number(digits));
    })
    .replace(/&#x([0-9a-f]+);/gi, function (_match, hex: string) {
      return String.fromCharCode(parseInt(hex, 16));
    })
    .replace(/&[a-z#0-9]+;/gi, function (match) {
      const mapped = ENTITIES[match.toLowerCase()];
      return mapped === undefined ? match : mapped;
    });
}

export function stripTags(value: unknown): string {
  return decodeEntities(String(value == null ? "" : value).replace(/<[^>]*>/g, " "));
}

export function dedupePosts<T extends { link: string }>(posts: T[]): T[] {
  const seen: Record<string, boolean> = {};
  const out: T[] = [];
  for (let i = 0; i < posts.length; i++) {
    const link = posts[i].link;
    if (!link || seen[link]) continue;
    seen[link] = true;
    out.push(posts[i]);
  }
  return out;
}

// Walks up from an anchor to the nearest listing container.
export function nearestBlock($: any, anchor: any): any {
  let node = anchor;
  for (let i = 0; i < 8 && node && node.length; i++) {
    const className = String(node.attr("class") || "");
    if (/thumb-block|video-block|video-thumb|videobox|mbcontent/i.test(className)) {
      return node;
    }
    node = node.parent();
  }
  return anchor.parent();
}

export async function readNumberSetting(
  providerContext: ProviderContext,
  key: string,
  fallback: number,
): Promise<number> {
  try {
    const value = await providerContext.kvStore.get<unknown>(key);
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  } catch (e) {
    return fallback;
  }
}

export async function readBoolSetting(
  providerContext: ProviderContext,
  key: string,
  fallback: boolean,
): Promise<boolean> {
  try {
    const value = await providerContext.kvStore.get<unknown>(key);
    return typeof value === "boolean" ? value : fallback;
  } catch (e) {
    return fallback;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface RequestOptions {
  timeoutMs?: number;
  retries?: number;
  signal?: AbortSignal;
  headers?: Record<string, string>;
  responseType?: "text" | "json";
}

// Fetches a page or JSON endpoint with a small retry/backoff loop. Only the
// injected axios instance is used.
export async function request(
  providerContext: ProviderContext,
  url: string,
  options: RequestOptions = {},
): Promise<any> {
  const timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_SECS * 1000;
  const retries = typeof options.retries === "number" ? options.retries : DEFAULT_RETRIES;
  const headers = options.headers || HTML_HEADERS;
  let lastError: unknown = null;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await providerContext.axios.get(url, {
        headers,
        timeout: timeoutMs,
        signal: options.signal,
      });
      const data = response.data;
      if (data == null) throw new Error("Empty response body");
      if (options.responseType === "json") {
        if (typeof data === "object") return data;
        return JSON.parse(String(data));
      }
      const text = typeof data === "string" ? data : JSON.stringify(data);
      if (text.length < 50) throw new Error("Empty or truncated response body");
      return text;
    } catch (error) {
      lastError = error;
      if (attempt < retries) {
        await sleep(400 * (attempt + 1));
      }
    }
  }

  const message = lastError instanceof Error ? lastError.message : String(lastError);
  throw new Error(BRAND + " request failed for " + url + ": " + message);
}

export async function requestHtml(
  providerContext: ProviderContext,
  url: string,
  options: RequestOptions = {},
): Promise<string> {
  return request(providerContext, url, options);
}

export async function requestJson(
  providerContext: ProviderContext,
  url: string,
  options: RequestOptions = {},
): Promise<any> {
  const merged: RequestOptions = Object.assign({}, options, {
    responseType: "json",
    headers: options.headers || JSON_HEADERS,
  });
  return request(providerContext, url, merged);
}

// Parses "12:34", "1:02:03", "12 min", "42 sec" and plain seconds into seconds.
export function parseDurationSeconds(value: unknown): number {
  const text = normalizeTitle(value);
  if (!text) return 0;
  const clock = text.match(/(\d{1,3}):(\d{2})(?::(\d{2}))?/);
  if (clock) {
    const parts = clock[0].split(":").map(function (part) {
      return Number(part);
    });
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return parts[0] * 60 + parts[1];
  }
  const hours = text.match(/(\d+)\s*h(?:our|r)?\b/i);
  const minutes = text.match(/(\d+)\s*mi?n(?:ute)?\b/i);
  const secs = text.match(/(\d+)\s*s(?:ec|econd)?\b/i);
  if (hours || minutes || secs) {
    return (
      (hours ? Number(hours[1]) : 0) * 3600 +
      (minutes ? Number(minutes[1]) : 0) * 60 +
      (secs ? Number(secs[1]) : 0)
    );
  }
  const direct = Number(text);
  return Number.isFinite(direct) && direct > 0 ? Math.round(direct) : 0;
}

// Parses ISO-8601 durations such as "PT16M21S" or "P0DT0H8M9S" into seconds.
export function parseIsoDuration(value: unknown): number {
  const text = String(value == null ? "" : value).trim();
  if (!text) return 0;
  const match = text.match(
    /P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?/i,
  );
  if (!match) return 0;
  const total =
    Number(match[1] || 0) * 86400 +
    Number(match[2] || 0) * 3600 +
    Number(match[3] || 0) * 60 +
    Math.round(Number(match[4] || 0));
  return total > 0 ? total : 0;
}

export function formatDuration(seconds: number): string {
  if (!seconds) return "";
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  if (hours) return hours + "h " + String(minutes).padStart(2, "0") + "m";
  return minutes + "m " + String(secs).padStart(2, "0") + "s";
}

// Rounded human duration used for listing tags (e.g. "12 min").
export function durationLabel(seconds: number): string {
  if (!seconds) return "";
  if (seconds >= 3600) return Math.round((seconds / 3600) * 10) / 10 + " h";
  return Math.max(1, Math.round(seconds / 60)) + " min";
}

export function metaContent($: any, property: string): string {
  const node = $('meta[property="' + property + '"]').first();
  if (node.attr("content")) return String(node.attr("content"));
  const named = $('meta[name="' + property + '"]').first();
  return named.attr("content") ? String(named.attr("content")) : "";
}

// ---------------------------------------------------------------------------
// Signed player handshake (Hanime 2026-11 Astro/Vue rebuild)
//
// Playback is no longer served from a documented public JSON endpoint. The page
// embeds a Vue player island that asks `auth.hanime.tv` for a short-lived
// playlist by POSTing a sealed token:
//
//   1. GET  https://ct.hanime.tv/csrf-token   -> { "csrf_token": "..." }
//   2. POST https://auth.hanime.tv/api/v11/handshake
//        body: { "token": "<sealed>" }
//        headers: x-signature-version/x-signature/x-time/x-csrf-token
//   3. The response header `x-token` is sealed with the same scheme and contains
//      { "sources": [{ kind, src, label, height, width }] }.
//
// This is the site's own public player protocol (the browser executes the same
// requests); no account, CAPTCHA or DRM is bypassed. `kind: "normal"` entries
// are the free renditions; premium-only entries arrive without a `src`.
// ---------------------------------------------------------------------------

export const HANDSHAKE_URL = "https://auth.hanime.tv/api/v11/handshake";
export const CSRF_URL = "https://ct.hanime.tv/csrf-token";
// Origin the site signs requests with (window.top.location.origin).
export const SIGN_ORIGIN = "https://hanime.tv";
// Playlist/segment requests must look like the embedded player.
export const PLAYER_REFERER = "https://player.hanime.tv/";
export const PLAYER_ORIGIN = "https://player.hanime.tv";

const HTV_KEY_SEED = "htv-insecure-handshake-v1";
const HTV_AAD_SEED = "htv-insecure-v1";

let htvKeyCache: Uint8Array | null = null;
let htvAadCache: Uint8Array | null = null;

function htvKey(): Uint8Array {
  if (!htvKeyCache) htvKeyCache = heSha256Bytes(heUtf8Encode(HTV_KEY_SEED));
  return htvKeyCache;
}

function htvAad(): Uint8Array {
  if (!htvAadCache) htvAadCache = heUtf8Encode(HTV_AAD_SEED);
  return htvAadCache;
}

// Seals a JSON string into base64url(JSON {v,alg,iv,tag,data}).
export function htvSeal(payloadJson: string, iv: Uint8Array): string {
  const sealed = heAesGcmSeal(htvKey(), iv, htvAad(), heUtf8Encode(payloadJson));
  const envelope = JSON.stringify({
    v: 1,
    alg: "AES-256-GCM",
    iv: heB64UrlEncode(iv),
    tag: heB64UrlEncode(sealed.tag),
    data: heB64UrlEncode(sealed.ct),
  });
  return heB64UrlEncode(heUtf8Encode(envelope));
}

// Opens a sealed token (request or `x-token` response header).
export function htvOpen(token: unknown): string {
  const envelope = JSON.parse(heUtf8Decode(heB64UrlDecode(token)));
  if (
    !envelope ||
    typeof envelope.iv !== "string" ||
    typeof envelope.tag !== "string" ||
    typeof envelope.data !== "string"
  ) {
    throw new Error("Hanime handshake envelope is malformed");
  }
  const plain = heAesGcmOpen(
    htvKey(),
    heB64UrlDecode(envelope.iv),
    htvAad(),
    heB64UrlDecode(envelope.data),
    heB64UrlDecode(envelope.tag),
  );
  return heUtf8Decode(plain);
}

// x-signature = sha256hex("<t>,Xkdi29,https://hanime.tv,mn2,<t>"); x-time = t.
export function htvSignature(timestamp: number): string {
  return heSha256Hex(timestamp + ",Xkdi29," + SIGN_ORIGIN + ",mn2," + timestamp);
}

// Slugs come from /videos/hentai/<slug>; legacy ?id=<slug>&hvid=N is also handled.
export function htvSlugFromUrl(url: unknown): string {
  const value = String(url == null ? "" : url).trim();
  if (!value) return "";
  const byId = value.match(/[?&]id=([^&#]+)/i);
  if (byId) return decodeURIComponent(byId[1]);
  const path = value.split("#")[0].split("?")[0].replace(/\/+$/, "");
  const last = path.slice(path.lastIndexOf("/") + 1);
  return /^[A-Za-z0-9._-]+$/.test(last) ? last : "";
}

async function htvFetchCsrfToken(
  providerContext: ProviderContext,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<string> {
  const response = await providerContext.axios.get(CSRF_URL, {
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "application/json",
      Origin: SIGN_ORIGIN,
      Referer: SIGN_ORIGIN + "/",
    },
    timeout: timeoutMs,
    signal: signal,
  });
  let data: any = response && response.data;
  if (typeof data === "string") {
    try {
      data = JSON.parse(data);
    } catch (e) {
      data = null;
    }
  }
  const token = data && typeof data.csrf_token === "string" ? data.csrf_token.trim() : "";
  if (!token) throw new Error(BRAND + " could not obtain a CSRF token");
  return token;
}

export interface HtvSource {
  src: string;
  label: string;
  height: number;
  width: number;
  kind: string;
  filesize?: number;
}

export interface HtvHandshakeOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
  // Reuse a CSRF token across handshakes within one getStream call.
  csrfToken?: string;
}

export interface HtvHandshakeResult {
  sources: HtvSource[];
  csrfToken: string;
}

function htvReadResponseHeader(headers: any, name: string): string {
  if (!headers) return "";
  const direct = headers[name];
  if (typeof direct === "string" && direct) return direct;
  if (typeof headers.get === "function") {
    const viaGet = headers.get(name);
    if (viaGet) return String(viaGet);
    const viaLower = headers.get(name.toLowerCase());
    if (viaLower) return String(viaLower);
  }
  const keys = Object.keys(headers);
  for (let i = 0; i < keys.length; i++) {
    if (keys[i].toLowerCase() === name.toLowerCase()) {
      const value = headers[keys[i]];
      if (typeof value === "string") return value;
      if (value != null) return String(value);
    }
  }
  return "";
}

function htvParseSources(payloadJson: string): HtvSource[] {
  let payload: any = null;
  try {
    payload = JSON.parse(payloadJson);
  } catch (e) {
    return [];
  }
  const list = payload && Array.isArray(payload.sources) ? payload.sources : [];
  const sources: HtvSource[] = [];
  for (let i = 0; i < list.length; i++) {
    const entry = list[i];
    if (!entry || typeof entry !== "object") continue;
    const src = typeof entry.src === "string" ? entry.src.trim() : "";
    if (!src) continue;
    const height = Number(entry.height) || 0;
    const label =
      typeof entry.label === "string" && entry.label.trim()
        ? entry.label.trim()
        : height
          ? String(height) + "p"
          : "";
    sources.push({
      src: src,
      label: label,
      height: height,
      width: Number(entry.width) || 0,
      kind: typeof entry.kind === "string" ? entry.kind : "",
      filesize: Number(entry.filesize) || undefined,
    });
  }
  return sources;
}

// Runs the signed handshake and returns the free ("normal") renditions.
export async function htvHandshake(
  providerContext: ProviderContext,
  slug: string,
  options: HtvHandshakeOptions = {},
): Promise<HtvHandshakeResult> {
  const timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_SECS * 1000;
  const csrfToken =
    options.csrfToken || (await htvFetchCsrfToken(providerContext, timeoutMs, options.signal));

  const timestamp = Math.floor(Date.now() / 1000);
  const iv = await heRandomBytes(providerContext, 12);
  const payload = JSON.stringify({
    timestamp_unix: timestamp,
    directive: "htv_player_handshake",
    slug: slug,
  });
  const token = htvSeal(payload, iv);

  const response = await providerContext.axios.post(
    HANDSHAKE_URL,
    { token: token },
    {
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        "user-agent": USER_AGENT,
        origin: SIGN_ORIGIN,
        referer: SIGN_ORIGIN + "/",
        "x-signature-version": "web2",
        "x-signature": htvSignature(timestamp),
        "x-time": String(timestamp),
        "x-csrf-token": csrfToken,
      },
      timeout: timeoutMs,
      signal: options.signal,
    },
  );

  const xToken = htvReadResponseHeader(response && response.headers, "x-token");
  if (!xToken) {
    const status = response ? response.status : "unknown";
    let detail = "";
    if (response && response.data) {
      const body = response.data;
      if (typeof body === "string") detail = body.slice(0, 120);
      else if (body.error_id) detail = String(body.error_id);
    }
    throw new Error(
      BRAND +
        " handshake returned no x-token (HTTP " +
        status +
        (detail ? ", " + detail : "") +
        ")",
    );
  }

  const opened = htvOpen(xToken);
  const all = htvParseSources(opened);
  const free: HtvSource[] = [];
  for (let i = 0; i < all.length; i++) {
    if (!all[i].kind || all[i].kind === "normal") free.push(all[i]);
  }
  return { sources: free, csrfToken: csrfToken };
}

// Playback headers ExoPlayer must send for the signed HLS playlist/segments.
export function htvStreamHeaders(): Record<string, string> {
  return {
    "User-Agent": USER_AGENT,
    Referer: PLAYER_REFERER,
    Origin: PLAYER_ORIGIN,
    "Accept-Language": "en-US,en;q=0.9",
  };
}
