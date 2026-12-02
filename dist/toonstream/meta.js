// @vega-provider toonstream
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
exports.getMeta = void 0;
const BASE_URL = "https://toonstream.us";
const DOMAIN = "toonstream.us";
const FALLBACK_IMAGE = "https://www.google.com/s2/favicons?domain=toonstream.us&sz=128";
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
function isSitePage(value) {
    try {
        const host = new URL(value).hostname.toLowerCase();
        return host === DOMAIN || host.endsWith("." + DOMAIN);
    }
    catch (_error) {
        return false;
    }
}
function fetchHtml(url, context) {
    return __awaiter(this, void 0, void 0, function* () {
        const response = yield context.axios.get(url, {
            headers: Object.assign(Object.assign({}, (context.commonHeaders || {})), { Accept: "text/html,application/xhtml+xml,*/*;q=0.8", Referer: BASE_URL + "/" }),
            timeout: 15000,
        });
        return typeof response.data === "string" ? response.data : String(response.data || "");
    });
}
function extractEpisodeLinks(html, context, pageUrl) {
    const $ = context.cheerio.load(html);
    const result = [];
    const seen = {};
    const selectors = ".eplister a[href], .episodelist a[href], .episodes a[href], .episode-list a[href], .episodes-list a[href], .ep-list a[href], .ep-item a[href], .season-episodes a[href], a[href*='/episode/'], a[href*='/episodes/']";
    $(selectors).each((_index, element) => {
        const anchor = $(element);
        const link = safeUrl(anchor.attr("href"), pageUrl);
        if (!link || !isSitePage(link) || link === pageUrl || seen[link])
            return;
        const title = cleanText(anchor.attr("title") || anchor.text());
        if (!title || /^(watch|play|view|download)$/i.test(title))
            return;
        if (!/(episode|ep\.?\s*\d+|s\d+\s*e\d+|season\s*\d+)/i.test(title + " " + link))
            return;
        seen[link] = true;
        result.push({ title, link });
    });
    return result.slice(0, 250);
}
function extractSeasonLinks(html, context, pageUrl) {
    const $ = context.cheerio.load(html);
    const result = [];
    const seen = {};
    $(".seasons a[href], .season-list a[href], .season-tabs a[href], .seasons-list a[href], .season a[href], a[href*='/season/']").each((_index, element) => {
        const anchor = $(element);
        const raw = cleanText(anchor.attr("href"));
        if (!raw)
            return;
        const link = safeUrl(raw, pageUrl);
        if (!link || !isSitePage(link) || link === pageUrl || seen[link])
            return;
        const title = cleanText(anchor.attr("title") || anchor.text());
        if (!title || !/season|s\s*\d+/i.test(title))
            return;
        seen[link] = true;
        result.push({ title, link });
    });
    return result.slice(0, 30);
}
function extractDirectMedia(html, context, pageUrl) {
    const $ = context.cheerio.load(html);
    const result = [];
    const seen = {};
    const add = (value) => {
        const url = safeUrl(value, pageUrl);
        if (!url || seen[url])
            return;
        let path = "";
        try {
            path = decodeURIComponent(new URL(url).pathname).toLowerCase();
        }
        catch (_error) {
            return;
        }
        if (!path.endsWith(".mp4") && !path.endsWith(".m3u8"))
            return;
        seen[url] = true;
        result.push(url);
    };
    $("video[src], video source[src], source[src], meta[property='og:video'], meta[property='og:video:url'], a[href]").each((_index, element) => {
        const node = $(element);
        add(node.attr("src") || node.attr("content") || node.attr("href"));
    });
    // Only collect literal, directly exposed media URLs. No iframe crawling,
    // shortener handling, obfuscated script execution, or external-host requests.
    const scripts = $("script").toArray ? $("script").toArray() : [];
    scripts.forEach((script) => {
        const text = $(script).html() || "";
        const matches = String(text).replace(/\\\//g, "/").match(/https?:\/\/[^\s"'<>]+?\.(?:mp4|m3u8)(?:\?[^\s"'<>]*)?/gi) || [];
        matches.forEach((match) => add(match.replace(/[),;]+$/, "")));
    });
    return result;
}
const getMeta = function (_a) {
    return __awaiter(this, arguments, void 0, function* ({ link, providerContext }) {
        const fallback = {
            title: "ToonStream",
            image: FALLBACK_IMAGE,
            synopsis: "Metadata could not be loaded from the source page.",
            imdbId: "",
            type: "movie",
            tags: [],
            cast: [],
            linkList: [],
        };
        if (!providerContext || !isSitePage(link))
            return fallback;
        try {
            const html = yield fetchHtml(link, providerContext);
            const $ = providerContext.cheerio.load(html);
            const titleNode = $("h1.entry-title, .entry-title, main h1, h1").first();
            const title = cleanText(titleNode.text() || $("meta[property='og:title']").attr("content"))
                .replace(/\s*[|–-]\s*ToonStream.*$/i, "").trim() || fallback.title;
            const image = safeUrl($("meta[property='og:image']").attr("content") || $("meta[name='twitter:image']").attr("content") || $(".wp-post-image, article img, main img").first().attr("src"), link) || FALLBACK_IMAGE;
            const descriptionParts = [];
            $(".entry-content p, .post-content p, .description p, .synopsis p, article p, main p").each((_index, element) => {
                const value = cleanText($(element).text());
                if (value.length > 40 && descriptionParts.length < 3 && !/disclaimer|we do not host|third-party/i.test(value))
                    descriptionParts.push(value);
            });
            const synopsis = descriptionParts.join(" ").slice(0, 1200) || cleanText($("meta[name='description']").attr("content")) || "";
            const tags = [];
            $("a[rel='tag'], .cat-links a, .genres a, .genre a").each((_index, element) => {
                const tag = cleanText($(element).text());
                if (tag && tags.indexOf(tag) < 0 && tags.length < 20)
                    tags.push(tag);
            });
            const seasons = extractSeasonLinks(html, providerContext, link);
            const episodes = seasons.length ? [] : extractEpisodeLinks(html, providerContext, link);
            const media = extractDirectMedia(html, providerContext, link);
            const isSeries = seasons.length > 0 || episodes.length > 0 || /web[- ]series|series|season|episode/i.test(title + " " + synopsis);
            const linkList = [];
            if (media.length) {
                linkList.push({
                    title: "Direct playback",
                    directLinks: media.map((mediaUrl, index) => ({ title: `Source ${index + 1}`, link: mediaUrl, type: isSeries ? "series" : "movie" })),
                });
            }
            if (seasons.length) {
                seasons.forEach((season) => linkList.push({ title: season.title, episodesLink: season.link }));
            }
            else if (episodes.length) {
                linkList.push({
                    title: "Episodes",
                    directLinks: episodes.map((episode) => ({ title: episode.title, link: episode.link, type: "series" })),
                });
            }
            return {
                title,
                image,
                synopsis,
                imdbId: "",
                type: isSeries ? "series" : "movie",
                tags,
                cast: [],
                linkList,
            };
        }
        catch (_error) {
            return fallback;
        }
    });
};
exports.getMeta = getMeta;
