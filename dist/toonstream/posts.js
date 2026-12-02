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
exports.getSearchPosts = exports.getPosts = void 0;
const sitePlayback_1 = __sitePlaybackExports;
const BASE_URL = "https://toonstream.us/";
const SESSION_KEY = "toonstream.webSession";
const FALLBACK_IMAGE = "https://www.google.com/s2/favicons?domain=toonstream.us&sz=128";
function isToonStreamPage(value) {
    try {
        const host = new URL(value).hostname.toLowerCase();
        return host === "toonstream.us" || host.endsWith(".toonstream.us");
    }
    catch (_error) {
        return false;
    }
}
function isContentPath(value) {
    try {
        const path = new URL(value).pathname.toLowerCase();
        return /^\/(series|episode|episodes|movie|movies)\//.test(path);
    }
    catch (_error) {
        return false;
    }
}
function buildPageUrl(filter, page) {
    let url;
    try {
        url = new URL(filter || "/home", BASE_URL);
    }
    catch (_error) {
        url = new URL("/home", BASE_URL);
    }
    if (page > 1) {
        if (url.searchParams.has("s"))
            url.searchParams.set("paged", String(page));
        else
            url.pathname = url.pathname.replace(/\/+$/, "") + `/page/${page}/`;
    }
    return url.toString();
}
function fetchHtml(url, context, signal) {
    return __awaiter(this, void 0, void 0, function* () {
        const session = yield (0, sitePlayback_1.readWebSession)(context, SESSION_KEY);
        const response = yield context.axios.get(url, {
            headers: (0, sitePlayback_1.requestHeaders)(context, BASE_URL, session),
            signal,
            timeout: 20000,
        });
        return typeof response.data === "string" ? response.data : String(response.data || "");
    });
}
function slugEpisodeLabel(link) {
    try {
        const slug = new URL(link).pathname.split("/").filter(Boolean).pop() || "";
        const match = slug.match(/(?:^|[-_])(\d{1,2})x(\d{1,3})(?:[-_]|$)/i);
        if (match)
            return `${match[1]}x${match[2]}`;
        const ep = slug.match(/(?:episode|ep)[-_ ]?0*(\d{1,3})/i);
        if (ep)
            return `Episode ${Number(ep[1])}`;
    }
    catch (_error) { /* ignore */ }
    return "";
}
function extractCardData(anchor, baseUrl) {
    let current = anchor;
    let bestTitle = "";
    let bestImage = "";
    for (let depth = 0; depth < 9; depth += 1) {
        if (!current || !current.length)
            break;
        const heading = (0, sitePlayback_1.cleanText)(current.find("h1, h2, h3, h4, h5, .entry-title, .post-title, .title, .tt").first().text());
        const imageNode = current.find("img").first();
        const imageRaw = imageNode.attr("data-src") || imageNode.attr("data-lazy-src") || imageNode.attr("data-original") || imageNode.attr("src") || "";
        if (!bestTitle && heading && !/^(view|watch|play|read more|latest episodes|fresh anime series|anime|movies|series|popular)$/i.test(heading))
            bestTitle = heading;
        if (!bestTitle && imageNode.attr("alt")) {
            const alt = (0, sitePlayback_1.cleanText)(imageNode.attr("alt"));
            if (alt && !/^(image|thumbnail|poster)$/i.test(alt))
                bestTitle = alt;
        }
        if (!bestImage && imageRaw)
            bestImage = (0, sitePlayback_1.safeHttpUrl)(imageRaw, baseUrl);
        if (bestTitle && bestImage)
            break;
        current = current.parent();
    }
    return { title: bestTitle, image: bestImage || FALLBACK_IMAGE };
}
function parsePosts(html, context, baseUrl) {
    const $ = context.cheerio.load(html);
    const results = [];
    const seen = {};
    const addAnchor = (element) => {
        const anchor = $(element);
        const href = (0, sitePlayback_1.safeHttpUrl)(anchor.attr("href"), baseUrl);
        if (!href || !isToonStreamPage(href) || !isContentPath(href) || seen[href])
            return;
        const card = extractCardData(anchor, baseUrl);
        const anchorTitle = (0, sitePlayback_1.cleanText)(anchor.attr("title") || anchor.text());
        const label = slugEpisodeLabel(href);
        let title = card.title || anchorTitle;
        if (!title || /^(view|watch|play|read more)$/i.test(title)) {
            title = (0, sitePlayback_1.slugToTitle)(new URL(href).pathname.split("/").filter(Boolean).pop() || "");
        }
        if (label && /^\d{1,2}x\d{1,3}$/.test(label))
            title = `${title} · ${label}`;
        if (!title || title.length < 2)
            return;
        seen[href] = true;
        results.push({ title, link: href, image: card.image });
    };
    // On the live home page the latest-episode tile's click target is a generic
    // "View" anchor, while the title and 1xN badge are siblings in its card.
    $("a[href*='/episode/'], a[href*='/episodes/'], a[href*='/series/'], a[href*='/movie/'], a[href*='/movies/']").each((_index, element) => addAnchor(element));
    // Fallback for themes that use ordinary WordPress article links.
    if (results.length === 0) {
        $("article, .bs, .bsx, .flw-item, .animepost, .movie-item, .film-item, .item, .post-item, .entry").each((_index, element) => {
            const card = $(element);
            const anchor = card.find("a[href]").first();
            if (anchor.length)
                addAnchor(anchor.get(0));
        });
    }
    return results.slice(0, 60);
}
const getPosts = function (_a) {
    return __awaiter(this, arguments, void 0, function* ({ filter, page, signal, providerContext, }) {
        if (!providerContext)
            return [];
        const url = buildPageUrl(filter, Math.max(1, Number(page) || 1));
        if (!isToonStreamPage(url))
            return [];
        try {
            const html = yield fetchHtml(url, providerContext, signal);
            return parsePosts(html, providerContext, url);
        }
        catch (_error) {
            return [];
        }
    });
};
exports.getPosts = getPosts;
const getSearchPosts = function (_a) {
    return __awaiter(this, arguments, void 0, function* ({ searchQuery, page, signal, providerContext, }) {
        const query = (0, sitePlayback_1.cleanText)(searchQuery);
        if (!query || !providerContext)
            return [];
        const url = new URL("/", BASE_URL);
        url.searchParams.set("s", query);
        if (page > 1)
            url.searchParams.set("paged", String(page));
        try {
            const html = yield fetchHtml(url.toString(), providerContext, signal);
            return parsePosts(html, providerContext, url.toString());
        }
        catch (_error) {
            return [];
        }
    });
};
exports.getSearchPosts = getSearchPosts;
