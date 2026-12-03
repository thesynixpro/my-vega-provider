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

// Trimmed from the live /api/series.json: only the fields the parser reads.
const SERIES = {
  latestEpisodes: [
    {
      title: "Clevatess",
      link: "https://watchanimeworld.one/series/clevatess/",
      poster: "https://image.tmdb.org/t/p/w500/clevatess.jpg",
      type: "series",
      episode: 12,
      rating: 7.6,
      status: "Airing",
    },
  ],
  topAiring: [
    {
      title: "Tamon's B-Side",
      link: "https://watchanimeworld.one/series/tamon-s-b-side/",
      poster: "https://image.tmdb.org/t/p/w500/tamon.jpg",
      type: "series",
      episodes: 18,
    },
  ],
  mostPopular: [],
  completedSeries: [],
  latestMovies: [
    {
      title: "Suzume: Suzume no Tojimari",
      link: "https://watchanimeworld.one/movies/suzume-suzume-no-tojimari/",
      poster: "https://image.tmdb.org/t/p/w500/suzume.jpg",
      type: "movie",
      genres: ["Action", "Animation"],
      overview: "A journey across Japan to close the doors that let disaster through.",
    },
  ],
};

test("hindianime builds same-host detail links from the public JSON", async () => {
  const { context, calls } = makeContext({ [`${BASE}/api/series.json`]: SERIES });
  const posts = await load("hindianime", "posts").getPosts({
    filter: "latestEpisodes",
    page: 1,
    providerValue: "hindianime",
    signal: undefined,
    providerContext: context,
  });

  assert.equal(calls.urls[0], `${BASE}/api/series.json`);
  assert.equal(posts.length, 1);
  assert.equal(posts[0].title, "Clevatess");
  // The card points at the site's own detail route, never the third-party host.
  assert.ok(posts[0].link.startsWith(`${BASE}/detail.html?`));
  assert.equal(new URL(posts[0].link).hostname, "www.hindianime.site");
  assert.equal(posts[0].image, "https://image.tmdb.org/t/p/w500/clevatess.jpg");
  assert.match(posts[0].tag, /SERIES/);
});

test("hindianime search filters the published catalogue by title", async () => {
  const { context } = makeContext({ [`${BASE}/api/series.json`]: SERIES });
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
  const { context } = makeContext({ [`${BASE}/api/series.json`]: SERIES });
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
