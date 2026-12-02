import type { ProviderContext, Info } from "../types";
import {
  PROVIDER_NAME,
  absoluteUrl,
  cleanText,
  fetchHtml,
  isAnikotoHost,
  readSettings,
} from "./common";

/** Strip the site suffix that some templates append to <title>. */
function cleanTitle(value: string): string {
  return cleanText(value)
    .replace(/\s*[|\u2013\u2014-]\s*AniKoto\s*(TV)?\s*$/i, "")
    .trim();
}

function metaRows($: any): Record<string, string> {
  const rows: Record<string, string> = {};
  $("div.bmeta .meta, .bmeta .meta, div.meta > div").each((_index: number, element: any) => {
    const node = $(element);
    const label = cleanText(node.find("span").first().text()).replace(/:$/, "");
    const value = cleanText(node.clone().children("span").remove().end().text());
    if (label && value) rows[label.toLowerCase()] = value;
  });
  return rows;
}

export const getMeta = async function ({
  link,
  providerContext,
}: {
  link: string;
  provider: string;
  providerContext: ProviderContext;
}): Promise<Info> {
  const settings = await readSettings(providerContext);
  const pageUrl = absoluteUrl(link, settings.baseUrl);
  const fallback: Info = {
    title: PROVIDER_NAME,
    image: "",
    synopsis: "AniKoto metadata could not be loaded. Open the source page to check its current availability.",
    imdbId: "",
    type: "series",
    tags: [],
    cast: [],
    linkList: pageUrl
      ? [{ title: "Source page", directLinks: [{ title: "Open AniKoto", link: pageUrl, type: "series" }] }]
      : [],
    webUrl: pageUrl || settings.baseUrl,
  };
  if (!providerContext || !pageUrl || !isAnikotoHost(pageUrl)) return fallback;

  try {
    const html = await fetchHtml(pageUrl, providerContext, settings.timeoutMs);
    const $ = providerContext.cheerio.load(html);

    const titleNode = $("h1.itemprop.name.title.d-title, #w-info h1, h1.d-title, h1").first();
    const title =
      cleanTitle(titleNode.text()) ||
      cleanTitle($("meta[property='og:title']").attr("content") || "") ||
      fallback.title;

    const alt = cleanText($("div.names, .names").first().text()).replace(/^\s*(alternative titles?|alt titles?)\s*[:\-]\s*/i, "");
    const synopsis = cleanText($("div.synopsis div.content, .synopsis .content, .synopsis").first().text()).slice(0, 2000);

    const image = absoluteUrl(
      $("#w-info .poster img").first().attr("src") ||
        $("#w-info .poster img").first().attr("data-src") ||
        $("meta[property='og:image']").attr("content"),
      pageUrl,
    );

    const rows = metaRows($);
    const kindRaw = (rows["type"] || "").toLowerCase();
    const isMovie = /movie/.test(kindRaw);

    const tags: string[] = [];
    (rows["genres"] || "")
      .split(",")
      .map((value: string) => cleanText(value))
      .forEach((value: string) => {
        if (value && tags.indexOf(value) < 0) tags.push(value);
      });
    [rows["type"], rows["status"], rows["premiered"], rows["duration"]].forEach((value: string) => {
      if (value && tags.indexOf(value) < 0) tags.push(value);
    });

    // Audio labels come from the page's own icon badges, never from assumptions.
    const subBadge = $("div.meta.icons i.sub, div.meta.icons i.fas.fa-closed-captioning").length;
    const dubBadge = $("div.meta.icons i.dub, div.meta.icons i.fas.fa-microphone").length;
    if (subBadge) tags.push("Subtitles");
    if (dubBadge) tags.push("Dub");

    const rating = cleanText($("div.meta.icons i.rating, .icons i.rating").first().text()) || (rows["score"] || "");

    // Episode numbering always comes from the page; the base watch URL is what
    // episodes.ts expands.
    let baseWatch = pageUrl;
    const watchRoot = $("[data-url]").first().attr("data-url");
    const resolvedRoot = absoluteUrl(watchRoot, pageUrl);
    if (resolvedRoot && isAnikotoHost(resolvedRoot)) baseWatch = resolvedRoot;

    let linkList: Info["linkList"];
    if (isMovie) {
      linkList = [
        {
          title: "Movie",
          directLinks: [{ title: title, link: pageUrl, type: "movie" }],
        },
      ];
    } else {
      linkList = [{ title: "Episodes", episodesLink: baseWatch }];
    }

    return {
      title: title,
      image: image,
      poster: image,
      synopsis: alt ? synopsis + "\n\nAlternative titles: " + alt : synopsis,
      imdbId: "",
      type: isMovie ? "movie" : "series",
      tags: tags,
      cast: [],
      rating: rating,
      linkList: linkList,
      webUrl: pageUrl,
    };
  } catch (_error) {
    return fallback;
  }
};
