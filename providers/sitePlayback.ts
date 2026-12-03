import type { ProviderContext, OpenWebViewResult, Stream } from "./types";

export type WebSession = { cookies?: string; userAgent?: string };

export function cleanText(value: unknown): string {
  return String(value || "").replace(/\s+/g, " ").trim();
}

export function safeHttpUrl(value: unknown, base: string): string {
  const raw = cleanText(value);
  if (!raw || /^(javascript:|data:|mailto:|tel:|blob:)/i.test(raw)) return "";
  try {
    const url = new URL(raw, base);
    if ((url.protocol !== "https:" && url.protocol !== "http:") || url.username || url.password) return "";
    return url.toString();
  } catch (_error) {
    return "";
  }
}

export function getMediaType(value: string): "mp4" | "m3u8" | "" {
  try {
    const path = decodeURIComponent(new URL(value).pathname).toLowerCase();
    if (path.endsWith(".mp4")) return "mp4";
    if (path.endsWith(".m3u8")) return "m3u8";
  } catch (_error) {
    // Ignore malformed/non-URL values.
  }
  return "";
}

/** Extract only publicly exposed, direct MP4/HLS URLs. No iframe crawling or shortener resolution. */
export function extractDirectMediaUrls(html: string, context: ProviderContext, pageUrl: string): string[] {
  const $ = context.cheerio.load(html);
  const output: string[] = [];
  const seen: Record<string, boolean> = {};
  const add = (value: unknown) => {
    const url = safeHttpUrl(value, pageUrl);
    if (!url || !getMediaType(url) || seen[url]) return;
    seen[url] = true;
    output.push(url);
  };

  $("video[src], video source[src], source[src], meta[property='og:video'], meta[property='og:video:url'], meta[name='vega-stream'], [data-src], [data-file], [data-hls], [data-url], [data-source]").each((_index: number, element: any) => {
    const node = $(element);
    add(node.attr("src") || node.attr("content") || node.attr("data-src") || node.attr("data-file") || node.attr("data-hls") || node.attr("data-url") || node.attr("data-source"));
  });

  // Read literal file URLs from common public player configuration fields.
  $("script").each((_index: number, element: any) => {
    const scriptText = String($(element).html() || "").replace(/\\\//g, "/");
    const matches = scriptText.match(/https?:\/\/[^\s"'<>\\]+?\.(?:mp4|m3u8)(?:\?[^\s"'<>\\]*)?/gi) || [];
    matches.forEach((match: string) => add(match.replace(/[),;]+$/, "")));

    const fieldPattern = /["'](?:file|src|source|hls|mp4|videoUrl|contentUrl)["']\s*:\s*["']([^"']+)["']/gi;
    let fieldMatch: RegExpExecArray | null;
    while ((fieldMatch = fieldPattern.exec(scriptText)) !== null) add(fieldMatch[1]);
  });

  return output;
}

export function buildWebViewCaptureScript(): string {
  // Passive-only capture: observe URLs requested/attached by the page after the
  // user operates its own player. It never clicks, unlocks, or navigates gates.
  return `(function(){try{if(window.__vegaCaptureInstalled)return;window.__vegaCaptureInstalled=true;var put=function(x){try{if(typeof x!=="string"||!/^https?:\\/\\//i.test(x)||!/\\.(?:mp4|m3u8)(?:[?#]|$)/i.test(x))return;var m=document.querySelector('meta[name="vega-stream"]');if(!m){m=document.createElement('meta');m.setAttribute('name','vega-stream');(document.head||document.documentElement).appendChild(m);}m.setAttribute('content',x);}catch(e){}};var scan=function(){try{var v=document.querySelector('video');if(v){put(v.currentSrc);put(v.src);}document.querySelectorAll('video source[src],source[src],meta[property="og:video"],meta[property="og:video:url"]').forEach(function(n){put(n.src||n.getAttribute('src')||n.content||n.getAttribute('content'));});if(window.performance&&performance.getEntriesByType){performance.getEntriesByType('resource').forEach(function(e){put(e.name);});}}catch(e){}};try{var oldFetch=window.fetch;if(oldFetch)window.fetch=function(){try{var u=arguments[0]&&arguments[0].url?arguments[0].url:arguments[0];put(String(u||''));}catch(e){}return oldFetch.apply(this,arguments);};}catch(e){}try{var oldOpen=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){try{put(String(u||''));}catch(e){}return oldOpen.apply(this,arguments);};}catch(e){}scan();var timer=setInterval(scan,900);setTimeout(function(){clearInterval(timer);scan();},115000);}catch(e){}})();`;
}

export async function readWebSession(context: ProviderContext, key: string): Promise<WebSession> {
  try {
    const stored = await context.kvStore.get<unknown>(key);
    if (stored && typeof stored === "object") return stored as WebSession;
  } catch (_error) {
    // A missing/unsupported key-value store must not break catalogue browsing.
  }
  return {};
}

export async function saveWebSession(context: ProviderContext, key: string, web: OpenWebViewResult | null | undefined): Promise<void> {
  if (!web) return;
  const session: WebSession = {};
  if (web.cookies) session.cookies = web.cookies;
  if (web.userAgent) session.userAgent = web.userAgent;
  if (session.cookies || session.userAgent) {
    try { await context.kvStore.set(key, session); } catch (_error) { /* best effort */ }
  }
}

export function requestHeaders(context: ProviderContext, referer: string, session?: WebSession): Record<string, string> {
  return {
    ...(context.commonHeaders || {}),
    Accept: "text/html,application/xhtml+xml,application/vnd.apple.mpegurl,*/*;q=0.8",
    Referer: referer,
    ...(session && session.cookies ? { Cookie: session.cookies } : {}),
    ...(session && session.userAgent ? { "User-Agent": session.userAgent } : {}),
  };
}

export async function openUserPage(
  context: ProviderContext,
  url: string,
  title: string,
  description: string,
): Promise<OpenWebViewResult | null> {
  try {
    return await context.openWebView(url, {
      title,
      description,
      headers: { ...(context.commonHeaders || {}), Referer: url },
      injectedJavaScript: buildWebViewCaptureScript(),
      force: true,
      timeoutMs: 120000,
    });
  } catch (_error) {
    return null;
  }
}

export function streamsFromUrls(
  providerName: string,
  urls: string[],
  referer: string,
  session?: WebSession,
): Stream[] {
  const result: Stream[] = [];
  urls.forEach((url, index) => {
    const type = getMediaType(url);
    if (!type) return;
    result.push({
      server: providerName + (urls.length > 1 ? ` ${index + 1}` : "") + (type === "m3u8" ? " HLS" : " MP4"),
      link: url,
      type,
      tag: type === "m3u8" ? "Direct HLS stream" : "Direct MP4 stream",
      headers: {
        ...(session && session.userAgent ? { "User-Agent": session.userAgent } : {}),
        ...(session && session.cookies ? { Cookie: session.cookies } : {}),
        Referer: referer,
      },
    });
  });
  return result;
}

/**
 * Deprecated shim kept for call-site compatibility.
 *
 * It deliberately returns [] instead of a `type: "webview"` stream. The Vega
 * player has no handler for a non-media stream type: it hands every
 * getStream() link to Media3/ExoPlayer, so the source HTML page produced
 * ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED (Media3 3003 / error 23003). The
 * supported way to open the source page is the Info screen's "Web" action,
 * driven by Info.webUrl. Callers still first attempt the passive capture of an
 * openly exposed MP4/HLS URL, which is the only thing this adapter may play.
 */
export function webViewFallback(providerName: string, url: string, note: string): Stream[] {
  // Arguments are unused by design; keeping the signature documents the intent
  // at each call site. Reference them to satisfy readers and future tooling.
  void providerName;
  void url;
  void note;
  return [];
}

export function isAccessGate(html: string, url: string): boolean {
  return /\/access(?:\?|\/|$)/i.test(url) || /24[- ]hour adskip|choose your access method|pick a shortener to solve|continue with ads \(instant unlock\)|completing any method unlocks/i.test(html);
}

export function slugToTitle(value: string): string {
  return decodeURIComponent(String(value || ""))
    .replace(/\.(?:html?)$/i, "")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}
