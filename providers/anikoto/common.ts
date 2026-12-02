import type { ProviderContext } from "../types";

/** Default public host. AniKoto rotates domains, so the user override is honoured. */
export const DEFAULT_BASE_URL = "https://anikototv.bz";
export const PROVIDER_ID = "anikoto";
export const PROVIDER_NAME = "AniKoto";

const B64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function stripTrailingSlash(value: string): string {
  return value.replace(/\/+$/, "");
}

export function cleanText(value: unknown): string {
  return String(value == null ? "" : value)
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Resolve a scraped href against a page URL and reject non-HTTP schemes. */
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

/** Only AniKoto hosts are requested; this keeps the adapter from following foreign links. */
export function isAnikotoHost(value: string): boolean {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return host.indexOf("anikoto") !== -1;
  } catch (_error) {
    return false;
  }
}

export interface AnikotoSettings {
  baseUrl: string;
  timeoutMs: number;
}

/** Read the two optional user settings that this adapter actually consumes. */
export async function readSettings(context: ProviderContext): Promise<AnikotoSettings> {
  let baseUrl = DEFAULT_BASE_URL;
  let timeoutMs = 20000;
  try {
    const override = await context.kvStore.get<string>("baseUrlOverride");
    const candidate = absoluteUrl(override, DEFAULT_BASE_URL);
    if (candidate && isAnikotoHost(candidate)) baseUrl = stripTrailingSlash(candidate);
  } catch (_error) {
    // Missing or unsupported storage must not break browsing.
  }
  try {
    const seconds = await context.kvStore.get<number>("requestTimeoutSecs");
    if (typeof seconds === "number" && isFinite(seconds) && seconds >= 5 && seconds <= 60) {
      timeoutMs = Math.round(seconds) * 1000;
    }
  } catch (_error) {
    // Keep the default timeout.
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
      Referer: stripTrailingSlash(new URL(url).origin) + "/",
    },
    timeout: timeoutMs,
    signal: signal,
  });
  return typeof response.data === "string" ? response.data : String(response.data || "");
}

/** Textbook RC4, identical to the site's own helper (key "simple-hash" for vrf). */
function rc4(key: string, input: string): string {
  const state: number[] = [];
  for (let i = 0; i < 256; i += 1) state[i] = i;
  let j = 0;
  for (let i = 0; i < 256; i += 1) {
    j = (j + state[i] + key.charCodeAt(i % key.length)) % 256;
    const swap = state[i];
    state[i] = state[j];
    state[j] = swap;
  }
  let i = 0;
  j = 0;
  let output = "";
  for (let n = 0; n < input.length; n += 1) {
    i = (i + 1) % 256;
    j = (j + state[i]) % 256;
    const swap = state[i];
    state[i] = state[j];
    state[j] = swap;
    output += String.fromCharCode(input.charCodeAt(n) ^ state[(state[i] + state[j]) % 256]);
  }
  return output;
}

/** Latin-1 base64. Implemented locally so the adapter never depends on a global. */
export function base64Encode(value: string): string {
  let output = "";
  for (let i = 0; i < value.length; i += 3) {
    const first = value.charCodeAt(i);
    const hasSecond = i + 1 < value.length;
    const hasThird = i + 2 < value.length;
    const second = hasSecond ? value.charCodeAt(i + 1) : 0;
    const third = hasThird ? value.charCodeAt(i + 2) : 0;
    output += B64_ALPHABET.charAt(first >> 2);
    output += B64_ALPHABET.charAt(((first & 3) << 4) | (second >> 4));
    output += hasSecond ? B64_ALPHABET.charAt(((second & 15) << 2) | (third >> 6)) : "=";
    output += hasThird ? B64_ALPHABET.charAt(third & 63) : "=";
  }
  return output;
}

/**
 * The site signs its AJAX calls with btoa(rc4("simple-hash", id)).
 * Verified against providers/anikoto/main.js (Os/F helpers).
 */
export function signId(id: string): string {
  return base64Encode(rc4("simple-hash", String(id)));
}

/** Labels are only produced from markup the page actually renders. */
export function audioLabels(card: any): string[] {
  const labels: string[] = [];
  if (card.find(".ep-status.sub, .ep-status.hsub").length) labels.push("Subtitles");
  if (card.find(".ep-status.dub, .ep-status.hdub").length) labels.push("Dub");
  return labels;
}

export function idFromWatchUrl(value: string): string {
  const match = String(value || "").match(/\/watch\/([^/?#]+)/i);
  return match ? match[1] : "";
}
