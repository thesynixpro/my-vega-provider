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
exports.getEpisodes = void 0;
const BASE_URL = "https://toonstream.us";
function cleanText(value) { return String(value || "").replace(/\s+/g, " ").trim(); }
function isSiteUrl(value) {
    try {
        const host = new URL(value).hostname.toLowerCase();
        return host === "toonstream.us" || host.endsWith(".toonstream.us");
    }
    catch (_error) {
        return false;
    }
}
const getEpisodes = function (_a) {
    return __awaiter(this, arguments, void 0, function* ({ url, providerContext }) {
        if (!providerContext || !isSiteUrl(url))
            return [];
        try {
            const response = yield providerContext.axios.get(url, {
                headers: Object.assign(Object.assign({}, (providerContext.commonHeaders || {})), { Accept: "text/html,*/*;q=0.8", Referer: BASE_URL + "/home" }),
                timeout: 15000,
            });
            const html = typeof response.data === "string" ? response.data : String(response.data || "");
            const $ = providerContext.cheerio.load(html);
            const result = [];
            const seen = {};
            const selectors = ".eplister a[href], .episodelist a[href], .episodes a[href], .episode-list a[href], .episodes-list a[href], .ep-list a[href], .ep-item a[href], a[href*='/episode/'], a[href*='/episodes/']";
            $(selectors).each((_index, element) => {
                const anchor = $(element);
                const raw = String(anchor.attr("href") || "").trim();
                if (!raw)
                    return;
                let link = "";
                try {
                    link = new URL(raw, url).toString();
                }
                catch (_error) {
                    return;
                }
                if (!isSiteUrl(link) || link === url || seen[link])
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
        catch (_error) {
            return [];
        }
    });
};
exports.getEpisodes = getEpisodes;
