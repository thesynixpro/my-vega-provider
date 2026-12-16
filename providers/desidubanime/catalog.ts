import type { Catalog } from "../types";

/**
 * Ordered feeds ("popular", "updated", "date", "movies") are served by the
 * site's advanced-search endpoint; the remaining entries are server-rendered
 * genre/language archives.
 */
export const catalog: Catalog[] = [
  { title: "Trending Now", filter: "popular" },
  { title: "Latest Episodes", filter: "updated" },
  { title: "New Releases", filter: "date" },
  { title: "Anime Movies", filter: "movies" },
  { title: "Hindi Dubbed", filter: "/tag/hindi/" },
  { title: "Tamil Dubbed", filter: "/tag/tamil/" },
  { title: "Telugu Dubbed", filter: "/tag/telugu/" },
  { title: "English Dubbed", filter: "/tag/english/" },
  { title: "Action", filter: "/genre/action/" },
  { title: "Adventure", filter: "/genre/adventure/" },
  { title: "Comedy", filter: "/genre/comedy/" },
  { title: "Fantasy", filter: "/genre/fantasy/" },
  { title: "Isekai", filter: "/genre/isekai/" },
  { title: "Romance", filter: "/genre/romance/" },
  { title: "Shounen", filter: "/genre/shounen/" },
  { title: "Slice of Life", filter: "/genre/slice-of-life/" },
  { title: "Supernatural", filter: "/genre/supernatural/" },
];

export const genres: Catalog[] = [
  { title: "Action", filter: "/genre/action/" },
  { title: "Action & Adventure", filter: "/genre/action-adventure/" },
  { title: "Adventure", filter: "/genre/adventure/" },
  { title: "Comedy", filter: "/genre/comedy/" },
  { title: "Drama", filter: "/genre/drama/" },
  { title: "Ecchi", filter: "/genre/ecchi/" },
  { title: "Fantasy", filter: "/genre/fantasy/" },
  { title: "Harem", filter: "/genre/harem/" },
  { title: "Historical", filter: "/genre/historical/" },
  { title: "Horror", filter: "/genre/horror/" },
  { title: "Isekai", filter: "/genre/isekai/" },
  { title: "Mecha", filter: "/genre/mecha/" },
  { title: "Mystery", filter: "/genre/mystery/" },
  { title: "Romance", filter: "/genre/romance/" },
  { title: "School", filter: "/genre/school/" },
  { title: "Sci-Fi", filter: "/genre/sci-fi/" },
  { title: "Seinen", filter: "/genre/seinen/" },
  { title: "Shounen", filter: "/genre/shounen/" },
  { title: "Slice of Life", filter: "/genre/slice-of-life/" },
  { title: "Sports", filter: "/genre/sports/" },
  { title: "Supernatural", filter: "/genre/supernatural/" },
  { title: "Thriller", filter: "/genre/thriller/" },
];
