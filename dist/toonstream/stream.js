// @vega-provider toonstream
// @vega-version 1.1.0
"use strict";
function getDirectMediaStream(server, value) {
  var raw = String(value || "").trim();
  if (!raw) return [];
  var parsed;
  try { parsed = new URL(raw); } catch (_error) { return []; }
  if ((parsed.protocol !== "https:" && parsed.protocol !== "http:") || parsed.username || parsed.password) return [];
  var pathname = parsed.pathname.toLowerCase();
  try { pathname = decodeURIComponent(pathname); } catch (_error) {}
  var type = pathname.endsWith(".mp4") ? "mp4" : pathname.endsWith(".m3u8") ? "m3u8" : "";
  if (!type) return [];
  return [{ server: server + (type === "m3u8" ? " HLS" : " MP4"), link: parsed.toString(), type: type, tag: type === "m3u8" ? "Direct HLS stream" : "Direct MP4 stream" }];
}
exports.getStream = async function(args) { return getDirectMediaStream("ToonStream", args && args.link); };
