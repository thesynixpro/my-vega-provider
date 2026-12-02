// @vega-provider anioneindia
// @vega-version 1.1.0
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getSearchPosts = exports.getPosts = void 0;
const youtubeOfficial_1 = require("../youtubeOfficial");
const config_1 = require("./config");
const getPosts = async function ({ signal, providerContext }) { return (0, youtubeOfficial_1.readChannelFeed)(config_1.config, providerContext, signal); };
exports.getPosts = getPosts;
const getSearchPosts = async function ({ searchQuery, signal, providerContext }) { const q = String(searchQuery || "").toLowerCase().trim(); if (!q)
    return []; const posts = await (0, youtubeOfficial_1.readChannelFeed)(config_1.config, providerContext, signal); return posts.filter(p => p.title.toLowerCase().includes(q)); };
exports.getSearchPosts = getSearchPosts;
