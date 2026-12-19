import type { Info, ProviderContext } from "../types";
import {
  DEFAULT_BASE_URL,
  absoluteUrl,
  cleanText,
  fetchPage,
  hostLabel,
  publicIdFromLink,
  readSettings,
  resolveTarget,
  thumbnailUrl,
} from "./common";

/** `<title>` and og:title both append the source site: "Clip - EPORNER". */
function stripSiteSuffix(title: string, target: string): string {
  let out = cleanText(title);
  const host = hostLabel(target);
  if (!out || !host) return out;
  const label = host.split(".")[0].toLowerCase();
  const brand = out.match(/\s+[-|–]\s+(.{1,30})$/);
  if (brand) {
    const text = cleanText(brand[1]);
    const norm = text.toLowerCase().replace(/[^a-z0-9]/g, "");
    // Only drop the tail when it really is the source site's own name.
    if (norm.length >= 4 && (label.indexOf(norm) >= 0 || norm.indexOf(label) >= 0)) {
      out = out.slice(0, brand.index);
    }
  }
  return cleanText(out);
}

function metaContent($: any, property: string): string {
  const byProperty = $('meta[property="' + property + '"]').first().attr("content");
  if (byProperty) return cleanText(byProperty);
  return cleanText($('meta[name="' + property + '"]').first().attr("content"));
}

/** VideoObject payload from any JSON-LD block on the destination page. */
function videoObject($: any): any {
  let video: any = null;
  let fallback: any = null;
  $('script[type="application/ld+json"]').each((_index: number, element: any) => {
    let parsed: any;
    try {
      parsed = JSON.parse(cleanText($(element).text()));
    } catch (_error) {
      return;
    }
    const items = Array.isArray(parsed) ? parsed : parsed && parsed["@graph"] ? parsed["@graph"] : [parsed];
    for (const item of items) {
      if (!item) continue;
      const type = item["@type"];
      const kinds = Array.isArray(type) ? type : [type];
      const isVideo = kinds && kinds.some((value: any) => String(value).toLowerCase() === "videoobject");
      if (isVideo && !video) {
        video = item;
        continue;
      }
      // Only used when the page publishes no VideoObject at all.
      if (!video && !fallback && (item.contentUrl || item.thumbnailUrl)) fallback = item;
    }
  });
  return video || fallback;
}

function keywordsOf(video: any): string[] {
  const raw = [video && video.keywords, video && video.genre].filter(Boolean);
  const parts: string[] = [];
  raw.forEach((value: any) => {
    const list = Array.isArray(value) ? value : String(value).split(/[,|]/);
    list.forEach((entry: any) => {
      const name = cleanText(entry);
      if (name && parts.indexOf(name) < 0 && parts.length < 14) parts.push(name);
    });
  });
  return parts;
}

/** ISO-8601 duration (`PT5M14S`) rendered as `5:14`. */
function durationOf(value: unknown): string {
  const iso = String(value || "").match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (iso) {
    const hours = Number(iso[1] || 0);
    const minutes = Number(iso[2] || 0);
    const seconds = Number(iso[3] || 0);
    if (!hours && !minutes && !seconds) return "";
    const pad = (n: number) => (n < 10 ? "0" + n : String(n));
    return hours ? hours + ":" + pad(minutes) + ":" + pad(seconds) : minutes + ":" + pad(seconds);
  }
  const plain = String(value || "").match(/^\d{1,3}:\d{2}(?::\d{2})?$/);
  return plain ? plain[0] : "";
}

export const getMeta = async function ({
  link,
  providerContext,
  signal,
}: {
  link: string;
  providerValue?: string;
  signal?: AbortSignal;
  providerContext: ProviderContext;
}): Promise<Info> {
  const settings = await readSettings(providerContext);
  const destination = await resolveTarget(link, providerContext, settings, signal);
  const pageUrl = destination || absoluteUrl(link, settings.baseUrl || DEFAULT_BASE_URL) || "";

  const empty: Info = {
    title: "",
    image: "",
    synopsis: "",
    imdbId: "",
    type: "movie",
    linkList: [],
    webUrl: pageUrl || undefined,
  };
  if (!pageUrl) return empty;

  let $: any = null;
  let html = "";
  try {
    const page = await fetchPage(pageUrl, providerContext, settings, {
      signal: signal,
      referer: settings.baseUrl + "/",
      firstParty: false,
    });
    html = page.html;
    if (html) $ = providerContext.cheerio.load(html);
  } catch (_error) {
    $ = null;
  }

  const video = $ ? videoObject($) : null;
  const ogTitle = $ ? metaContent($, "og:title") : "";
  const ogDescription = $ ? metaContent($, "og:description") : "";
  const ogImage = $ ? metaContent($, "og:image") : "";
  const htmlTitle = $ ? cleanText($("title").first().text()) : "";

  let title = stripSiteSuffix(ogTitle || (video && video.name) || htmlTitle, pageUrl);
  if (!title) {
    // Last resort: slug of the destination URL.
    try {
      const segments = new URL(pageUrl).pathname.split("/").filter(Boolean);
      title = cleanText(decodeURIComponent(segments[segments.length - 1] || "").replace(/[-_]+/g, " "));
    } catch (_error) {
      title = "";
    }
  }

  let image = absoluteUrl(ogImage || (video && (Array.isArray(video.thumbnailUrl) ? video.thumbnailUrl[0] : video.thumbnailUrl)) || (video && video.image), pageUrl);
  if (!image) image = thumbnailUrl(publicIdFromLink(link));

  const synopsis = cleanText(ogDescription || (video && video.description) || "").slice(0, 2000);
  const tags = keywordsOf(video || {});
  const duration = durationOf(video && video.duration);
  if (duration && tags.indexOf(duration) < 0) tags.push(duration);
  const source = hostLabel(pageUrl);
  if (source && tags.indexOf(source) < 0) tags.unshift(source);

  const rating = video && video.aggregateRating && video.aggregateRating.ratingValue
    ? String(video.aggregateRating.ratingValue)
    : "";

  const directLink = pageUrl;
  return {
    title: title,
    image: image,
    poster: image,
    synopsis: synopsis,
    imdbId: "",
    type: "movie",
    tags: tags,
    rating: rating || undefined,
    cast: [],
    linkList: [
      {
        title: "Video",
        directLinks: [
          {
            title: title || "Play",
            link: directLink,
            type: "movie" as const,
            description: duration || undefined,
          },
        ],
      },
    ],
    webUrl: pageUrl,
  };
};