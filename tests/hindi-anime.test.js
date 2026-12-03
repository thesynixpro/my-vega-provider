const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const cheerio = require("cheerio");

const root = path.join(__dirname, "..", "dist");
const load = (provider, name) => require(path.join(root, provider, `${name}.js`));

function makeContext(htmlByUrl) {
  const store = {};
  const calls = { urls: [] };
  return {
    calls,
    context: {
      axios: {
        get: async (url) => {
          calls.urls.push(String(url));
          const body = htmlByUrl[String(url)];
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

const BASE = "https://hindi-anime.com";

// Trimmed from the live /popular listing (single <a> per card).
const POPULAR_HTML = `
<section>
  <a href="/anime/naruto-shippuden" class="group flex items-center gap-4 p-3">
    <div><img alt="Naruto Shippuden" src="https://image.tmdb.org/t/p/w500/naruto.jpg"/></div>
    <div class="min-w-0 flex-1">
      <p class="truncate font-semibold text-text-primary">Naruto Shippuden</p>
      <div class="text-xs text-text-muted"><span>8.6</span><span>2021</span><span>TV</span></div>
    </div>
  </a>
  <a href="/anime/solo-leveling" class="group flex items-center gap-4 p-3">
    <div><img alt="Solo Leveling" src="https://image.tmdb.org/t/p/w500/solo.jpg"/></div>
    <div class="min-w-0 flex-1"><p class="truncate font-semibold text-text-primary">Solo Leveling</p></div>
  </a>
</section>
<footer><a href="/genre/action">Action</a></footer>
`;

// Trimmed from the live /genre/action grid: one big anchor per card, the title
// in an <h3> and the genre/language as plain text (not a nested link).
const GENRE_HTML = `
<div class="grid">
  <a href="/anime/3below-tales-of-arcadia" class="card">
    <img alt="3Below artwork" src="https://image.tmdb.org/t/p/w500/3below.jpg"/>
    <span>TV</span><span>Full</span>
    <h3 class="font-display">3Below: Tales of Arcadia</h3>
    <span>Hindiction</span>
  </a>
  <a href="/anime/arcane" class="card">
    <img alt="Arcane artwork" src="https://image.tmdb.org/t/p/w500/arcane.jpg"/>
    <h3 class="font-display">Arcane</h3>
    <span>Hindiaction</span>
  </a>
</div>
`;

// Trimmed from the live /latest recent-drops grid (cards link to /watch/...).
const LATEST_HTML = `
<div class="grid">
  <a href="/watch/the-detective-is-already-dead/ep-2-6" class="card">
    <img alt="Episode 6" src="https://image.tmdb.org/t/p/w1280/detective.jpg"/>
    <p class="truncate text-xs font-semibold text-text-primary">The Detective Is Already Dead</p>
    <p class="truncate text-[11px]">EP 6</p>
  </a>
</div>
`;

// Trimmed from the live /anime/naruto-shippuden server-rendered detail page.
const DETAIL_HTML = `
<html><head>
  <title>Naruto Shippuden Hindi Dubbed | Hindi Anime</title>
  <meta property="og:title" content="Naruto Shippuden Hindi Dubbed | Hindi Anime"/>
  <meta property="og:description" content="It has been two and a half years since Naruto Uzumaki left Konohagakure."/>
  <meta property="og:image" content="https://image.tmdb.org/t/p/w500/naruto.jpg"/>
  <meta property="og:type" content="video.tv_show"/>
</head><body>
  <main>
    <h1>Naruto Shippuden</h1>
    <div><span>8.5</span><span>TV</span><span>Ongoing</span><span>32 Episodes</span></div>
    <div class="flex flex-wrap gap-2">
      <a href="/genre/action">action</a><a href="/genre/adventure">adventure</a><a href="/genre/fantasy">fantasy</a>
    </div>
    <section>
      <h2>Episodes</h2>
      <a href="/watch/naruto-shippuden/ep-1-1" class="ep">01</a>
      <a href="/watch/naruto-shippuden/ep-1-2" class="ep">02</a>
      <a href="/watch/naruto-shippuden/ep-1-32" class="ep">32</a>
    </section>
    <a href="/genre/action">action</a>
  </main>
  <footer><a href="/genre/action">Action</a></footer>
</body></html>
`;

const SITEMAP_XML = `<?xml version="1.0"?>
<urlset>
  <url><loc>https://hindi-anime.com/</loc></url>
  <url><loc>https://hindi-anime.com/latest</loc></url>
  <url><loc>https://hindi-anime.com/anime/naruto-shippuden</loc></url>
  <url><loc>https://hindi-anime.com/anime/one-piece</loc></url>
  <url><loc>https://hindi-anime.com/anime/demon-slayer</loc></url>
</urlset>`;

test("hindi-anime parses the server-rendered popular listing", async () => {
  const { context, calls } = makeContext({ [`${BASE}/popular`]: POPULAR_HTML });
  const posts = await load("hindi-anime", "posts").getPosts({
    filter: "/popular",
    page: 1,
    providerValue: "hindi-anime",
    signal: undefined,
    providerContext: context,
  });

  assert.equal(calls.urls[0], `${BASE}/popular`);
  assert.equal(posts.length, 2);
  assert.equal(posts[0].title, "Naruto Shippuden");
  assert.equal(posts[0].link, `${BASE}/anime/naruto-shippuden`);
  assert.equal(posts[0].image, "https://image.tmdb.org/t/p/w500/naruto.jpg");
  // The footer /genre/ link must not become a card.
  assert.ok(posts.every((post) => post.link.includes("/anime/")));
});

test("hindi-anime parses genre grids and derives /anime links from /watch cards", async () => {
  const { context } = makeContext({
    [`${BASE}/genre/action`]: GENRE_HTML,
    [`${BASE}/latest`]: LATEST_HTML,
  });

  const genre = await load("hindi-anime", "posts").getPosts({
    filter: "/genre/action",
    page: 1,
    providerValue: "hindi-anime",
    signal: undefined,
    providerContext: context,
  });
  assert.equal(genre.length, 2);
  assert.equal(genre[0].title, "3Below: Tales of Arcadia");
  assert.equal(genre[0].link, `${BASE}/anime/3below-tales-of-arcadia`);

  // /latest cards link to /watch/<slug>/ep-N-M; the canonical detail URL is derived.
  const latest = await load("hindi-anime", "posts").getPosts({
    filter: "/latest",
    page: 1,
    providerValue: "hindi-anime",
    signal: undefined,
    providerContext: context,
  });
  assert.equal(latest.length, 1);
  assert.equal(latest[0].link, `${BASE}/anime/the-detective-is-already-dead`);
});

test("hindi-anime search reads the site sitemap because /search is client-rendered", async () => {
  const { context, calls } = makeContext({ [`${BASE}/sitemap.xml`]: SITEMAP_XML });
  const posts = await load("hindi-anime", "posts").getSearchPosts({
    searchQuery: "naruto",
    page: 1,
    providerValue: "hindi-anime",
    signal: undefined,
    providerContext: context,
  });

  assert.equal(calls.urls[0], `${BASE}/sitemap.xml`);
  assert.equal(posts.length, 1);
  assert.equal(posts[0].title, "Naruto Shippuden");
  assert.equal(posts[0].link, `${BASE}/anime/naruto-shippuden`);
});

test("hindi-anime meta reads the server-rendered detail page and lists episodes", async () => {
  const { context } = makeContext({ [`${BASE}/anime/naruto-shippuden`]: DETAIL_HTML });
  const info = await load("hindi-anime", "meta").getMeta({
    link: `${BASE}/anime/naruto-shippuden`,
    provider: "hindi-anime",
    providerContext: context,
  });

  assert.equal(info.title, "Naruto Shippuden");
  assert.equal(info.type, "series");
  assert.equal(info.image, "https://image.tmdb.org/t/p/w500/naruto.jpg");
  assert.ok(info.tags.includes("action"));
  assert.equal(info.linkList.length, 1);
  assert.equal(info.linkList[0].episodesLink, `${BASE}/anime/naruto-shippuden`);
  assert.ok(info.webUrl.startsWith(BASE));
});

test("hindi-anime episodes are parsed from the server-rendered detail anchor grid", async () => {
  const { context } = makeContext({ [`${BASE}/anime/naruto-shippuden`]: DETAIL_HTML });
  const episodes = await load("hindi-anime", "episodes").getEpisodes({
    url: `${BASE}/anime/naruto-shippuden`,
    providerContext: context,
  });

  assert.deepEqual(
    episodes.map((episode) => episode.link),
    [
      `${BASE}/watch/naruto-shippuden/ep-1-1`,
      `${BASE}/watch/naruto-shippuden/ep-1-2`,
      `${BASE}/watch/naruto-shippuden/ep-1-32`,
    ],
  );
  assert.equal(episodes[0].title, "Episode 1");
});

test("hindi-anime passes an explicitly supplied direct media URL through", async () => {
  const streams = await load("hindi-anime", "stream").getStream({
    link: "https://cdn.example.org/video.mp4",
    type: "mp4",
    providerContext: {},
  });
  assert.equal(streams.length, 1);
  assert.equal(streams[0].type, "mp4");
  assert.equal(streams[0].link, "https://cdn.example.org/video.mp4");
});

test("hindi-anime never fabricates a stream from a watch page", async () => {
  const { context } = makeContext({ [`${BASE}/watch/naruto-shippuden/ep-1-1`]: "<html><body>player</body></html>" });
  const streams = await load("hindi-anime", "stream").getStream({
    link: `${BASE}/watch/naruto-shippuden/ep-1-1`,
    type: "series",
    providerContext: context,
  });
  assert.deepEqual(streams, []);
});

test("hindi-anime fails closed without a sandbox context", async () => {
  const posts = load("hindi-anime", "posts");
  assert.deepEqual(await posts.getPosts({ filter: "/latest", page: 1 }), []);
  assert.deepEqual(await posts.getSearchPosts({ searchQuery: "naruto", page: 1 }), []);
});
