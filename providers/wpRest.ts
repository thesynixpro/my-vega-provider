import type { ProviderContext } from "./types";

/** Collapse whitespace, strip markup and decode the entities these sites emit. */
export function clean(value: unknown): string {
  return String(value == null ? "" : value)
    .replace(/<[^>]*>/g, " ")
    .replace(/&#(\d+);/g, function (_match: string, code: string) {
      return String.fromCharCode(Number(code));
    })
    .replace(/&#x([0-9a-f]+);/gi, function (_match: string, code: string) {
      return String.fromCharCode(parseInt(code, 16));
    })
    .replace(/&nbsp;/gi, " ")
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim();
}

/** Resolve a scraped href against a page URL, rejecting non-HTTP schemes. */
export function absUrl(value: unknown, base: string): string {
  const raw = clean(value);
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

/** True only for the exact host or one of its subdomains. */
export function isHost(value: string, host: string): boolean {
  try {
    const name = new URL(value).hostname.toLowerCase();
    return name === host || name.endsWith("." + host);
  } catch (_error) {
    return false;
  }
}

export interface RestSettings {
  baseUrl: string;
  timeoutMs: number;
}

/**
 * Read the two optional settings this helper consumes. The base-URL override is
 * accepted only when it stays on the provider's own host.
 */
export async function readRestSettings(
  context: ProviderContext,
  defaultBase: string,
  host: string,
): Promise<RestSettings> {
  let baseUrl = defaultBase;
  let timeoutMs = 20000;
  try {
    const override = await context.kvStore.get<string>("baseUrlOverride");
    const candidate = absUrl(override, defaultBase);
    if (candidate && isHost(candidate, host)) baseUrl = candidate.replace(/\/+$/, "");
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

/** GET a JSON document via the sandbox axios. Throws on transport error. */
export async function getJson(
  context: ProviderContext,
  url: string,
  timeoutMs?: number,
): Promise<any> {
  const response = await context.axios.get(url, {
    headers: {
      ...(context.commonHeaders || {}),
      Accept: "application/json, text/plain, */*",
    },
    timeout: timeoutMs || 20000,
  });
  if (typeof response.data === "string") return JSON.parse(response.data);
  return response.data;
}

/** GET an HTML page as text via the sandbox axios. Throws on transport error. */
export async function getHtml(
  context: ProviderContext,
  url: string,
  timeoutMs?: number,
): Promise<string> {
  const response = await context.axios.get(url, {
    headers: {
      ...(context.commonHeaders || {}),
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    },
    timeout: timeoutMs || 20000,
  });
  return typeof response.data === "string" ? response.data : String(response.data || "");
}
