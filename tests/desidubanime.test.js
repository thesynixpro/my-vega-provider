// Contract tests for the DesiDubAnime adapter (desidubanime.me).
//
// The live site is a WordPress kiranime_pro install behind a Cloudflare check,
// so these fixtures mirror the shapes the adapter actually consumes:
//   - article.anime-card cards from the advanced_search AJAX payload,
//   - the /anime/<slug>/ detail page (h1 spans, dl meta, season buttons),
//   - the get_episodes AJAX rows,
//   - watch-page `data-embed-id` players and a StreamRuby master playlist URL.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const cheerio = require("cheerio");

const root = path.join(__dirname, "..", "dist");
const load = (name) => require(path.join(root, "desidubanime", `${name}.js`));

const BASE = "https://www.desidubanime.me";
const ANIME_URL = `${BASE}/anime/jujutsu-kaisen-season-2/`;
const WATCH_URL = `${BASE}/watch/jujutsu-kaisen-2nd-season-episode-47/`;
const AJAX_URL = `${BASE}/wp-admin/admin-ajax.php`;

function makeContext(routes) {
  const store = {};
  const calls = [];
  const match = (url) => {
    // Longest key first: the site base URL is a prefix of every other route.
    const keys = Object.keys(routes).sort((left, right) => right.length - left.length);
    for (const key of keys) {
      if (String(url).indexOf(key) >= 0) return routes[key];
    }
    throw new Error(`Unexpected URL: ${url}`);
  };
  const respond = async (url) => {
    calls.push(String(url));
    const body = match(url);
    if (body && body.__status) return { data: body.body, status: body.__status };
    return { data: typeof body === "string" ? body : JSON.stringify(body), status: 200 };
  };
  const context = {
    axios: {
      get: async (url) => respond(url),
      post: async (url) => respond(url),
    },
    cheerio,
    commonHeaders: { "User-Agent": "Vega test" },
    openWebView: async () => {
      throw new Error("the test context never opens a WebView");
    },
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
  };
  return { context, calls, store };
}

const HOME_HTML = `<!doctype html><html><head><script>
window.kiraConfig = {"nonce":{"search_actions":"35e26071f4","system_actions":"e1b67f51cf"}};
</script></head><body></body></html>`;

const CARD_HTML = `<article class="anime-card group/card relative">
  <a onclick="location.href='${ANIME_URL}'" href="#">
    <img data-src="https://cdn.myanimelist.net/images/anime/1792/138022l.jpg" alt="Jujutsu Kaisen 2nd Season poster" />
  </a>
  <h3><a href="${ANIME_URL}"><span>Jujutsu Kaisen Season 2</span><span>Jujutsu Kaisen 2nd Season</span></a></h3>
  <span>Hindi DUB</span>
  <span>Completed</span>
</article>`;

const SEARCH_AJAX = {
  success: true,
  data: { html: `<div class="grid">${CARD_HTML}</div>`, max_pages: 2, current_page: 1 },
};

const ANIME_HTML = `<!doctype html><html><head>
<title>Jujutsu Kaisen 2nd Season - Desi Dub Anime</title>
<meta name="description" content="Fallback description." />
</head><body>
<div class="lg:w-4/5 relative">
  <h1 class="text-2xl"><span class="anime">Jujutsu Kaisen Season 2</span><span class="anime">Jujutsu Kaisen 2nd Season</span></h1>
  <img class="anime-main-image" data-src="https://cdn.myanimelist.net/images/anime/1792/138022l.jpg" alt="poster" />
</div>
<section aria-label="Anime Overview">The year is 2006, and the halls of Tokyo Prefectural Jujutsu High School echo.</section>
<dl>
  <div><dt>Type</dt><dd>TV</dd></div>
  <div><dt>Genres</dt><dd><a href="/genre/action/">Action</a>, <a href="/genre/shounen/">Shounen</a></dd></div>
</dl>
<div class="flex items-center"><span class="lucide-star"></span><span>8.8</span></div>
<div id="seasonButtonsContainer">
  <button data-season="1071">Season 1</button>
  <button data-season="1072">Season 2</button>
</div>
<a href="${WATCH_URL}">Watch now</a>
</body></html>`;

const MOVIE_HTML = `<!doctype html><html><head><title>Jujutsu Kaisen 0 - Desi Dub Anime</title></head><body>
<h1><span>Jujutsu Kaisen 0</span></h1>
<img class="anime-main-image" data-src="https://cdn.myanimelist.net/images/anime/1121/117993l.jpg" />
<section aria-label="Anime Overview">Movie synopsis.</section>
<dl><div><dt>Type</dt><dd>MOVIE</dd></div></dl>
<a href="${BASE}/watch/jujutsu-kaisen-0/">Watch movie</a>
</body></html>`;

const EPISODES_JSON = {
  data: {
    episodes: [
      {
        number: "Episode 2",
        title: "Hidden Inventory 2",
        url: `${BASE}/watch/jujutsu-kaisen-2nd-season-episode-26/`,
        thumbnail: "https://www.themoviedb.org/t/p/original/eJYC7fMWOc6lsbkjkgKutIwMRsU.jpg",
      },
      {
        number: "Episode 1",
        title: "Hidden Inventory",
        url: `${BASE}/watch/jujutsu-kaisen-2nd-season-episode-25/`,
        thumbnail: "https://www.themoviedb.org/t/p/original/wR1ss0SiN0EjKOPgrGfCm9FzdVD.jpg",
      },
    ],
    max_episodes_page: 1,
  },
};

function embedId(name, payload) {
  return `${Buffer.from(name).toString("base64")}:${Buffer.from(payload).toString("base64")}`;
}

const RUBY_EMBED = "https://rubyvidhub.com/embed-0du2mxahla64.html";
const RUBY_IFRAME = `<div style='position:relative;'><IFRAME SRC='${RUBY_EMBED}' FRAMEBORDER=0 WIDTH=640 HEIGHT=360 ALLOWFULLSCREEN></IFRAME></div>`;
const WATCH_HTML = `<!doctype html><html><body>
<span data-embed-id="${embedId("Rubydub", RUBY_IFRAME)}">Ruby</span>
<span data-embed-id="${embedId("PlayerXdub", "<iframe src='https://desidubanime.p2pplay.pro/#onv65'></iframe>")}">PlayerX</span>
</body></html>`;

const MASTER_URL =
  "https://ozovxg2t3b2c8m8g.streamruby.net/hls2/02/00140/0du2mxahla64_,l,n,h,.urlset/master.m3u8?t=token&s=1&e=32400&fr=0du2mxahla64";
const RUBY_HTML = `<!doctype html><html><body><script>
  jwplayer("vplayer").setup({ sources: [{ file: ${JSON.stringify(MASTER_URL)}, label: "Auto" }] });
</script></body></html>`;

test("desidubanime catalog exposes ordered feeds and genres", () => {
  const catalogModule = load("catalog");
  assert.ok(Array.isArray(catalogModule.catalog));
  assert.ok(catalogModule.catalog.length >= 10);
  assert.ok(catalogModule.catalog.some((entry) => entry.filter === "popular"));
  assert.ok(catalogModule.catalog.some((entry) => entry.filter === "/genre/action/"));
  assert.ok(catalogModule.genres.length >= 10);
});

test("desidubanime ordered feeds read the advanced_search AJAX payload", async () => {
  const { context, calls } = makeContext({
    [`${BASE}/`]: HOME_HTML,
    [AJAX_URL]: SEARCH_AJAX,
  });
  const posts = await load("posts").getPosts({
    filter: "popular",
    page: 2,
    providerValue: "desidubanime",
    signal: undefined,
    providerContext: context,
  });

  assert.ok(calls.includes(AJAX_URL));
  assert.equal(posts.length, 1);
  assert.equal(posts[0].title, "Jujutsu Kaisen Season 2");
  assert.equal(posts[0].link, ANIME_URL);
  assert.equal(posts[0].image, "https://cdn.myanimelist.net/images/anime/1792/138022l.jpg");
  assert.equal(posts[0].tag, "Hindi DUB");
});

test("desidubanime genre archives are scraped from the server-rendered page", async () => {
  const listUrl = `${BASE}/genre/action/page/2/`;
  const { context, calls } = makeContext({
    [listUrl]: `<html><body>${CARD_HTML}</body></html>`,
  });
  const posts = await load("posts").getPosts({
    filter: "/genre/action/",
    page: 2,
    providerValue: "desidubanime",
    signal: undefined,
    providerContext: context,
  });

  assert.equal(calls[0], listUrl);
  assert.equal(posts.length, 1);
  assert.equal(posts[0].title, "Jujutsu Kaisen Season 2");
});

test("desidubanime search posts the keyword to advanced_search", async () => {
  const { context, calls } = makeContext({
    [`${BASE}/`]: HOME_HTML,
    [AJAX_URL]: SEARCH_AJAX,
  });
  const posts = await load("posts").getSearchPosts({
    searchQuery: "jujutsu",
    page: 1,
    providerValue: "desidubanime",
    signal: undefined,
    providerContext: context,
  });

  assert.ok(calls.includes(AJAX_URL));
  assert.equal(posts.length, 1);
  assert.equal(posts[0].link, ANIME_URL);
});

test("desidubanime meta builds one link per season button", async () => {
  const { context } = makeContext({ [ANIME_URL]: ANIME_HTML });
  const info = await load("meta").getMeta({
    link: ANIME_URL,
    provider: "desidubanime",
    providerContext: context,
  });

  assert.equal(info.title, "Jujutsu Kaisen Season 2");
  assert.equal(info.image, "https://cdn.myanimelist.net/images/anime/1792/138022l.jpg");
  assert.equal(info.poster, info.image);
  assert.ok(info.synopsis.startsWith("The year is 2006"));
  assert.equal(info.type, "series");
  assert.equal(info.rating, "8.8");
  assert.deepEqual(info.tags, ["Action", "Shounen"]);
  assert.deepEqual(
    info.linkList.map((item) => item.title),
    ["Season 1", "Season 2"],
  );
  assert.equal(info.linkList[1].episodesLink, `${BASE}/?season=1072`);
  assert.ok(!info.linkList[1].directLinks, "seasons must load episodes on demand");
});

test("desidubanime meta treats MOVIE pages as a single direct link", async () => {
  const movieUrl = `${BASE}/anime/jujutsu-kaisen-0/`;
  const { context } = makeContext({ [movieUrl]: MOVIE_HTML });
  const info = await load("meta").getMeta({
    link: movieUrl,
    provider: "desidubanime",
    providerContext: context,
  });

  assert.equal(info.title, "Jujutsu Kaisen 0");
  assert.equal(info.type, "movie");
  assert.equal(info.linkList.length, 1);
  assert.equal(info.linkList[0].directLinks[0].link, `${BASE}/watch/jujutsu-kaisen-0/`);
  assert.equal(info.linkList[0].directLinks[0].type, "movie");
});

test("desidubanime episodes paginate get_episodes and sort by number", async () => {
  const { context, calls } = makeContext({
    [AJAX_URL]: EPISODES_JSON,
  });
  const episodes = await load("episodes").getEpisodes({
    url: `${BASE}/?season=1072`,
    providerContext: context,
  });

  assert.ok(calls[0].indexOf("action=get_episodes") >= 0);
  assert.ok(calls[0].indexOf("anime_id=1072") >= 0);
  assert.deepEqual(episodes.map((item) => item.title), [
    "Episode 1 - Hidden Inventory",
    "Episode 2 - Hidden Inventory 2",
  ]);
  assert.equal(episodes[0].link, `${BASE}/watch/jujutsu-kaisen-2nd-season-episode-25/`);
});

test("desidubanime stream decodes embed ids and resolves the HLS master", async () => {
  const { context } = makeContext({
    [WATCH_URL]: `<html><body>${WATCH_HTML}</body></html>`,
    "rubyvidhub.com/embed": RUBY_HTML,
    "p2pplay.pro": { body: JSON.stringify({ ok: false, error: "not found" }), __status: 404 },
    "streamruby.net": { body: "<html><body>403 Forbidden</body></html>", __status: 403 },
  });
  const streams = await load("stream").getStream({
    link: WATCH_URL,
    type: "series",
    providerContext: context,
  });

  assert.equal(streams.length, 1);
  assert.equal(streams[0].server, "Ruby");
  assert.equal(streams[0].type, "m3u8");
  assert.equal(streams[0].tag, "DUB");
  assert.equal(streams[0].link, MASTER_URL);
  // The CDN refuses the manifest for non-browser clients, so the badge comes
  // from the variant list in the URL itself (`_ ,l,n,h,`).
  assert.equal(streams[0].quality, "720");
  assert.ok(streams[0].headers["User-Agent"]);
});

test("desidubanime fails closed without a sandbox context", async () => {
  const posts = load("posts");
  assert.deepEqual(
    await posts.getPosts({
      filter: "popular",
      page: 1,
      providerValue: "desidubanime",
      signal: undefined,
      providerContext: null,
    }),
    [],
  );
  assert.deepEqual(
    await posts.getSearchPosts({
      searchQuery: "naruto",
      page: 1,
      providerValue: "desidubanime",
      signal: undefined,
      providerContext: null,
    }),
    [],
  );
  assert.deepEqual(
    await load("episodes").getEpisodes({ url: `${BASE}/?season=1`, providerContext: null }),
    [],
  );
  assert.deepEqual(
    await load("stream").getStream({ link: WATCH_URL, type: "series", providerContext: null }),
    [],
  );

  const info = await load("meta").getMeta({
    link: ANIME_URL,
    provider: "desidubanime",
    providerContext: null,
  });
  assert.deepEqual(info.linkList, []);
  assert.equal(info.type, "series");
});
