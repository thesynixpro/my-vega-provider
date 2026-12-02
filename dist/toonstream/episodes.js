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
exports.getEpisodes = void 0;
exports.parseEpisodesFromHtml = parseEpisodesFromHtml;
const sitePlayback_1 = __sitePlaybackExports;
const BASE_URL = "https://toonstream.us/";
const SESSION_KEY = "toonstream.webSession";
function isSiteUrl(value) {
    try {
        const host = new URL(value).hostname.toLowerCase();
        return host === "toonstream.us" || host.endsWith(".toonstream.us");
    }
    catch (_error) {
        return false;
    }
}
function episodeCoordinates(value) {
    const text = (0, sitePlayback_1.cleanText)(value);
    const patterns = [
        /\bS\s*0*(\d{1,2})\s*\|?\s*E\s*0*(\d{1,3})\b/i,
        /\bS\s*0*(\d{1,2})\s*E\s*0*(\d{1,3})\b/i,
        /\b(\d{1,2})\s*[xX×]\s*(\d{1,3})\b/,
    ];
    for (const pattern of patterns) {
        const match = text.match(pattern);
        if (match)
            return { season: Number(match[1]), episode: Number(match[2]) };
    }
    const ep = text.match(/\b(?:episode|ep)\s*0*(\d{1,3})\b/i);
    if (ep)
        return { season: 1, episode: Number(ep[1]) };
    return null;
}
function coordinatesFromSlug(link) {
    try {
        const slug = new URL(link).pathname.split("/").filter(Boolean).pop() || "";
        return episodeCoordinates(slug.replace(/[-_]/g, " "));
    }
    catch (_error) {
        return null;
    }
}
function findEpisodeCoordinates(anchor, link) {
    let current = anchor;
    for (let depth = 0; depth < 9; depth += 1) {
        if (!current || !current.length)
            break;
        const text = (0, sitePlayback_1.cleanText)(current.text());
        if (text.length > 0 && text.length < 700) {
            const found = episodeCoordinates(text);
            if (found)
                return found;
        }
        current = current.parent();
    }
    return coordinatesFromSlug(link);
}
function parseEpisodesFromHtml(html, context, pageUrl) {
    const $ = context.cheerio.load(html);
    const result = [];
    const seen = {};
    // Actual ToonStream series markup links the word "View" to /episode/<slug>.
    // Do not filter by anchor text; identify the route first.
    $("a[href*='/episode/'], a[href*='/episodes/']").each((_index, element) => {
        const anchor = $(element);
        const link = (0, sitePlayback_1.safeHttpUrl)(anchor.attr("href"), pageUrl);
        if (!link || !isSiteUrl(link) || link === pageUrl || seen[link])
            return;
        let pathname = "";
        try {
            pathname = new URL(link).pathname.toLowerCase();
        }
        catch (_error) {
            return;
        }
        if (!/^\/episodes?\//.test(pathname))
            return;
        const coords = findEpisodeCoordinates(anchor, link);
        const slugTitle = (0, sitePlayback_1.slugToTitle)(pathname.split("/").filter(Boolean).pop() || "");
        const title = coords
            ? `Season ${coords.season} · Episode ${coords.episode}`
            : (/^view$|^watch$|^play$/i.test((0, sitePlayback_1.cleanText)(anchor.text())) ? slugTitle : (0, sitePlayback_1.cleanText)(anchor.attr("title") || anchor.text()) || slugTitle);
        if (!title)
            return;
        seen[link] = true;
        result.push({ title, link });
    });
    result.sort((a, b) => {
        const ca = episodeCoordinates(a.title);
        const cb = episodeCoordinates(b.title);
        if (ca && cb)
            return ca.season - cb.season || ca.episode - cb.episode;
        return a.title.localeCompare(b.title);
    });
    return result.slice(0, 300);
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
const getEpisodes = function (_a) {
    return __awaiter(this, arguments, void 0, function* ({ url, providerContext }) {
        const safePage = (0, sitePlayback_1.safeHttpUrl)(url, BASE_URL);
        if (!providerContext || !safePage || !isSiteUrl(safePage))
            return [];
        const session = yield (0, sitePlayback_1.readWebSession)(providerContext, SESSION_KEY);
        let html = "";
        try {
            html = yield fetchHtml(safePage, providerContext, session);
        }
        catch (_error) {
            html = "";
        }
        let episodes = html ? parseEpisodesFromHtml(html, providerContext, safePage) : [];
        if (episodes.length)
            return episodes;
        const gated = !html || (0, sitePlayback_1.isAccessGate)(html, safePage);
        const web = yield (0, sitePlayback_1.openUserPage)(providerContext, safePage, "ToonStream episodes", gated
            ? "ToonStream requires its own access step. Complete the site's displayed access option yourself, return to the series page if needed, and wait for its episodes to appear. Vega will not bypass the shortener or ads."
            : "Wait for the series page and its episode list to load. Vega reads the visible /episode/ links only.");
        if (web) {
            yield (0, sitePlayback_1.saveWebSession)(providerContext, SESSION_KEY, web);
            if (web.data)
                episodes = parseEpisodesFromHtml(web.data, providerContext, web.url || safePage);
        }
        if (episodes.length)
            return episodes;
        // Keep a visible action rather than showing a blank episode section.
        return [{
                title: "Open ToonStream episode list",
                link: safePage,
                description: "No public episode links were returned. Open the source page and complete its own access flow if displayed.",
            }];
    });
};
exports.getEpisodes = getEpisodes;
