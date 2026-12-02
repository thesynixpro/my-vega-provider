// @vega-provider toeianimation
// @vega-version 1.0.0
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getStream = void 0;
const youtubeOfficial_1 = require("../youtubeOfficial");
const config_1 = require("./config");
const getStream = async function ({ link }) { return (0, youtubeOfficial_1.makeStream)(config_1.config, link); };
exports.getStream = getStream;
