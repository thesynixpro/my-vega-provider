// @vega-provider cinefreak
// @vega-version 1.2.0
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
const BASE_URL = "https://cinefreak.net";
const FALLBACK_IMAGE = "https://www.google.com/s2/favicons?domain=cinefreak.net&sz=128";
function cleanText(value) {
    return String(value || "").replace(/\s+/g, " ").replace(/&nbsp;/gi, " ").trim();
}
function safeUrl(value, base) {
    const raw = cleanText(value);
    if (!raw || /^(javascript:|data:|mailto:|tel:)/i.test(raw))
        return "";
    try {
        const url = new URL(raw, base);
        if (url.protocol !== "http:" && url.protocol !== "https:")
            return "";
        return url.toString();
    }
    catch (_error) {
        return "";
    }
}
function isCineFreakPage(value) {
    try {
        const host = new URL(value).hostname.toLowerCase();
        return host === "cinefreak.net" || host.endsWith(".cinefreak.net");
    }
    catch (_error) {
        return false;
    }
}
function buildPageUrl(filter, page) {
    let url;
    try {
        url = new URL(filter || "/", BASE_URL);
    }
    catch (_error) {
        url = new URL("/", BASE_URL);
    }
    if (page > 1) {
        if (url.searchParams.has("s")) {
            url.searchParams.set("paged", String(page));
        }
        else {
            url.pathname = url.pathname.replace(/\/+$/, "") + `/page/${page}/`;
        }
    }
    return url.toString();
}
function fetchHtml(url, context, signal) {
    return __awaiter(this, void 0, void 0, function* () {
        const response = yield context.axios.get(url, {
            headers: Object.assign(Object.assign({}, (context.commonHeaders || {})), { Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8", Referer: BASE_URL + "/" }),
            signal,
            timeout: 15000,
        });
        return typeof response.data === "string" ? response.data : String(response.data || "");
    });
}
function parsePosts(html, context, baseUrl) {
    const $ = context.cheerio.load(html);
    const results = [];
    const seen = {};
    const selectors = "article, .post-item, .post-card, .movie-item, .film-item, .item, .entry, .bs, .flw-item, .animepost";
    const add = (card) => {
        const imageNode = card.find("img").first();
        const titleAnchor = card.find(".entry-title a, .post-title a, h1 a, h2 a, h3 a, h4 a, h5 a, .title a, a[title]").first();
        const imageAnchor = imageNode.closest("a[href]");
        const anyAnchor = card.find("a[href]").first();
        const anchor = titleAnchor.length ? titleAnchor : (imageAnchor.length ? imageAnchor : anyAnchor);
        if (!anchor || !anchor.length)
            return;
        const href = safeUrl(anchor.attr("href"), baseUrl);
        if (!href || !isCineFreakPage(href))
            return;
        const pathname = new URL(href).pathname.toLowerCase();
        if (/^\/(category|tag|author|page|wp-|feed)(\/|$)/.test(pathname))
            return;
        const heading = card.find("h1, h2, h3, h4, h5, .entry-title, .post-title, .title").first();
        const title = cleanText(anchor.attr("title") || heading.text() || anchor.text() || imageNode.attr("alt"));
        if (!title || title.length < 3 || /^(watch|view|read more|download)$/i.test(title))
            return;
        if (seen[href])
            return;
        let image = cleanText(imageNode.attr("data-src") || imageNode.attr("data-lazy-src") || imageNode.attr("data-original") || imageNode.attr("src") || "");
        if (!image && imageNode.attr("srcset"))
            image = String(imageNode.attr("srcset")).split(",")[0].trim().split(/\s+/)[0];
        image = safeUrl(image, baseUrl) || FALLBACK_IMAGE;
        seen[href] = true;
        results.push({ title, link: href, image });
    };
    $(selectors).each((_index, element) => add($(element)));
    // Some pages use a custom card layout rather than <article> elements.
    if (results.length === 0) {
        $("main a[href], #content a[href], .site-main a[href]").each((_index, element) => {
            const anchor = $(element);
            const href = safeUrl(anchor.attr("href"), baseUrl);
            if (!href || !isCineFreakPage(href) || seen[href])
                return;
            const imageNode = anchor.find("img").first();
            if (!imageNode.length)
                return;
            const title = cleanText(anchor.attr("title") || imageNode.attr("alt") || anchor.text());
            if (!title || title.length < 3)
                return;
            const image = safeUrl(imageNode.attr("data-src") || imageNode.attr("data-lazy-src") || imageNode.attr("src"), baseUrl) || FALLBACK_IMAGE;
            seen[href] = true;
            results.push({ title, link: href, image });
        });
    }
    return results.slice(0, 48);
}
const getPosts = function (_a) {
    return __awaiter(this, arguments, void 0, function* ({ filter, page, signal, providerContext, }) {
        if (!providerContext)
            return [];
        const url = buildPageUrl(filter, Math.max(1, Number(page) || 1));
        if (!isCineFreakPage(url))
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
        const query = cleanText(searchQuery);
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
