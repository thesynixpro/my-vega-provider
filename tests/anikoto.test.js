const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const cheerio = require("cheerio");

const root = path.join(__dirname, "..", "dist");
const load = (provider, name) => require(path.join(root, provider, `${name}.js`));

function makeContext(htmlByUrl, options = {}) {
  const store = Object.assign({}, options.settings || {});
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
        post: async () => {
          throw new Error("post() is not used by these providers");
        },
      },
      cheerio,
      commonHeaders: { "User-Agent": "Vega test" },
      openWebView: async () => ({
        data: options.webData || "",
        cookies: "",
        cookieMap: {},
        userAgent: "Vega test",
        url: "",
      }),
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

const BASE = "https://anikototv.bz";

// Trimmed from the live /most-viewed listing: #list-items.ani.items > .item.
const LISTING_HTML = `<!doctype html><html><body>
<div id="list-items" class="ani items">
  <div class="item ">
    <div class="inner">
      <div class="ani poster tip" data-tip="7457">
        <a href="${BASE}/watch/solo-leveling-season-2-3eukp/ep-1">
          <img src="https://cdn.anipixcdn.co/thumbnail/4b5ed938de41e4ff532c02c27dfd143a.jpg" alt="Solo Leveling Season 2" />
          <div class="meta"><div class="inner">
            <div class="left">
              <span class="ep-status sub"><span>13</span></span>
              <span class="ep-status dub"><span>13</span></span>
              <span class="ep-status total"><span>13</span></span>
            </div>
            <div class="right">TV</div>
          </div></div>
        </a>
      </div>
      <div class="info">
        <div class="b1">
          <a class="name d-title" href="${BASE}/watch/solo-leveling-season-2-3eukp/ep-1" data-jp="Ore dake Level Up na Ken">Solo Leveling Season 2</a>
          <div class="genre"><a href="${BASE}/genre/action">Action</a></div>
        </div>
      </div>
    </div>
  </div>
  <div class="item ">
    <div class="inner">
      <div class="ani poster tip" data-tip="9001">
        <a href="${BASE}/watch/overflow-uncensored/ep-1">
          <img src="https://cdn.anipixcdn.co/thumbnail/overflow.jpg" alt="Overflow (Uncensored)" />
          <div class="meta"><div class="inner">
            <div class="left"><span class="ep-status sub"><span>8</span></span><span class="ep-status total"><span>8</span></span></div>
            <div class="right">ONA</div>
          </div></div>
        </a>
      </div>
      <div class="info"><div class="b1"><a class="name d-title" href="${BASE}/watch/overflow-uncensored/ep-1">Overflow (Uncensored)</a></div></div>
    </div>
  </div>
</div>
</body></html>`;

const MOVIE_HTML = `<!doctype html><html><head>
<meta property="og:image" content="https://cdn.anipixcdn.co/thumbnail/movie.jpg" />
<title>Some Anime Movie | AniKoto</title></head><body>
<div id="watch-main" class="watch-wrap" data-id="4242" data-url="${BASE}/watch/some-anime-movie" data-ep-name="1">
  <h1 class="itemprop name title d-title">Some Anime Movie</h1>
  <div class="names">Some Anime Movie The Movie</div>
  <div id="w-info"><div class="poster"><img src="https://cdn.anipixcdn.co/thumbnail/movie.jpg" /></div></div>
  <div class="synopsis"><div class="content">A short synopsis taken from the page itself.</div></div>
  <div class="meta icons"><i class="rating">PG-13</i><i class="quality">HD</i><i class="sub fas fa-closed-captioning"></i><i class="dub fas fa-microphone"></i></div>
  <div class="bmeta">
    <div class="meta"><span>Type:</span> Movie</div>
    <div class="meta"><span>Status:</span> Finished Airing</div>
    <div class="meta"><span>Genres:</span> Action, Adventure</div>
    <div class="meta"><span>Duration:</span> 24 min</div>
  </div>
  <div id="w-episodes"><div class="loading"></div></div>
</div>
</body></html>`;

const SERIES_HTML = `<!doctype html><html><body>
<div id="watch-main" class="watch-wrap" data-id="7457" data-url="${BASE}/watch/solo-leveling-season-2-3eukp" data-ep-name="1">
  <h1 class="itemprop name title d-title">Solo Leveling Season 2</h1>
  <div class="synopsis"><div class="content">Synopsis text.</div></div>
  <div class="bmeta">
    <div class="meta"><span>Type:</span> TV</div>
    <div class="meta"><span>Genres:</span> Action</div>
  </div>
  <div id="w-episodes"><div class="loading"></div></div>
</div>
</body></html>`;

const EPISODE_FRAGMENT = `{"status":200,"result":"<ul class=\\"ep-range\\"><li><a href=\\"${BASE}/watch/solo-leveling-season-2-3eukp/ep-1\\" data-num=\\"1\\" data-ids=\\"a1\\">1</a></li><li><a href=\\"${BASE}/watch/solo-leveling-season-2-3eukp/ep-2\\" data-num=\\"2\\" data-ids=\\"a2\\">2</a></li></ul>"}`;
const SERVER_FRAGMENT = `{"status":200,"result":"<div class=\\"type\\" data-type=\\"sub\\"><a data-ids=\\"srv-1\\" class=\\"server\\">Server 1</a></div>"}`;
const RESOLVE_FRAGMENT = `{"status":200,"result":{"url":"https://cdn.anipixcdn.co/hls/7457/master.m3u8","skip_data":{"intro":{"start":10,"end":100}}}}`;

function listUrl(animeId) {
  return `${BASE}/ajax/episode/list/${animeId}?style=default&vrf=`;
}

test("anikoto lists real cards with title, link, image and audio labels", async () => {
  const { context, calls } = makeContext({ "https://anikototv.bz/most-viewed": LISTING_HTML });
  const posts = await load("anikoto", "posts").getPosts({
    filter: "/most-viewed",
    page: 1,
    providerValue: "anikoto",
    signal: undefined,
    providerContext: context,
  });

  assert.equal(calls.urls[0], "https://anikototv.bz/most-viewed");
  assert.equal(posts.length, 2);
  assert.equal(posts[0].title, "Solo Leveling Season 2");
  assert.equal(posts[0].link, `${BASE}/watch/solo-leveling-season-2-3eukp/ep-1`);
  assert.equal(posts[0].image, "https://cdn.anipixcdn.co/thumbnail/4b5ed938de41e4ff532c02c27dfd143a.jpg");
  // Both badges are present in the markup for card 0; only sub for card 1.
  assert.match(posts[0].tag, /Subtitles/);
  assert.match(posts[0].tag, /Dub/);
  assert.match(posts[0].tag, /13 eps/);
  assert.doesNotMatch(posts[1].tag, /Dub/);
  assert.match(posts[1].tag, /Subtitles/);
});

test("anikoto adds the page query on page 2 and uses the keyword filter for search", async () => {
  const page2 = makeContext({ "https://anikototv.bz/latest-updated?page=2": LISTING_HTML });
  await load("anikoto", "posts").getPosts({
    filter: "/latest-updated",
    page: 2,
    providerValue: "anikoto",
    signal: undefined,
    providerContext: page2.context,
  });
  assert.equal(page2.calls.urls[0], "https://anikototv.bz/latest-updated?page=2");

  const search = makeContext({ "https://anikototv.bz/filter?keyword=frieren": LISTING_HTML });
  await load("anikoto", "posts").getSearchPosts({
    searchQuery: "frieren",
    page: 1,
    providerValue: "anikoto",
    signal: undefined,
    providerContext: search.context,
  });
  assert.equal(search.calls.urls[0], "https://anikototv.bz/filter?keyword=frieren");
});

test("anikoto signs the episode-list request with btoa(rc4(simple-hash, id))", async () => {
  const urls = {};
  const context = makeContext({
    [`${BASE}/watch/solo-leveling-season-2-3eukp`]: SERIES_HTML,
    [`${BASE}/ajax/episode/list/7457?style=default&vrf=INCt0g%3D%3D`]: EPISODE_FRAGMENT,
  }).context;
  // Record whatever URL the provider actually requests so the vrf value is asserted,
  // not merely tolerated.
  const inner = context.axios.get;
  context.axios.get = async (url) => {
    urls[String(url)] = true;
    return inner(url);
  };

  const episodes = await load("anikoto", "episodes").getEpisodes({
    url: `${BASE}/watch/solo-leveling-season-2-3eukp`,
    providerContext: context,
  });

  assert.ok(
    urls[`${BASE}/ajax/episode/list/7457?style=default&vrf=INCt0g%3D%3D`],
    `signature mismatch. requested: ${Object.keys(urls).join(", ")}`,
  );
  assert.deepEqual(episodes.map((item) => item.title), ["Episode 1", "Episode 2"]);
  assert.equal(episodes[1].link, `${BASE}/watch/solo-leveling-season-2-3eukp/ep-2`);
});

test("anikoto meta reports a movie as movie with real page metadata", async () => {
  const { context } = makeContext({ [`${BASE}/watch/some-anime-movie`]: MOVIE_HTML });
  const info = await load("anikoto", "meta").getMeta({
    link: `${BASE}/watch/some-anime-movie`,
    provider: "anikoto",
    providerContext: context,
  });

  assert.equal(info.type, "movie");
  assert.equal(info.title, "Some Anime Movie");
  assert.equal(info.image, "https://cdn.anipixcdn.co/thumbnail/movie.jpg");
  assert.match(info.synopsis, /short synopsis/);
  assert.ok(info.tags.includes("Action"));
  assert.ok(info.tags.includes("Adventure"));
  assert.ok(info.tags.includes("Subtitles"));
  assert.ok(info.tags.includes("Dub"));
  assert.equal(info.linkList[0].directLinks[0].link, `${BASE}/watch/some-anime-movie`);
});

test("anikoto meta routes a series to the episode parser", async () => {
  const { context } = makeContext({ [`${BASE}/watch/solo-leveling-season-2-3eukp`]: SERIES_HTML });
  const info = await load("anikoto", "meta").getMeta({
    link: `${BASE}/watch/solo-leveling-season-2-3eukp`,
    provider: "anikoto",
    providerContext: context,
  });
  assert.equal(info.type, "series");
  assert.equal(info.linkList[0].episodesLink, `${BASE}/watch/solo-leveling-season-2-3eukp`);
});

test("anikoto stream resolves the signed server chain to a direct HLS URL", async () => {
  const { context } = makeContext({
    [`${BASE}/watch/solo-leveling-season-2-3eukp/ep-1`]: SERIES_HTML,
    [`${BASE}/ajax/episode/list/7457?style=default&vrf=INCt0g%3D%3D`]: EPISODE_FRAGMENT,
    [`${BASE}/ajax/server/list?servers=a1`]: SERVER_FRAGMENT,
    [`${BASE}/ajax/server?get=srv-1`]: RESOLVE_FRAGMENT,
  });
  const streams = await load("anikoto", "stream").getStream({
    link: `${BASE}/watch/solo-leveling-season-2-3eukp/ep-1`,
    type: "series",
    providerContext: context,
  });

  assert.equal(streams.length, 1);
  assert.equal(streams[0].type, "m3u8");
  assert.equal(streams[0].link, "https://cdn.anipixcdn.co/hls/7457/master.m3u8");
  assert.match(streams[0].server, /HLS$/);
});

test("anikoto returns no stream instead of a non-media WebView entry", async () => {
  const { context } = makeContext({ [`${BASE}/watch/solo-leveling-season-2-3eukp/ep-1`]: SERIES_HTML });
  const streams = await load("anikoto", "stream").getStream({
    link: `${BASE}/watch/solo-leveling-season-2-3eukp/ep-1`,
    type: "series",
    providerContext: context,
  });
  // The page exposes no direct MP4/HLS and the player payload is encrypted.
  // A "webview" entry would be handed to Media3/ExoPlayer and fail with
  // ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED, so [] is returned instead.
  assert.deepEqual(streams, []);
});

test("anikoto refuses foreign hosts and never returns downloads it cannot verify", async () => {
  const { context } = makeContext({});
  const stream = load("anikoto", "stream");
  assert.deepEqual(await stream.getStream({ link: "https://example.com/watch/x/ep-1", type: "series", providerContext: context }), []);
  assert.deepEqual(
    await stream.getStream({ link: `${BASE}/watch/x/ep-1`, type: "series", providerContext: context, isDownload: true }),
    [],
  );

  const posts = load("anikoto", "posts");
  assert.deepEqual(await posts.getPosts({ filter: "https://evil.example/watch", page: 1, providerValue: "anikoto", signal: undefined, providerContext: context }), []);
  assert.deepEqual(await posts.getSearchPosts({ searchQuery: "   ", page: 1, providerValue: "anikoto", signal: undefined, providerContext: context }), []);
});

test("anikoto exposes the documented settings keys", async () => {
  const schema = await load("anikoto", "settings").getSettingsSchema({ providerContext: {} });
  const keys = schema.map((field) => field.key);
  for (const key of ["preferredQuality", "allowedResolutions", "includeHls", "baseUrlOverride", "requestTimeoutSecs", "retryAttempts"]) {
    assert.ok(keys.includes(key), `anikoto settings missing ${key}`);
  }
});