import { Stream } from "./types";

/**
 * Pass through an explicitly supplied, direct MP4 or HLS URL.
 *
 * This intentionally does not fetch webpages, inspect embeds, follow third-party
 * host links, or extract media URLs from catalogue sites. The caller must
 * already have a direct media URL that it is authorised to play.
 */
export function getDirectMediaStream(server: string, value: unknown): Stream[] {
  const raw = String(value || "").trim();
  if (!raw) return [];

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch (_error) {
    return [];
  }

  if ((parsed.protocol !== "https:" && parsed.protocol !== "http:") || parsed.username || parsed.password) {
    return [];
  }

  let pathname = parsed.pathname.toLowerCase();
  try {
    pathname = decodeURIComponent(pathname);
  } catch (_error) {
    // Keep the URL's original pathname if it contains malformed escapes.
  }

  let type: "mp4" | "m3u8" | "" = "";
  if (pathname.endsWith(".mp4")) type = "mp4";
  else if (pathname.endsWith(".m3u8")) type = "m3u8";
  if (!type) return [];

  return [{
    server: server + (type === "m3u8" ? " HLS" : " MP4"),
    link: parsed.toString(),
    type,
    tag: type === "m3u8" ? "Direct HLS stream" : "Direct MP4 stream",
  }];
}
