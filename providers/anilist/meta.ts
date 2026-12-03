import type { ProviderContext, Info } from "../types";

/** Pull the numeric AniList id out of either a bare id or an "anilist:<id>" key. */
function idFromLink(link: string): number {
  const id = Number(String(link || "").replace(/^anilist:/, ""));
  return Number.isFinite(id) && id > 0 ? id : 0;
}

export async function getMeta({
  link,
  providerContext,
}: {
  link: string;
  provider: string;
  providerContext: ProviderContext;
}): Promise<Info> {
  const id = idFromLink(link);
  const fallback: Info = {
    title: "Anime metadata",
    image: "",
    synopsis: "AniList metadata unavailable.",
    imdbId: "",
    type: "series",
    // Metadata only: no seasons, episodes or streams exist, so there is no
    // Play action. The AniList page is reachable through `webUrl`.
    linkList: [],
    webUrl: "https://anilist.co/anime/",
  };
  if (!id) return fallback;

  try {
    const query =
      "query ($id:Int){Media(id:$id,type:ANIME){id title{romaji english native} coverImage{extraLarge large} description(asHtml:false) genres format seasonYear averageScore siteUrl}}";
    const response = await providerContext.axios.post(
      "https://graphql.anilist.co",
      { query: query, variables: { id: id } },
      { headers: { "Content-Type": "application/json", Accept: "application/json" }, timeout: 15000 },
    );
    const media = response.data && response.data.data ? response.data.data.Media : null;
    if (!media) return fallback;

    const url = media.siteUrl || `https://anilist.co/anime/${id}`;
    return {
      title: (media.title && (media.title.english || media.title.romaji || media.title.native)) || fallback.title,
      image: (media.coverImage && (media.coverImage.extraLarge || media.coverImage.large)) || "",
      poster: (media.coverImage && media.coverImage.large) || "",
      synopsis: String(media.description || "").replace(/<[^>]+>/g, " ").slice(0, 3000),
      imdbId: "",
      type: media.format === "MOVIE" ? "movie" : "series",
      tags: ([] as unknown[]).concat(media.genres || [], [media.seasonYear, media.format]).filter(Boolean).map(String),
      rating: media.averageScore ? `${media.averageScore}/100` : "",
      linkList: [],
      webUrl: url,
    };
  } catch (_error) {
    return fallback;
  }
}
