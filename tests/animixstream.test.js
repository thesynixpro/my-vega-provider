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

const BASE = "https://animixstream.com";
const LIST_URL = `${BASE}/browse/trending`;
const DETAIL_URL = `${BASE}/anime/26`;
const WATCH_URL = `${BASE}/watch/26/1`;

// Trimmed from the live listing: a.card > top-badges + img.poster + h4 + card-sub.
const LIST_HTML = `<!doctype html><html><body>
<a class="card" href="/anime/26">
  <div class="top-badges"><span class="mini r">★ 7.9</span><span class="mini t">SERIES</span></div>
  <div class="imgwrap"><img class="poster imgfade" src="https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx20-dE6UHbFFg1A5.jpg" alt="Naruto" /></div>
  <div class="card-body"><h4>Naruto</h4><div class="card-sub"><span>👁 577.6K</span><span>2002 • Ep 220</span></div></div>
</a>
<a class="card" href="/anime/312">
  <div class="top-badges"><span class="mini r">★ 8.2</span><span class="mini t">SERIES</span></div>
  <div class="imgwrap"><img class="poster imgfade" src="https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx1735-kGfVm0YqCPcu.png" alt="Naruto Shippuden" /></div>
  <div class="card-body"><h4>Naruto: Shippuden</h4><div class="card-sub"><span>👁 210.6K</span><span>2007 • Ep 321</span></div></div>
</a>
</body></html>`;

const DETAIL_HTML = `<!doctype html><html><head>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"TVSeries","name":"Naruto","image":"https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx20-dE6UHbFFg1A5.jpg","description":"Naruto Uzumaki is a hyperactive ninja.","genre":["Action","Adventure"],"numberOfEpisodes":220}</script>
</head><body>
<div class="detail-poster"><img src="https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx20-dE6UHbFFg1A5.jpg" /></div>
<div class="detail-info"><h1>Naruto</h1>
<div class="meta-pills"><span class="pill hot">★ 7.9</span><span class="pill">2002</span><span class="pill">TV</span></div>
<div class="genre-chips"><a class="gchip" href="/genre/Action">Action</a><a class="gchip" href="/genre/Adventure">Adventure</a></div>
</div>
</body></html>`;

const WATCH_HTML = `<!doctype html><html><body>
<div class="player"><div class="frame"><iframe id="playerFrame" src="https://abysscdn.com/?v=69yCAQ_y-"></iframe></div></div>
<div class="ep-grid" data-current="1">
  <a class="ep-btn cur" data-ep="1" href="/watch/26/1">1</a>
  <a class="ep-btn" data-ep="2" href="/watch/26/2">2</a>
  <a class="ep-btn" data-ep="3" href="/watch/26/3">3</a>
</div>
</body></html>`;

test("animixstream lists the real .card markup with rating and type badges", async () => {
  const { context, calls } = makeContext({ [LIST_URL]: LIST_HTML });
  const posts = await load("animixstream", "posts").getPosts({
    filter: "/browse/trending",
    page: 1,
    providerValue: "animixstream",
    signal: undefined,
    providerContext: context,
  });

  assert.equal(calls.urls[0], LIST_URL);
  assert.deepEqual(posts.map((item) => item.title), ["Naruto", "Naruto: Shippuden"]);
  assert.equal(posts[0].link, DETAIL_URL);
  assert.equal(posts[0].image, "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx20-dE6UHbFFg1A5.jpg");
  assert.match(posts[0].tag, /SERIES/);
  assert.match(posts[0].tag, /7.9/);
});

test("animixstream adds the page query on later pages and searches via /search", async () => {
  const page2 = makeContext({ [`${BASE}/browse/trending?page=2`]: LIST_HTML });
  await load("animixstream", "posts").getPosts({
    filter: "/browse/trending",
    page: 2,
    providerValue: "animixstream",
    signal: undefined,
    providerContext: page2.context,
  });
  assert.equal(page2.calls.urls[0], `${BASE}/browse/trending?page=2`);

  const search = makeContext({ [`${BASE}/search?q=naruto`]: LIST_HTML });
  const results = await load("animixstream", "posts").getSearchPosts({
    searchQuery: "naruto",
    page: 1,
    providerValue: "animixstream",
    signal: undefined,
    providerContext: search.context,
  });
  assert.equal(search.calls.urls[0], `${BASE}/search?q=naruto`);
  assert.equal(results.length, 2);
});

test("animixstream meta reads the detail page and its JSON-LD", async () => {
  const { context } = makeContext({ [DETAIL_URL]: DETAIL_HTML });
  const info = await load("animixstream", "meta").getMeta({ link: DETAIL_URL, provider: "animixstream", providerContext: context });

  assert.equal(info.title, "Naruto");
  assert.equal(info.type, "series");
  assert.match(info.synopsis, /hyperactive ninja/);
  assert.ok(info.tags.includes("Action"));
  assert.ok(info.tags.includes("Adventure"));
  assert.equal(info.linkList[0].episodesLink, WATCH_URL);
});

test("animixstream episodes parse the watch page's .ep-grid in order", async () => {
  const { context } = makeContext({ [WATCH_URL]: WATCH_HTML });
  const episodes = await load("animixstream", "episodes").getEpisodes({ url: WATCH_URL, providerContext: context });
  assert.deepEqual(episodes.map((item) => item.title), ["Episode 1", "Episode 2", "Episode 3"]);
  assert.equal(episodes[1].link, `${BASE}/watch/26/2`);
});

test("animixstream passes through only direct MP4/HLS and never the player shell", async () => {
  const stream = load("animixstream", "stream");

  const hlsUrl = "https://cdn.example.org/hls/master.m3u8?sig=xyz";
  const hls = await stream.getStream({ link: hlsUrl, type: "m3u8", providerContext: {} });
  assert.equal(hls.length, 1);
  assert.equal(hls[0].type, "m3u8");
  assert.equal(hls[0].link, hlsUrl);

  assert.deepEqual(await stream.getStream({ link: WATCH_URL, type: "series", providerContext: {} }), []);
  assert.deepEqual(await stream.getStream({ link: "https://example.org/anime/1", type: "series", providerContext: {} }), []);
  assert.deepEqual(await stream.getStream({ link: hlsUrl, isDownload: true, providerContext: {} }), []);
});

test("animixstream fails closed without a sandbox context", async () => {
  const posts = load("animixstream", "posts");
  assert.deepEqual(await posts.getPosts({ filter: "/", page: 1 }), []);
  assert.deepEqual(await posts.getSearchPosts({ searchQuery: "x", page: 1 }), []);
});
