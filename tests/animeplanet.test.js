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

const BASE = "https://www.anime-planet.com";

const LISTING_HTML = `<!doctype html><html><body>
<ul class="cardDeck">
  <li><a href="/anime/all">All</a></li>
  <li><a href="/anime/frieren-beyond-journeys-end" class="tooltip">
    <div class="crop"><img alt="Frieren: Beyond Journey's End" data-src="https://cdn.anime-planet.com/anime/primary/frieren-beyond-journeys-end-1-285x399.webp?t=x" src="data:image/gif;base64,AA" /></div>
    <div class="statusArea"></div>
    <h3 class='cardName'>Frieren: Beyond Journey's End</h3>
  </a></li>
  <li><a href="/anime/dungeon-meshi" class="tooltip">
    <div class="crop"><img alt="Delicious in Dungeon" data-src="https://cdn.anime-planet.com/anime/primary/dungeon-meshi-1-285x399.webp" /></div>
    <h3 class='cardName'>Delicious in Dungeon</h3>
  </a></li>
</ul>
</body></html>`;

const DETAIL_HTML = `<!doctype html><html><head>
<meta property="og:image" content="https://cdn.anime-planet.com/anime/primary/frieren-beyond-journeys-end-1-285x399.webp" />
<title>Frieren: Beyond Journey's End | Anime-Planet</title></head><body>
<h1 itemprop="name">Frieren: Beyond Journey's End</h1>
<h2 class="aka">Alt titles: Sousou no Frieren</h2>
<div class="synopsis"><p>After the party of heroes defeated the Demon King, they restored peace to the land and returned to live their own lives - but the elven mage Frieren carries a heavy weight into the future.</p></div>
<div class="tags"><a href="/anime/all?tags=Adventure">Adventure</a><a href="/anime/all?tags=Drama">Drama</a></div>
<meta property="video:actor" content="Atsumi Tanezaki" />
<meta property="video:actor" content="Nobuhiko Okamoto" />
</body></html>`;

test("animeplanet lists real anime cards and ignores navigation links", async () => {
  const { context, calls } = makeContext({ [`${BASE}/anime/all`]: LISTING_HTML });
  const posts = await load("animeplanet", "posts").getPosts({
    filter: "all",
    page: 1,
    providerValue: "animeplanet",
    signal: undefined,
    providerContext: context,
  });

  assert.equal(calls.urls[0], `${BASE}/anime/all`);
  assert.equal(posts.length, 2);
  assert.deepEqual(posts.map((item) => item.title), ["Frieren: Beyond Journey's End", "Delicious in Dungeon"]);
  assert.equal(posts[0].link, `${BASE}/anime/frieren-beyond-journeys-end`);
  assert.equal(posts[0].image, "https://cdn.anime-planet.com/anime/primary/frieren-beyond-journeys-end-1-285x399.webp?t=x");
  assert.equal(posts[0].tag, "Metadata only");
  // The /anime/all navigation link must never become a post.
  assert.ok(!posts.some((item) => item.link === `${BASE}/anime/all`));
});

test("animeplanet search uses the name query and creates metadata-only tags", async () => {
  const { context, calls } = makeContext({ [`${BASE}/anime/all?name=frieren`]: LISTING_HTML });
  const posts = await load("animeplanet", "posts").getSearchPosts({
    searchQuery: "frieren",
    page: 1,
    providerValue: "animeplanet",
    signal: undefined,
    providerContext: context,
  });
  assert.equal(calls.urls[0], `${BASE}/anime/all?name=frieren`);
  assert.ok(posts.length > 0);
});

test("animeplanet meta reads the real title, image, tags and cast", async () => {
  const { context } = makeContext({ [`${BASE}/anime/frieren-beyond-journeys-end`]: DETAIL_HTML });
  const info = await load("animeplanet", "meta").getMeta({
    link: `${BASE}/anime/frieren-beyond-journeys-end`,
    provider: "animeplanet",
    providerContext: context,
  });

  assert.equal(info.title, "Frieren: Beyond Journey's End");
  assert.equal(info.image, "https://cdn.anime-planet.com/anime/primary/frieren-beyond-journeys-end-1-285x399.webp");
  assert.match(info.synopsis, /elven mage Frieren/);
  assert.ok(info.tags.includes("Metadata only"));
  assert.ok(info.tags.includes("Adventure"));
  assert.deepEqual(info.cast, ["Atsumi Tanezaki", "Nobuhiko Okamoto"]);
  assert.equal(info.type, "series");
});

test("animeplanet stream is an explicit metadata reference, never a fabricated URL", async () => {
  const stream = load("animeplanet", "stream");
  const result = await stream.getStream({ link: `${BASE}/anime/frieren-beyond-journeys-end`, type: "series", providerContext: {} });
  // A metadata database has nothing playable. Returning the source page with a
  // non-media "webview" type made the player feed it to Media3/ExoPlayer and
  // fail with ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED, so getStream returns [].
  assert.deepEqual(result, []);

  assert.deepEqual(await stream.getStream({ link: "https://example.com/anime/x", type: "series", providerContext: {} }), []);
  assert.deepEqual(await stream.getStream({ link: "not a url", type: "series", providerContext: {} }), []);
});

test("animeplanet catalog exposes more than one real listing filter", async () => {
  const catalog = load("animeplanet", "catalog").catalog;
  assert.ok(Array.isArray(catalog));
  assert.ok(catalog.length >= 2);
  assert.ok(!/open /i.test(catalog[0].title));
});