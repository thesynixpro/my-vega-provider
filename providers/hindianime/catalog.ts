// The filters map 1:1 onto the two arrays the site publishes in
// /api/catalog.json. "latest" is handled by the listing module as "no filter".
export const catalog = [
  { title: "All Series", filter: "series" },
  { title: "Latest Movies", filter: "movies" },
];

export const genres = [];
