// @vega-provider toeianimation
// @vega-version 1.0.0
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getSearchPosts = exports.getPosts = void 0;
const youtubeOfficial_1 = require("../youtubeOfficial");
const config_1 = require("./config");
const getPosts = async function ({ signal, providerContext }) {
    const posts = await (0, youtubeOfficial_1.readChannelFeed)(config_1.config, providerContext, signal);
    return posts.filter((post) => !/\b(shorts?|teaser|trailer|preview|opening|ending|pv)\b/i.test(post.title));
};
exports.getPosts = getPosts;
const getSearchPosts = async function ({ searchQuery, signal, providerContext }) {
    const query = String(searchQuery || "").trim().toLowerCase();
    if (!query)
        return [];
    const posts = await (0, youtubeOfficial_1.readChannelFeed)(config_1.config, providerContext, signal);
    return posts.filter((post) => post.title.toLowerCase().includes(query));
};
exports.getSearchPosts = getSearchPosts;
