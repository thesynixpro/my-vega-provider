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
exports.getStream = void 0;
const BASE_URL = "https://toonstream.us";
const DOMAIN = "toonstream.us";
function cleanText(value) { return String(value || "").trim(); }
function sitePage(value) {
    try {
        const host = new URL(value).hostname.toLowerCase();
        return host === DOMAIN || host.endsWith("." + DOMAIN);
    }
    catch (_error) {
        return false;
    }
}
function mediaType(value) {
    try {
        const path = decodeURIComponent(new URL(value).pathname).toLowerCase();
        if (path.endsWith(".mp4"))
            return "mp4";
        if (path.endsWith(".m3u8"))
            return "m3u8";
    }
    catch (_error) { }
    return "";
}
function safeMedia(value, base) {
    const raw = cleanText(value);
    if (!raw || /^(javascript:|data:|mailto:|tel:)/i.test(raw))
        return "";
    try {
        const url = new URL(raw, base);
        if (url.protocol !== "https:" && url.protocol !== "http:")
            return "";
        return mediaType(url.toString()) ? url.toString() : "";
    }
    catch (_error) {
        return "";
    }
}
function fetchHtml(url, context, signal) {
    return __awaiter(this, void 0, void 0, function* () {
        const response = yield context.axios.get(url, {
            headers: Object.assign(Object.assign({}, (context.commonHeaders || {})), { Accept: "text/html,application/xhtml+xml,*/*;q=0.8", Referer: BASE_URL + "/" }),
            signal,
            timeout: 15000,
        });
        return typeof response.data === "string" ? response.data : String(response.data || "");
    });
}
function extractDirectSources(html, context, pageUrl) {
    const $ = context.cheerio.load(html);
    const urls = [];
    const seen = {};
    const add = (value) => {
        const media = safeMedia(value, pageUrl);
        if (media && !seen[media]) {
            seen[media] = true;
            urls.push(media);
        }
    };
    $("video[src], video source[src], source[src], meta[property='og:video'], meta[property='og:video:url'], a[href]").each((_index, element) => {
        const node = $(element);
        add(node.attr("src") || node.attr("content") || node.attr("href"));
    });
    // Literal direct file URLs only; intentionally do not inspect iframe URLs or
    // contact third-party file hosts, ad shorteners, CAPTCHA, or protected players.
    const scripts = $("script").toArray ? $("script").toArray() : [];
    scripts.forEach((script) => {
        const text = String($(script).html() || "").replace(/\\\//g, "/");
        const matches = text.match(/https?:\/\/[^\s"'<>]+?\.(?:mp4|m3u8)(?:\?[^\s"'<>]*)?/gi) || [];
        matches.forEach((match) => add(match.replace(/[),;]+$/, "")));
    });
    return urls;
}
const getStream = function (_a) {
    return __awaiter(this, arguments, void 0, function* ({ link, signal, providerContext, isDownload }) {
        if (isDownload)
            return [];
        const direct = safeMedia(link, link);
        if (direct) {
            const type = mediaType(direct);
            return [{
                    server: "ToonStream" + (type === "m3u8" ? " HLS" : " MP4"),
                    link: direct,
                    type,
                    tag: type === "m3u8" ? "Direct HLS stream" : "Direct MP4 stream",
                }];
        }
        if (!providerContext || !sitePage(link))
            return [];
        try {
            const html = yield fetchHtml(link, providerContext, signal);
            const sources = extractDirectSources(html, providerContext, link);
            return sources.map((source, index) => {
                const type = mediaType(source);
                return {
                    server: "ToonStream" + (sources.length > 1 ? ` ${index + 1}` : "") + (type === "m3u8" ? " HLS" : " MP4"),
                    link: source,
                    type,
                    tag: type === "m3u8" ? "Direct HLS stream" : "Direct MP4 stream",
                    headers: Object.assign(Object.assign({}, (providerContext.commonHeaders || {})), { Referer: link }),
                };
            });
        }
        catch (_error) {
            return [];
        }
    });
};
exports.getStream = getStream;
