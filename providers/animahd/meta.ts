import type { ProviderContext, Info } from "../types";
import { clean, absUrl, isHost, readRestSettings, getJson } from "../wpRest";

const PROVIDER_NAME = "AnimaHD";
const DEFAULT_BASE = "https://animahd.com";
const HOST = "animahd.com";

function slugOf(pageUrl: string): string {
  try {
    const parts = new URL(pageUrl).pathname.split("/").filter(Boolean);
    return parts.length ? parts[parts.length - 1] : "";
  } catch (_error) {
    return "";
  }
}

function featuredImage(post: any): string {
  const media = post && post._embedded ? post._embedded["wp:featuredmedia"] : undefined;
  if (Array.isArray(media) && media[0]) {
    return String(media[0].source_url || "");
  }
  return String((post && post._mal_cached_thumb) || "");
}

function categoryNames(post: any): string[] {
  const terms = post && post._embedded ? post._embedded["wp:term"] : undefined;
  if (!Array.isArray(terms)) return [];
  for (let i = 0; i < terms.length; i += 1) {
    if (Array.isArray(terms[i])) {
      return terms[i].map((term: any) => clean(term && term.name)).filter((name: string) => Boolean(name));
    }
  }
  return [];
}

export const getMeta = async function ({
  link,
  providerContext,
}: {
  link: string;
  provider: string;
  providerContext: ProviderContext;
}): Promise<Info> {
  const fallback: Info = {
    title: PROVIDER_NAME,
    image: "",
    synopsis: "AnimaHD metadata could not be loaded. Open the source page to check availability.",
    imdbId: "",
    type: "series",
    tags: [],
    cast: [],
    linkList: [],
    webUrl: "",
  };
  if (!providerContext) return fallback;

  const settings = await readRestSettings(providerContext, DEFAULT_BASE, HOST);
  const pageUrl = absUrl(String(link || ""), settings.baseUrl);
  if (!pageUrl || !isHost(pageUrl, HOST)) return fallback;
  fallback.webUrl = pageUrl;

  const slug = slugOf(pageUrl);
  if (!slug) return fallback;

  try {
    const data = await getJson(
      providerContext,
      settings.baseUrl + "/wp-json/wp/v2/posts?slug=" + encodeURIComponent(slug) + "&_embed",
      settings.timeoutMs,
    );
    const post = Array.isArray(data) ? data[0] : null;
    if (!post) return fallback;

    const tags = categoryNames(post).slice(0, 12);
    const year = clean(post._mal_cached_year);
    if (year && tags.indexOf(year) < 0) tags.push(year);

    return {
      title: clean(post.title ? post.title.rendered : "") || fallback.title,
      image: featuredImage(post),
      poster: featuredImage(post),
      synopsis:
        clean(post.yoast_head_json && post.yoast_head_json.description) ||
        clean(post.excerpt ? post.excerpt.rendered : "").slice(0, 2000),
      imdbId: "",
      type: "series",
      tags: tags,
      cast: [],
      rating: clean(post._mal_cached_score),
      // The post page carries the full per-season episode list. Playback itself
      // resolves through the third-party player, which this adapter does not
      // decode, so the stream stage yields nothing rather than a fake URL.
      linkList: [{ title: "Episodes", episodesLink: pageUrl }],
      webUrl: pageUrl,
    };
  } catch (_error) {
    return fallback;
  }
};
