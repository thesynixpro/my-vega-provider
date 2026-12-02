// @vega-provider toonstream
// @vega-version 1.3.0
const __sitePlaybackExports = (function () {
  var exports = {};
"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.cleanText = cleanText;
exports.safeHttpUrl = safeHttpUrl;
exports.getMediaType = getMediaType;
exports.extractDirectMediaUrls = extractDirectMediaUrls;
exports.buildWebViewCaptureScript = buildWebViewCaptureScript;
exports.readWebSession = readWebSession;
exports.saveWebSession = saveWebSession;
exports.requestHeaders = requestHeaders;
exports.openUserPage = openUserPage;
exports.streamsFromUrls = streamsFromUrls;
exports.webViewFallback = webViewFallback;
exports.isAccessGate = isAccessGate;
exports.slugToTitle = slugToTitle;
function cleanText(value) {
    return String(value || "").replace(/\s+/g, " ").trim();
}
function safeHttpUrl(value, base) {
    const raw = cleanText(value);
    if (!raw || /^(javascript:|data:|mailto:|tel:|blob:)/i.test(raw))
        return "";
    try {
        const url = new URL(raw, base);
        if ((url.protocol !== "https:" && url.protocol !== "http:") || url.username || url.password)
            return "";
        return url.toString();
    }
    catch (_error) {
        return "";
    }
}
function getMediaType(value) {
    try {
        const path = decodeURIComponent(new URL(value).pathname).toLowerCase();
        if (path.endsWith(".mp4"))
            return "mp4";
        if (path.endsWith(".m3u8"))
            return "m3u8";
    }
    catch (_error) {
        // Ignore malformed/non-URL values.
    }
    return "";
}
/** Extract only publicly exposed, direct MP4/HLS URLs. No iframe crawling or shortener resolution. */
function extractDirectMediaUrls(html, context, pageUrl) {
    const $ = context.cheerio.load(html);
    const output = [];
    const seen = {};
    const add = (value) => {
        const url = safeHttpUrl(value, pageUrl);
        if (!url || !getMediaType(url) || seen[url])
            return;
        seen[url] = true;
        output.push(url);
    };
    $("video[src], video source[src], source[src], meta[property='og:video'], meta[property='og:video:url'], meta[name='vega-stream'], [data-src], [data-file], [data-hls], [data-url], [data-source]").each((_index, element) => {
        const node = $(element);
        add(node.attr("src") || node.attr("content") || node.attr("data-src") || node.attr("data-file") || node.attr("data-hls") || node.attr("data-url") || node.attr("data-source"));
    });
    // Read literal file URLs from common public player configuration fields.
    $("script").each((_index, element) => {
        const scriptText = String($(element).html() || "").replace(/\\\//g, "/");
        const matches = scriptText.match(/https?:\/\/[^\s"'<>\\]+?\.(?:mp4|m3u8)(?:\?[^\s"'<>\\]*)?/gi) || [];
        matches.forEach((match) => add(match.replace(/[),;]+$/, "")));
        const fieldPattern = /["'](?:file|src|source|hls|mp4|videoUrl|contentUrl)["']\s*:\s*["']([^"']+)["']/gi;
        let fieldMatch;
        while ((fieldMatch = fieldPattern.exec(scriptText)) !== null)
            add(fieldMatch[1]);
    });
    return output;
}
function buildWebViewCaptureScript() {
    // Passive-only capture: observe URLs requested/attached by the page after the
    // user operates its own player. It never clicks, unlocks, or navigates gates.
    return `(function(){try{if(window.__vegaCaptureInstalled)return;window.__vegaCaptureInstalled=true;var put=function(x){try{if(typeof x!=="string"||!/^https?:\\/\\//i.test(x)||!/\\.(?:mp4|m3u8)(?:[?#]|$)/i.test(x))return;var m=document.querySelector('meta[name="vega-stream"]');if(!m){m=document.createElement('meta');m.setAttribute('name','vega-stream');(document.head||document.documentElement).appendChild(m);}m.setAttribute('content',x);}catch(e){}};var scan=function(){try{var v=document.querySelector('video');if(v){put(v.currentSrc);put(v.src);}document.querySelectorAll('video source[src],source[src],meta[property="og:video"],meta[property="og:video:url"]').forEach(function(n){put(n.src||n.getAttribute('src')||n.content||n.getAttribute('content'));});if(window.performance&&performance.getEntriesByType){performance.getEntriesByType('resource').forEach(function(e){put(e.name);});}}catch(e){}};try{var oldFetch=window.fetch;if(oldFetch)window.fetch=function(){try{var u=arguments[0]&&arguments[0].url?arguments[0].url:arguments[0];put(String(u||''));}catch(e){}return oldFetch.apply(this,arguments);};}catch(e){}try{var oldOpen=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){try{put(String(u||''));}catch(e){}return oldOpen.apply(this,arguments);};}catch(e){}scan();var timer=setInterval(scan,900);setTimeout(function(){clearInterval(timer);scan();},115000);}catch(e){}})();`;
}
function readWebSession(context, key) {
    return __awaiter(this, void 0, void 0, function* () {
        try {
            const stored = yield context.kvStore.get(key);
            if (stored && typeof stored === "object")
                return stored;
        }
        catch (_error) {
            // A missing/unsupported key-value store must not break catalogue browsing.
        }
        return {};
    });
}
function saveWebSession(context, key, web) {
    return __awaiter(this, void 0, void 0, function* () {
        if (!web)
            return;
        const session = {};
        if (web.cookies)
            session.cookies = web.cookies;
        if (web.userAgent)
            session.userAgent = web.userAgent;
        if (session.cookies || session.userAgent) {
            try {
                yield context.kvStore.set(key, session);
            }
            catch (_error) { /* best effort */ }
        }
    });
}
function requestHeaders(context, referer, session) {
    return Object.assign(Object.assign(Object.assign(Object.assign({}, (context.commonHeaders || {})), { Accept: "text/html,application/xhtml+xml,application/vnd.apple.mpegurl,*/*;q=0.8", Referer: referer }), (session && session.cookies ? { Cookie: session.cookies } : {})), (session && session.userAgent ? { "User-Agent": session.userAgent } : {}));
}
function openUserPage(context, url, title, description) {
    return __awaiter(this, void 0, void 0, function* () {
        try {
            return yield context.openWebView(url, {
                title,
                description,
                headers: Object.assign(Object.assign({}, (context.commonHeaders || {})), { Referer: url }),
                injectedJavaScript: buildWebViewCaptureScript(),
                force: true,
                timeoutMs: 120000,
            });
        }
        catch (_error) {
            return null;
        }
    });
}
function streamsFromUrls(providerName, urls, referer, session) {
    const result = [];
    urls.forEach((url, index) => {
        const type = getMediaType(url);
        if (!type)
            return;
        result.push({
            server: providerName + (urls.length > 1 ? ` ${index + 1}` : "") + (type === "m3u8" ? " HLS" : " MP4"),
            link: url,
            type,
            tag: type === "m3u8" ? "Direct HLS stream" : "Direct MP4 stream",
            headers: Object.assign(Object.assign(Object.assign({}, (session && session.userAgent ? { "User-Agent": session.userAgent } : {})), (session && session.cookies ? { Cookie: session.cookies } : {})), { Referer: referer }),
        });
    });
    return result;
}
function webViewFallback(providerName, url, note) {
    return [{
            server: providerName + " WebView",
            link: url,
            type: "webview",
            tag: note,
        }];
}
function isAccessGate(html, url) {
    return /\/access(?:\?|\/|$)/i.test(url) || /24[- ]hour adskip|choose your access method|pick a shortener to solve|continue with ads \(instant unlock\)|completing any method unlocks/i.test(html);
}
function slugToTitle(value) {
    return decodeURIComponent(String(value || ""))
        .replace(/\.(?:html?)$/i, "")
        .replace(/[-_]+/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

  return exports;
})();
"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getStream = void 0;
const sitePlayback_1 = __sitePlaybackExports;
const BASE_URL = "https://toonstream.us/";
const SESSION_KEY = "toonstream.webSession";
function isSitePage(value) {
    try {
        const host = new URL(value).hostname.toLowerCase();
        return host === "toonstream.us" || host.endsWith(".toonstream.us");
    }
    catch (_error) {
        return false;
    }
}
function fetchHtml(url, context, session, signal) {
    return __awaiter(this, void 0, void 0, function* () {
        const response = yield context.axios.get(url, {
            headers: (0, sitePlayback_1.requestHeaders)(context, BASE_URL, session),
            signal,
            timeout: 20000,
        });
        return typeof response.data === "string" ? response.data : String(response.data || "");
    });
}
const getStream = function (_a) {
    return __awaiter(this, arguments, void 0, function* ({ link, signal, providerContext, isDownload }) {
        if (isDownload)
            return [];
        const pageUrl = (0, sitePlayback_1.safeHttpUrl)(link, BASE_URL);
        if (!pageUrl)
            return [];
        const directType = (0, sitePlayback_1.getMediaType)(pageUrl);
        if (directType) {
            return [{
                    server: "ToonStream" + (directType === "m3u8" ? " HLS" : " MP4"),
                    link: pageUrl,
                    type: directType,
                    tag: directType === "m3u8" ? "Direct HLS stream" : "Direct MP4 stream",
                }];
        }
        if (!providerContext || !isSitePage(pageUrl))
            return [];
        let session = yield (0, sitePlayback_1.readWebSession)(providerContext, SESSION_KEY);
        let html = "";
        try {
            html = yield fetchHtml(pageUrl, providerContext, session, signal);
        }
        catch (_error) {
            html = "";
        }
        let sources = html ? (0, sitePlayback_1.extractDirectMediaUrls)(html, providerContext, pageUrl) : [];
        if (sources.length)
            return (0, sitePlayback_1.streamsFromUrls)("ToonStream", sources, pageUrl, session);
        const gate = !html || (0, sitePlayback_1.isAccessGate)(html, pageUrl);
        const web = yield (0, sitePlayback_1.openUserPage)(providerContext, pageUrl, "ToonStream playback", gate
            ? "The source requires its own access step. Complete the site's displayed access method yourself, then open the episode player and choose a normal server. Vega will only capture an openly exposed MP4/HLS URL; it will not bypass ads, shorteners, or protected players."
            : "Use the page's visible player controls and select a server yourself. After the player loads, Vega will use a direct MP4/HLS URL only if the page exposes one.");
        if (web) {
            yield (0, sitePlayback_1.saveWebSession)(providerContext, SESSION_KEY, web);
            session = { cookies: web.cookies, userAgent: web.userAgent };
            sources = web.data ? (0, sitePlayback_1.extractDirectMediaUrls)(web.data, providerContext, web.url || pageUrl) : [];
            if (sources.length)
                return (0, sitePlayback_1.streamsFromUrls)("ToonStream", sources, web.url || pageUrl, session);
            // Some access systems set their session cookie and then return to the page;
            // retry once with those user-created cookies, without solving anything here.
            try {
                const retryHtml = yield fetchHtml(pageUrl, providerContext, session, signal);
                sources = (0, sitePlayback_1.extractDirectMediaUrls)(retryHtml, providerContext, pageUrl);
                if (sources.length)
                    return (0, sitePlayback_1.streamsFromUrls)("ToonStream", sources, pageUrl, session);
            }
            catch (_error) { /* keep the WebView fallback below */ }
        }
        return (0, sitePlayback_1.webViewFallback)("ToonStream", (web && web.url) || pageUrl, "No direct MP4/HLS URL was exposed to Vega. The source page may require its own access step or a protected third-party player.");
    });
};
exports.getStream = getStream;
