// hindi-anime.com is a Next.js App Router site. These filters map onto its
// server-rendered listing routes; the search module reads the site sitemap
// because the site's own /search page is rendered client-side only.
export const catalog = [
  { title: "Latest Episodes", filter: "/latest" },
  { title: "Popular", filter: "/popular" },
  { title: "Movies", filter: "/movies" },
];

export const genres = [
  { title: "Action", filter: "/genre/action" },
  { title: "Adventure", filter: "/genre/adventure" },
  { title: "Comedy", filter: "/genre/comedy" },
  { title: "Drama", filter: "/genre/drama" },
  { title: "Fantasy", filter: "/genre/fantasy" },
  { title: "Romance", filter: "/genre/romance" },
  { title: "Horror", filter: "/genre/horror" },
  { title: "Mystery", filter: "/genre/mystery" },
  { title: "Sci-Fi", filter: "/genre/sci-fi" },
  { title: "Thriller", filter: "/genre/thriller" },
  { title: "Sports", filter: "/genre/sports" },
  { title: "Isekai", filter: "/genre/isekai" },
  { title: "Slice of Life", filter: "/genre/slice-of-life" },
  { title: "Shounen", filter: "/genre/shounen" },
  { title: "Supernatural", filter: "/genre/supernatural" },
  { title: "Psychological", filter: "/genre/psychological" },
  { title: "School", filter: "/genre/school" },
  { title: "Super Power", filter: "/genre/super-power" },
];
