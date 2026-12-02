import type { ProviderContext } from "../types";

export const DEFAULT_BASE_URL = "https://www.anime-planet.com";
export const PROVIDER_ID = "animeplanet";
export const PROVIDER_NAME = "Anime-Planet";

export function cleanText(value: unknown): string {
  return String(value == null ? "" : value)
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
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

export function isAnimePlanetHost(value: string): boolean {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return host === "anime-planet.com" || host.endsWith(".anime-planet.com");
  } catch (_error) {
    return false;
  }
}

/**
 * Listing/detail links that are real anime entries, not navigation pages.
 * Anime-Planet uses flat slugs such as /anime/frieren-beyond-journeys-end.
 */
export function animeSlug(value: string): string {
  try {
    const path = new URL(value).pathname;
    const match = path.match(/^\/anime\/([^/]+)\/?$/);
    if (!match) return "";
    const slug = match[1];
    if (/^(all|top-anime|popular|seasons|tags|genres|studios|new|upcoming)$/i.test(slug)) return "";
    return slug;
  } catch (_error) {
    return "";
  }
}

export interface AnimePlanetSettings {
  baseUrl: string;
  timeoutMs: number;
}

export async function readSettings(context: ProviderContext): Promise<AnimePlanetSettings> {
  let baseUrl = DEFAULT_BASE_URL;
  let timeoutMs = 25000;
  try {
    const override = await context.kvStore.get<string>("baseUrlOverride");
    const candidate = absoluteUrl(override, DEFAULT_BASE_URL);
    if (candidate && isAnimePlanetHost(candidate)) baseUrl = candidate.replace(/\/+$/, "");
  } catch (_error) {
    // Optional setting only.
  }
  try {
    const seconds = await context.kvStore.get<number>("requestTimeoutSecs");
    if (typeof seconds === "number" && isFinite(seconds) && seconds >= 5 && seconds <= 60) {
      timeoutMs = Math.round(seconds) * 1000;
    }
  } catch (_error) {
    // Keep the default.
  }
  return { baseUrl: baseUrl, timeoutMs: timeoutMs };
}

export async function fetchHtml(
  url: string,
  context: ProviderContext,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<string> {
  const response = await context.axios.get(url, {
    headers: {
      ...(context.commonHeaders || {}),
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    },
    timeout: timeoutMs,
    signal: signal,
  });
  return typeof response.data === "string" ? response.data : String(response.data || "");
}
