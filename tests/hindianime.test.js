const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const cheerio = require("cheerio");

const root = path.join(__dirname, "..", "dist");
const load = (provider, name) => require(path.join(root, provider, `${name}.js`));

function makeContext(jsonByUrl) {
  const store = {};
  const calls = { urls: [] };
  return {
    calls,
    context: {
      axios: {
        get: async (url) => {
          calls.urls.push(String(url));
          const body = jsonByUrl[String(url)];
          if (body === undefined) throw new Error(`Unexpected URL: ${url}`);
          return { data: body };
        },
      },
      cheerio,
      commonHeaders: { "User-Agent": "Vega test" },
      openWebView: async () => ({ data: "", cookies: "", cookieMap: {}, userAgent: "Vega test", url: "" }),
      kvStore: {
        get: async (key) => store[key],
        set: async (key, value) => {
          store[key] = value;
        },
        delete: async (key) => delete store[key],
        keys: async () => Object.keys(store),
        clear: async () => {
          Object.keys(store).forEach((key) => delete store[key]);
        },
      },
    },
  };
}

const BASE = "https://www.hindianime.site";

// Trimmed from the live /api/catalog.json: the two arrays the parser reads.
const CATALOG = {
  totalMovies: 1,
  totalSeries: 1,
  movies: [
    {
      id: "suzume-suzume-no-tojimari",
      title: "Suzume: Suzume no Tojimari",
      link: "https://watchanimeworld.one/movies/suzume-suzume-no-tojimari/",
      poster: "https://image.tmdb.org/t/p/w500/suzume.jpg",
      year: "2024",
      rating: 8.4,
      type: "movie",
      genres: ["Action", "Animation"],
      overview: "A journey across Japan to close the doors that let disaster through.",
    },
  ],
  series: [
    {
      id: "clevatess",
      title: "Clevatess",
      link: "https://watchanimeworld.one/series/clevatess/",
      poster: "https://image.tmdb.org/t/p/w500/clevatess.jpg",
      year: "2024",
      rating: 8.4,
      type: "SERIES",
      genres: ["Action", "Fantasy", "Animation"],
      overview: "Watch Clevatess in Full HD 1080p with Multi-Audio.",
      seasonsCount: 2,
      totalEpisodes: 24,
    },
  ],
};

test("hindianime builds same-host detail links from the public catalogue", async () => {
  const { context, calls } = makeContext({ [`${BASE}/api/catalog.json`]: CATALOG });
  const posts = await load("hindianime", "posts").getPosts({
    filter: "series",
    page: 1,
    providerValue: "hindianime",
    signal: undefined,
    providerContext: context,
  });

  assert.equal(calls.urls[0], `${BASE}/api/catalog.json`);
  assert.equal(posts.length, 1);
  assert.equal(posts[0].title, "Clevatess");
  // The card points at the site's own detail route, never the third-party host.
  assert.ok(posts[0].link.startsWith(`${BASE}/detail.html?`));
  assert.equal(new URL(posts[0].link).hostname, "www.hindianime.site");
  assert.equal(posts[0].image, "https://image.tmdb.org/t/p/w500/clevatess.jpg");
  assert.match(posts[0].tag, /SERIES/);
});

test("hindianime resolves the movies filter and any unknown filter to real posts", async () => {
  const { context } = makeContext({ [`${BASE}/api/catalog.json`]: CATALOG });

  const movies = await load("hindianime", "posts").getPosts({
    filter: "movies",
    page: 1,
    providerValue: "hindianime",
    signal: undefined,
    providerContext: context,
  });
  assert.equal(movies.length, 1);
  assert.equal(movies[0].title, "Suzume: Suzume no Tojimari");

  // A stale filter left in an installed copy must not blank the listing.
  const fallback = await load("hindianime", "posts").getPosts({
    filter: "latestEpisodes",
    page: 1,
    providerValue: "hindianime",
    signal: undefined,
    providerContext: context,
  });
  assert.equal(fallback.length, 2);
});

test("hindianime search filters the published catalogue by title", async () => {
  const { context } = makeContext({ [`${BASE}/api/catalog.json`]: CATALOG });
  const posts = await load("hindianime", "posts").getSearchPosts({
    searchQuery: "suzume",
    page: 1,
    providerValue: "hindianime",
    signal: undefined,
    providerContext: context,
  });
  assert.equal(posts.length, 1);
  assert.equal(posts[0].title, "Suzume: Suzume no Tojimari");
});

test("hindianime meta resolves through the detail route and stays metadata-only", async () => {
  const { context } = makeContext({ [`${BASE}/api/catalog.json`]: CATALOG });
  const link =
    `${BASE}/detail.html?link=` +
    encodeURIComponent("https://watchanimeworld.one/movies/suzume-suzume-no-tojimari/") +
    "&title=" +
    encodeURIComponent("Suzume: Suzume no Tojimari");

  const info = await load("hindianime", "meta").getMeta({ link, provider: "hindianime", providerContext: context });
  assert.equal(info.title, "Suzume: Suzume no Tojimari");
  assert.equal(info.type, "movie");
  assert.ok(info.tags.includes("Animation"));
  assert.deepEqual(info.linkList, []);
  assert.ok(info.webUrl.startsWith(`${BASE}/detail.html`));
});

test("hindianime never fabricates a stream", async () => {
  const stream = load("hindianime", "stream");
  assert.deepEqual(
    await stream.getStream({ link: `${BASE}/detail.html?link=x`, type: "series", providerContext: {} }),
    [],
  );
});

test("hindianime fails closed without a sandbox context", async () => {
  const posts = load("hindianime", "posts");
  assert.deepEqual(await posts.getPosts({ filter: "/", page: 1 }), []);
  assert.deepEqual(await posts.getSearchPosts({ searchQuery: "x", page: 1 }), []);
});
