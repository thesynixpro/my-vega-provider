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
exports.getMeta = void 0;
const sitePlayback_1 = __sitePlaybackExports;
const BASE_URL = "https://toonstream.us/";
const DOMAIN = "toonstream.us";
const SESSION_KEY = "toonstream.webSession";
const FALLBACK_IMAGE = "https://www.google.com/s2/favicons?domain=toonstream.us&sz=128";
function isSitePage(value) {
    try {
        const host = new URL(value).hostname.toLowerCase();
        return host === DOMAIN || host.endsWith("." + DOMAIN);
    }
    catch (_error) {
        return false;
    }
}
function fetchHtml(url, context, session) {
    return __awaiter(this, void 0, void 0, function* () {
        const response = yield context.axios.get(url, {
            headers: (0, sitePlayback_1.requestHeaders)(context, BASE_URL, session),
            timeout: 20000,
        });
        return typeof response.data === "string" ? response.data : String(response.data || "");
    });
}
function pageKind(url) {
    try {
        const path = new URL(url).pathname.toLowerCase();
        if (/^\/series\//.test(path))
            return "series";
        if (/^\/episode(?:s)?\//.test(path))
            return "episode";
    }
    catch (_error) { /* ignore */ }
    return "other";
}
const getMeta = function (_a) {
    return __awaiter(this, arguments, void 0, function* ({ link, providerContext }) {
        const pageUrl = (0, sitePlayback_1.safeHttpUrl)(link, BASE_URL);
        const fallback = {
            title: "ToonStream",
            image: FALLBACK_IMAGE,
            synopsis: "ToonStream metadata could not be loaded. Open the source page to check availability.",
            imdbId: "",
            type: "movie",
            tags: [],
            cast: [],
            linkList: pageUrl ? [{ title: "Source page", directLinks: [{ title: "Open ToonStream", link: pageUrl, type: "movie" }] }] : [],
            webUrl: pageUrl || BASE_URL,
        };
        if (!providerContext || !pageUrl || !isSitePage(pageUrl))
            return fallback;
        try {
            const session = yield (0, sitePlayback_1.readWebSession)(providerContext, SESSION_KEY);
            const html = yield fetchHtml(pageUrl, providerContext, session);
            const $ = providerContext.cheerio.load(html);
            const kind = pageKind(pageUrl);
            const title = (0, sitePlayback_1.cleanText)($("h1.entry-title, .entry-title, main h1, h1").first().text() ||
                $("meta[property='og:title']").attr("content") ||
                $("title").text()).replace(/\s*[|–-]\s*ToonStream.*$/i, "").trim() || fallback.title;
            const image = (0, sitePlayback_1.safeHttpUrl)($("meta[property='og:image']").attr("content") ||
                $("meta[name='twitter:image']").attr("content") ||
                $(".wp-post-image, article img, main img").first().attr("src"), pageUrl) || FALLBACK_IMAGE;
            const descriptionParts = [];
            $(".entry-content p, .post-content p, .description p, .synopsis p, article p, main p").each((_index, element) => {
                const value = (0, sitePlayback_1.cleanText)($(element).text());
                if (value.length > 40 && descriptionParts.length < 3 && !/disclaimer|we do not host|third-party/i.test(value))
                    descriptionParts.push(value);
            });
            const synopsis = descriptionParts.join(" ").slice(0, 1200) || (0, sitePlayback_1.cleanText)($("meta[name='description']").attr("content")) || "";
            const tags = [];
            $("a[rel='tag'], .cat-links a, .genres a, .genre a").each((_index, element) => {
                const tag = (0, sitePlayback_1.cleanText)($(element).text());
                if (tag && tags.indexOf(tag) < 0 && tags.length < 30)
                    tags.push(tag);
            });
            const media = (0, sitePlayback_1.extractDirectMediaUrls)(html, providerContext, pageUrl);
            const linkList = [];
            if (media.length) {
                linkList.push({
                    title: "Direct playback",
                    directLinks: media.map((mediaUrl, index) => ({ title: `Source ${index + 1}`, link: mediaUrl, type: kind === "series" || kind === "episode" ? "series" : "movie" })),
                });
            }
            if (kind === "series") {
                // The live site uses generic "View" buttons on /episode/<slug> links.
                // Let the dedicated episode parser read those routes from the series page.
                linkList.push({ title: "Episodes", episodesLink: pageUrl });
            }
            else if (kind === "episode") {
                // The episode's own page is the stream resolver input. The resolver will
                // use the site's regular access flow and only accept exposed MP4/HLS URLs.
                linkList.push({
                    title: "Episode playback",
                    directLinks: [{ title: "Open episode player", link: pageUrl, type: "series" }],
                });
            }
            else if (!linkList.length) {
                linkList.push({ title: "Source page", directLinks: [{ title: "Open ToonStream page", link: pageUrl, type: "movie" }] });
            }
            return {
                title,
                image,
                synopsis,
                imdbId: "",
                type: kind === "series" || kind === "episode" ? "series" : "movie",
                tags,
                cast: [],
                linkList,
                webUrl: pageUrl,
            };
        }
        catch (_error) {
            // Do not return an empty action list if the source temporarily blocks the request.
            return fallback;
        }
    });
};
exports.getMeta = getMeta;
