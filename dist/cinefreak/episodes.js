// @vega-provider cinefreak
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
const BASE_URL = "https://cinefreak.net/";
const SESSION_KEY = "cinefreak.webSession";
const ALLOWED_LINK_HOSTS = ["cinefreak.net", "cinecloud.top"];
function isAllowedHost(value) {
    try {
        const host = new URL(value).hostname.toLowerCase();
        return ALLOWED_LINK_HOSTS.some((allowed) => host === allowed || host.endsWith("." + allowed));
    }
    catch (_error) {
        return false;
    }
}
function episodeNumber(value) {
    const match = (0, sitePlayback_1.cleanText)(value).match(/\b(?:episode|ep)\s*0*(\d{1,3})\b/i);
    return match ? Number(match[1]) : null;
}
function seasonNumber(value) {
    const match = (0, sitePlayback_1.cleanText)(value).match(/\bseason\s*0*(\d{1,2})\b/i);
    return match ? Number(match[1]) : null;
}
function findEpisodeContext(anchor) {
    let current = anchor;
    for (let depth = 0; depth < 11; depth += 1) {
        if (!current || !current.length)
            break;
        const text = (0, sitePlayback_1.cleanText)(current.text());
        if (text && text.length <= 1400) {
            const matches = text.match(/\b(?:episode|ep)\s*0*\d{1,3}\b/gi) || [];
            const unique = Array.from(new Set(matches.map((value) => episodeNumber(value)).filter((n) => n !== null)));
            if (unique.length === 1)
                return text;
        }
        current = current.parent();
    }
    return "";
}
function findPreviousEpisodeContext(html, link) {
    const position = html.indexOf(link);
    if (position < 0)
        return "";
    // Some themes render the EP label as a sibling before the external Watch
    // anchor, so it is not present in that anchor's parent text. Use the nearest
    // preceding public label as a fallback for the same episode row.
    const prefix = html.slice(Math.max(0, position - 2400), position);
    const episodePattern = /\b(?:episode|ep)\s*0*(\d{1,3})\b/gi;
    let episodeMatch;
    let lastEpisode = null;
    while ((episodeMatch = episodePattern.exec(prefix)) !== null)
        lastEpisode = episodeMatch;
    if (!lastEpisode)
        return "";
    const seasonPattern = /\bseason\s*0*(\d{1,2})\b/gi;
    let seasonMatch;
    let lastSeason = null;
    while ((seasonMatch = seasonPattern.exec(prefix)) !== null)
        lastSeason = seasonMatch;
    return `${lastSeason ? `Season ${lastSeason[1]} ` : ""}Episode ${lastEpisode[1]}`;
}
function slugEpisodeNumber(value) {
    try {
        const slug = new URL(value).pathname.split("/").filter(Boolean).pop() || "";
        const match = slug.match(/(?:episode|ep)[-_ ]?0*(\d{1,3})/i) || slug.match(/(?:^|[-_])s?\d{1,2}[-_ ]?e(p)?[-_ ]?0*(\d{1,3})/i);
        if (!match)
            return null;
        return Number(match[1] || match[3]);
    }
    catch (_error) {
        return null;
    }
}
/** Parse CineFreak's episode rows and their generic Watch / quality links. */
function parseEpisodesFromHtml(html, context, pageUrl) {
    const $ = context.cheerio.load(html);
    const groups = {};
    $("a[href]").each((_index, element) => {
        var _a, _b;
        const anchor = $(element);
        const link = (0, sitePlayback_1.safeHttpUrl)(anchor.attr("href"), pageUrl);
        if (!link || !isAllowedHost(link))
            return;
        const host = new URL(link).hostname.toLowerCase();
        const pathname = new URL(link).pathname.toLowerCase();
        const anchorText = (0, sitePlayback_1.cleanText)(anchor.attr("title") || anchor.text());
        const contextText = findEpisodeContext(anchor) || findPreviousEpisodeContext(html, link) || anchorText;
        const ep = (_a = episodeNumber(contextText)) !== null && _a !== void 0 ? _a : slugEpisodeNumber(link);
        if (ep === null)
            return;
        const season = (_b = seasonNumber(contextText)) !== null && _b !== void 0 ? _b : 0;
        const key = `${season}-${ep}`;
        const isCineCloud = host === "cinecloud.top" || host.endsWith(".cinecloud.top");
        const isCineFreak = host === "cinefreak.net" || host.endsWith(".cinefreak.net");
        const isWatch = /^(watch|play|stream|watch now)$/i.test(anchorText) || /\bwatch\b/i.test(anchorText);
        const isQuality = /\b(360|480|720|1080|1440|2160)p\b/i.test(anchorText) && !/subtitle|esub|srt/i.test(anchorText);
        // Episode rows link to CineCloud. Do not treat unrelated article/footer links
        // as playable, and do not attempt to follow third-party shorteners.
        if (isCineCloud && !isWatch && !isQuality)
            return;
        if (isCineFreak && !/^\/episode(?:s)?\//i.test(pathname) && !/\b(watch|play)\b/i.test(anchorText))
            return;
        if (!groups[key]) {
            groups[key] = {
                title: `${season ? `Season ${season} · ` : ""}Episode ${ep}`,
                watch: "",
                fallback: "",
                description: (0, sitePlayback_1.cleanText)(contextText).slice(0, 240),
                season,
                episode: ep,
            };
        }
        if (isWatch && !groups[key].watch)
            groups[key].watch = link;
        if ((isQuality || isCineFreak) && !groups[key].fallback)
            groups[key].fallback = link;
    });
    return Object.keys(groups)
        .sort((a, b) => groups[a].season - groups[b].season || groups[a].episode - groups[b].episode)
        .map((key) => {
        const entry = groups[key];
        return { title: entry.title, link: entry.watch || entry.fallback, description: entry.description };
    })
        .filter((item) => !!item.link)
        .slice(0, 300);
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
        if (!providerContext || !safePage || !/^cinefreak\.net$/i.test(new URL(safePage).hostname))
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
        // The on-page Prepare Stream control and some episode panels are JavaScript
        // rendered. Open the official page for the user, without auto-clicking it.
        const web = yield (0, sitePlayback_1.openUserPage)(providerContext, safePage, "CineFreak episodes", "Wait for the episode list. If the source page offers its own Prepare Stream button, you may tap it yourself. Vega only reads visible episode links and does not bypass ads or shorteners.");
        if (web) {
            yield (0, sitePlayback_1.saveWebSession)(providerContext, SESSION_KEY, web);
            if (web.data)
                episodes = parseEpisodesFromHtml(web.data, providerContext, web.url || safePage);
        }
        if (episodes.length)
            return episodes;
        return [{
                title: "Open CineFreak episode list",
                link: safePage,
                description: "Individual episode links were not exposed in the returned page. Open the source page to view its current episode list.",
            }];
    });
};
exports.getEpisodes = getEpisodes;
