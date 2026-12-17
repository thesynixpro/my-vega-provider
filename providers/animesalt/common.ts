import type { ProviderContext } from "../types";

/** Public host. AnimeSalt mirrors rotate, so the user override is honoured. */
export const DEFAULT_BASE_URL = "https://animesalt.to";
export const PROVIDER_ID = "animesalt";
export const PROVIDER_NAME = "AnimeSalt";

/**
 * The site rejects some library user agents and serves its player only to a
 * browser string, so every request advertises the mobile Chrome UA.
 */
export const DEFAULT_USER_AGENT =
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36";

export interface AnimeSaltSettings {
  baseUrl: string;
  timeoutMs: number;
  preferredQuality: string;
  allowedResolutions: string[];
  includeDub: boolean;
}

export function stripTrailingSlash(value: string): string {
  return value.replace(/\/+$/, "");
}

export function cleanText(value: unknown): string {
  return String(value == null ? "" : value)
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, " ")
    .trim();
}

/** Resolve a scraped href against a page URL and reject non-HTTP schemes. */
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

/** Only AnimeSalt hosts are requested, so a stray link cannot redirect the scrape. */
export function isAnimeSaltHost(value: string): boolean {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return host === "animesalt.to" || host.endsWith(".animesalt.to");
  } catch (_error) {
    return false;
  }
}

export async function readSettings(context: ProviderContext): Promise<AnimeSaltSettings> {
  const settings: AnimeSaltSettings = {
    baseUrl: DEFAULT_BASE_URL,
    timeoutMs: 20000,
    preferredQuality: "auto",
    allowedResolutions: ["1080", "720", "480", "360"],
    includeDub: true,
  };
  try {
    const override = await context.kvStore.get<string>("baseUrlOverride");
    const candidate = absoluteUrl(override, DEFAULT_BASE_URL);
    if (candidate && isAnimeSaltHost(candidate)) settings.baseUrl = stripTrailingSlash(candidate);
  } catch (_error) {
    // Missing or unsupported storage must not break browsing.
  }
  try {
    const seconds = await context.kvStore.get<number>("requestTimeoutSecs");
    if (typeof seconds === "number" && isFinite(seconds) && seconds >= 5 && seconds <= 60) {
      settings.timeoutMs = Math.round(seconds) * 1000;
    }
  } catch (_error) {
    // Keep the default timeout.
  }
  try {
    const quality = await context.kvStore.get<string>("preferredQuality");
    if (quality && /^(auto|2160|1080|720|480|360)$/.test(quality)) settings.preferredQuality = quality;
  } catch (_error) {
    // Keep "auto".
  }
  try {
    const allowed = await context.kvStore.get<string[]>("allowedResolutions");
    if (Array.isArray(allowed) && allowed.length) {
      const cleaned = allowed
        .map((value) => String(value))
        .filter((value) => /^(2160|1080|720|480|360)$/.test(value));
      if (cleaned.length) settings.allowedResolutions = cleaned;
    }
  } catch (_error) {
    // Keep the default list.
  }
  try {
    const includeDub = await context.kvStore.get<boolean>("includeDub");
    if (typeof includeDub === "boolean") settings.includeDub = includeDub;
  } catch (_error) {
    // Dubs stay enabled by default.
  }
  return settings;
}

/** HTML requests: browser UA, same-origin referer, retry once on a transport error. */
export async function fetchHtml(
  url: string,
  context: ProviderContext,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<string> {
  let referer = DEFAULT_BASE_URL + "/";
  try {
    referer = new URL(url).origin + "/";
  } catch (_error) {
    referer = DEFAULT_BASE_URL + "/";
  }
  let lastError: any = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await context.axios.get(url, {
        headers: {
          ...(context.commonHeaders || {}),
          "User-Agent": DEFAULT_USER_AGENT,
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          Referer: referer,
        },
        timeout: timeoutMs,
        signal: signal,
      });
      return typeof response.data === "string" ? response.data : String(response.data || "");
    } catch (error) {
      lastError = error;
      if (signal && signal.aborted) break;
    }
  }
  if (lastError) throw lastError;
  return "";
}

/** The site answers its own AJAX routes with JSON. */
export async function fetchJson(
  url: string,
  referer: string,
  context: ProviderContext,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<any | null> {
  try {
    const response = await context.axios.get(url, {
      headers: {
        ...(context.commonHeaders || {}),
        "User-Agent": DEFAULT_USER_AGENT,
        Accept: "application/json, text/javascript, */*; q=0.01",
        "X-Requested-With": "XMLHttpRequest",
        Referer: referer,
      },
      timeout: timeoutMs,
      signal: signal,
    });
    const payload = response.data;
    return typeof payload === "string" ? JSON.parse(payload) : payload;
  } catch (_error) {
    return null;
  }
}

/** `data-id` of `#wrapper`, which the site calls the movie id. */
export function animeIdFromHtml(html: string): string {
  const match =
    String(html).match(/id="wrapper"[^>]*data-id="(\d+)"/i) ||
    String(html).match(/data-id="(\d+)"[^>]*data-page="watch"/i);
  return match ? match[1] : "";
}

/** `/watch/<slug>` — episode paths and query strings are dropped. */
export function seriesUrl(value: string, baseUrl: string): string {
  const url = absoluteUrl(value, baseUrl);
  if (!url) return "";
  try {
    const parsed = new URL(url);
    parsed.search = "";
    parsed.hash = "";
    parsed.pathname = parsed.pathname.replace(/\/ep-\d+\/?$/i, "/");
    return stripTrailingSlash(parsed.toString()) + "/";
  } catch (_error) {
    return "";
  }
}

export function episodeNumberFromUrl(value: string): number {
  const match = String(value || "").match(/\/ep-(\d+)(?:\/|$|\?)/i);
  const number = match ? Number(match[1]) : 1;
  return isFinite(number) && number > 0 ? Math.floor(number) : 1;
}

export function episodeUrl(series: string, number: number): string {
  return stripTrailingSlash(series) + "/ep-" + String(number);
}

/** Audio labels shown on the listing cards (`SUB`, `DUB`, `HD`). */
export function audioLabels(tags: string[]): string[] {
  const text = tags.join(" ").toLowerCase();
  const labels: string[] = [];
  if (/\bdub\b/.test(text)) labels.push("DUB");
  if (/\bsub\b/.test(text)) labels.push("SUB");
  return labels;
}

/** Orders streams by the quality preference the user picked. */
export function qualityRank(quality: string, settings: AnimeSaltSettings): number {
  const order = settings.preferredQuality === "auto"
    ? ["2160", "1080", "720", "480", "360"]
    : [settings.preferredQuality, "2160", "1080", "720", "480", "360"];
  const value = String(quality || "");
  const index = order.indexOf(value);
  return index < 0 ? order.length : index;
}