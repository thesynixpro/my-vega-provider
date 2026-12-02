// @vega-provider toeianimation
// @vega-version 1.0.0
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getMeta = void 0;
const youtubeOfficial_1 = require("../youtubeOfficial");
const config_1 = require("./config");
const getMeta = async function ({ link, providerContext }) { return (0, youtubeOfficial_1.makeMeta)(config_1.config, link, providerContext); };
exports.getMeta = getMeta;
