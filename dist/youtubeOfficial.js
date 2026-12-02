"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.YOUTUBE_LOGO = void 0;
exports.detectLanguageLabels = detectLanguageLabels;
exports.readChannelFeed = readChannelFeed;
exports.makeMeta = makeMeta;
exports.makeStream = makeStream;
exports.YOUTUBE_LOGO = "https://www.google.com/s2/favicons?domain=youtube.com&sz=128";
/** Language labels are only surfaced when the official upload title explicitly declares them. */
function detectLanguageLabels(title) {
    const value = String(title || "");
    const labels = [];
    if (/\b(hindi|हिन्दी|हिंदी)\b/i.test(value))
        labels.push("Hindi");
    if (/\b(english|eng dub|en dub|eng sub|en sub|\[sub\]|\[en\])\b/i.test(value))
        labels.push("English");
    if (/\b(japanese|jpn|日本語|\[jp\])\b/i.test(value))
        labels.push("Japanese");
    if (/\b(sub|subbed|subtitle|subtitles|cc)\b/i.test(value))
        labels.push("Subtitles");
    if (/\b(dub|dubbed)\b/i.test(value))
        labels.push("Dub");
    return labels;
}
async function readChannelFeed(config, providerContext, signal) {
    const url = "https://www.youtube.com/feeds/videos.xml?channel_id=" + encodeURIComponent(config.channelId);
    const response = await providerContext.axios.get(url, {
        timeout: 20000, signal,
        headers: { "User-Agent": "Mozilla/5.0", "Accept": "application/atom+xml,application/xml,text/xml,*/*" },
    });
    const xml = typeof response.data === "string" ? response.data : String(response.data || "");
    if (!xml || xml.length < 40)
        throw new Error(config.name + " returned an empty YouTube feed");
    const $ = providerContext.cheerio.load(xml, { xmlMode: true });
    const posts = [];
    const seen = {};
    $("entry").each(function () {
        const entry = $(this);
        const id = String(entry.find("yt\\:videoId").first().text() || "").trim();
        const title = String(entry.find("title").first().text() || "").replace(/\s+/g, " ").trim();
        if (!id || !title || seen[id])
            return;
        seen[id] = true;
        const thumb = String(entry.find("media\\:thumbnail").first().attr("url") || "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg");
        const language = detectLanguageLabels(title);
        posts.push({
            title,
            link: "https://www.youtube.com/watch?v=" + id,
            image: thumb,
            provider: config.name,
            tag: language.length ? language.join(" · ") : "Official upload",
            cornerTag: /\b(ep(?:isode)?|part|season|s[0-9]+)\b/i.test(title) ? "Episode" : "Official",
        });
    });
    return posts;
}
function makeMeta(config, link, providerContext) {
    const idMatch = String(link || "").match(/[?&]v=([A-Za-z0-9_-]{6,})|youtu\.be\/([A-Za-z0-9_-]{6,})/);
    const id = idMatch ? (idMatch[1] || idMatch[2]) : "";
    const safeLink = id ? "https://www.youtube.com/watch?v=" + id : config.channelUrl;
    const image = id ? "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg" : config.logo;
    const title = id ? "Official anime video – " + config.name : config.name;
    const language = detectLanguageLabels(title);
    return {
        title, image, synopsis: "Official upload from " + config.name + ". Video playback is handled by YouTube; availability and language tracks depend on the publisher and your region.",
        imdbId: "", type: "movie", tags: ["Anime", "Official", "YouTube", ...language], cast: [],
        linkList: [{ title: config.name, directLinks: [{ title: "Watch on YouTube", link: safeLink, type: "movie", image }] }], webUrl: safeLink,
    };
}
function makeStream(config, link) {
    const idMatch = String(link || "").match(/[?&]v=([A-Za-z0-9_-]{6,})|youtu\.be\/([A-Za-z0-9_-]{6,})/);
    const id = idMatch ? (idMatch[1] || idMatch[2]) : "";
    if (!id)
        return [{ server: config.name, link: config.channelUrl, type: "webview", tag: "Open official channel" }];
    return [{ server: config.name + " – YouTube", link: "https://www.youtube.com/watch?v=" + id, type: "webview", tag: "Official YouTube player" }];
}
