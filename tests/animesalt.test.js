// Contract tests for the AnimeSalt adapter (animesalt.to).
//
// The live site is a CakePHP install that renders the catalogue server-side but
// fills the player through its own AJAX routes, so the fixtures mirror what the
// adapter consumes:
//   - .flw-item grid cards (and plain <li> rows on /az-list and /status pages),
//   - the /watch/<slug> detail block with its label/value meta rows,
//   - /ajax/episode/list/<animeId> and /ajax/server/list?servers=<token>,
//   - /ajax/server?get=<id> returning a MegaPlay iframe, whose encrypted
//     `stream/getSources` payload holds the HLS file.
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
const cheerio = require("cheerio");

const root = path.join(__dirname, "..", "dist");
const load = (name) => require(path.join(root, "animesalt", `${name}.js`));

const BASE = "https://animesalt.to";
const SERIES_URL = `${BASE}/watch/solo-leveling-ilh08`;
const MOVIE_URL = `${BASE}/watch/solo-leveling-reawakening-c1v0l`;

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

const GRID_CARD = (title, href, extra = "") => `
<div class="flw-item item-qtip" data-id="6224">
  <div class="film-poster">
    <div class="tick-item tick-quality">HD</div>
    <div class="tick-item tick-sub">SUB</div>
    ${extra}
    <img data-src="https://cdn.anipixcdn.co/thumbnail/${title.replace(/\W+/g, "")}.jpg" class="film-poster-img lazyload" alt="${title}" />
    <a href="${href}" class="film-poster-ahref"><i class="fas fa-play"></i></a>
  </div>
  <div class="film-detail">
    <h3 class="film-name"><a href="${href}" title="${title}" class="dynamic-name">${title}</a></h3>
  </div>
</div>`;

const GRID_HTML = `<!doctype html><html><body>
  <div class="film_list-wrap">
    ${GRID_CARD("Solo Leveling", `${SERIES_URL}/ep-12`, '<div class="tick-item tick-dub">DUB</div><div class="tick-item tick-eps">Ep 12 /12</div>')}
    ${GRID_CARD("Solo Leveling: ReAwakening", `${MOVIE_URL}/ep-1`, '<div class="tick-item tick-eps">Ep 1 /1</div>')}
  </div>
  <ul class="ulclear sidebar">
    <li><div class="film-detail"><h3 class="film-name"><a href="${BASE}/watch/sidebar-title">Sidebar Title</a></h3></div></li>
  </ul>
</body></html>`;

const LIST_HTML = `<!doctype html><html><body>
  <ul class="ulclear az-list">
    <li>
      <div class="film-poster item-qtip" data-id="24"><img data-src="https://cdn.anipixcdn.co/thumbnail/acro.jpg" class="film-poster-img lazyload" alt="Acro Trip" /></div>
      <div class="film-detail"><h3 class="film-name"><a href="${BASE}/watch/acro-trip-kbuyh" title="Acro Trip">Acro Trip</a></h3></div>
    </li>
    <li>
      <div class="film-number"><span>2</span></div>
      <div class="film-poster item-qtip" data-id=""><img data-src="https://cdn.anipixcdn.co/thumbnail/manyuu.jpg" class="film-poster-img lazyload" alt="Manyuu Hikenchou" /></div>
      <div class="film-detail"><h3 class="film-name"><a href="${BASE}/watch/manyuu-hikenchou-ibuj3" title="Manyuu Hikenchou">Manyuu Hikenchou</a></h3></div>
    </li>
  </ul>
</body></html>`;

function metaPage({ title, type, extraRows = "" }) {
  return `<!doctype html><html><body>
  <div id="wrapper" data-id="6224" data-page="watch">
    <section class="block_area block_area-detail">
      <div class="block_area-content">
        <div class="anime-detail">
          <div class="anime-poster">
            <div class="film-poster"><img src="https://cdn.anipixcdn.co/thumbnail/poster.jpg" class="film-poster-img" /></div>
          </div>
          <div class="film-infor">
            <h2 class="film-name dynamic-name" data-jname="${title}">${title}</h2>
            <div class="film-description"><p class="shorting">A hunter's story.</p></div>
            <div class="meta">
              <div class="col1">
                <div class="item"><div class="item-title">Type:</div><div class="item-content"><a href="/type/tv"> ${type} </a></div></div>
                <div class="item"><div class="item-title">Studios:</div><div class="item-content"> A-1 Pictures </div></div>
                <div class="item"><div class="item-title">Genre:</div><div class="item-content"><a href="/genre/action"> Action </a>, <a href="/genre/fantasy"> Fantasy </a></div></div>
                <div class="item"><div class="item-title">Scores:</div><div class="item-content"> 8.39 </div></div>
                <div class="item"><div class="item-title">Status:</div><div class="item-content"> FINISHED AIRING </div></div>
                <div class="item"><div class="item-title">Quality:</div><div class="item-content"> HD </div></div>
                ${extraRows}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  </div>
</body></html>`;
}

const EPISODE_LIST = {
  status: true,
  totalItems: 2,
  html: `<div class="block_area-content"><div class="episodes-ul">
    <a href="#" title="I'm used to it" class="item ep-item" data-number="2" data-id="TOKEN-TWO"><div class="order">2</div></a>
    <a href="#" title="If I had one more chance" class="item ep-item" data-number="1" data-id="TOKEN-ONE"><div class="order">1</div></a>
  </div></div>`,
};

const SERVER_LIST = {
  status: true,
  html: `<div class="ps_-block ps_-block-sub servers-sub"><div class="ps__-list">
      <div class="item server-item" data-type="sub" data-id="SUB-1"><a href="javascript:;" class="btn">Vidstream-2</a></div>
    </div></div>
    <div class="ps_-block ps_-block-dub servers-dub"><div class="ps__-list">
      <div class="item server-item" data-type="dub" data-id="DUB-1"><a href="javascript:;" class="btn">Vidstream-2</a></div>
    </div></div>`,
};

const EMBED_HTML = `<!doctype html><html><head>
  <script src="https://megaplay.buzz/lib/jquery.js"></script>
</head><body>
  <div id="player" class="player" data-id="103594"></div>
  <script>var player = { base_url: 'https://megaplay.buzz/' };</script>
</body></html>`;

/** Mirrors MegaPlay: the payload is AES-256-CBC over the published key/IV. */
function encryptSources(payload) {
  const key = Buffer.alloc(32, 0);
  Buffer.from("i?LMTAx0Q6,:}50U", "latin1").copy(key);
  const iv = Buffer.alloc(16, 0);
  Buffer.from("W0;27ToaUpl_P%'c", "latin1").copy(iv);
  const cipher = crypto.createCipheriv("aes-256-cbc", key, iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(payload)), cipher.final()]);
  return body.toString("base64").replace(/\+/g, "-").replace(/\//g, "_");
}

const SOURCES = {
  tracks: [
    { file: "https://subs.example/eng.vtt", label: "English", kind: "captions" },
    { file: "https://subs.example/ara.vtt", label: "Arabic", kind: "captions" },
  ],
  enc: encryptSources({ file: "https://cdn.example.test/anime/53adb96c/master.m3u8" }),
};

const MASTER = `#EXTM3U
#EXT-X-STREAM-INF:BANDWIDTH=5500000,RESOLUTION=1920x1080
index-f1.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360
index-f3.m3u8
`;

test("animesalt catalog exposes feeds and genres", () => {
  const { catalog, genres } = load("catalog");
  assert.ok(catalog.some((entry) => entry.filter === "/latest-updated"));
  assert.ok(catalog.some((entry) => entry.filter === "/type/movie"));
  assert.ok(genres.some((entry) => entry.filter === "/genre/action"));
  assert.equal(new Set(catalog.map((entry) => entry.filter)).size, catalog.length);
});

test("animesalt listings strip the episode path so posts open the series page", async () => {
  const { context } = makeContext({ [`${BASE}/latest-updated`]: GRID_HTML });
  const posts = await load("posts").getPosts({ filter: "/latest-updated", page: 1, providerContext: context });
  assert.equal(posts.length, 2, "sidebar rows must not leak into a grid page");
  assert.equal(posts[0].title, "Solo Leveling");
  assert.equal(posts[0].link, `${SERIES_URL}/`);
  assert.equal(posts[0].image, "https://cdn.anipixcdn.co/thumbnail/SoloLeveling.jpg");
  assert.match(posts[0].tag, /SUB/);
  assert.match(posts[0].tag, /DUB/);
  assert.equal(posts[0].cornerTag, "Ep 12 /12");
  assert.equal(posts[1].link, `${MOVIE_URL}/`);
});

test("animesalt paginates catalogue filters with the site's page parameter", async () => {
  const { context, calls } = makeContext({ [`${BASE}/type/movie`]: GRID_HTML });
  await load("posts").getPosts({ filter: "/type/movie", page: 3, providerContext: context });
  assert.equal(calls[0], `${BASE}/type/movie?page=3`);
});

test("animesalt reads the plain <li> rows used by A-Z and upcoming pages", async () => {
  const { context } = makeContext({ [`${BASE}/az-list/A`]: LIST_HTML });
  const posts = await load("posts").getPosts({ filter: "/az-list/A", page: 1, providerContext: context });
  assert.deepEqual(posts.map((post) => post.title), ["Acro Trip", "Manyuu Hikenchou"]);
  assert.equal(posts[0].image, "https://cdn.anipixcdn.co/thumbnail/acro.jpg");
});

test("animesalt search queries the filter page with the keyword", async () => {
  const { context, calls } = makeContext({ [`${BASE}/filter`]: GRID_HTML });
  const posts = await load("posts").getSearchPosts({ searchQuery: "solo leveling", page: 1, providerContext: context });
  assert.equal(posts.length, 2);
  assert.equal(calls[0], `${BASE}/filter?keyword=solo+leveling`);
});

test("animesalt meta returns a series with an episode list", async () => {
  const { context } = makeContext({ [SERIES_URL]: metaPage({ title: "Solo Leveling", type: "TV" }) });
  const info = await load("meta").getMeta({ link: `${SERIES_URL}/`, providerContext: context });
  assert.equal(info.title, "Solo Leveling");
  assert.equal(info.type, "series");
  assert.equal(info.image, "https://cdn.anipixcdn.co/thumbnail/poster.jpg");
  assert.equal(info.synopsis, "A hunter's story.");
  assert.equal(info.rating, "8.39");
  assert.deepEqual(info.linkList, [{ title: "Episodes", episodesLink: `${SERIES_URL}/` }]);
  assert.ok(info.tags.includes("Action"));
  assert.ok(info.tags.includes("FINISHED AIRING"));
  assert.equal(info.webUrl, `${SERIES_URL}/`);
});

test("animesalt meta treats MOVIE pages as one direct file", async () => {
  const { context } = makeContext({ [MOVIE_URL]: metaPage({ title: "Solo Leveling: ReAwakening", type: "MOVIE" }) });
  const info = await load("meta").getMeta({ link: MOVIE_URL, providerContext: context });
  assert.equal(info.type, "movie");
  assert.equal(info.linkList.length, 1);
  const link = info.linkList[0];
  assert.equal(link.title, "Movie");
  assert.equal(link.directLinks[0].link, `${MOVIE_URL}/ep-1`);
  assert.equal(link.directLinks[0].type, "movie");
});

test("animesalt episodes read the AJAX list and sort by number", async () => {
  const { context, calls } = makeContext({
    [SERIES_URL]: metaPage({ title: "Solo Leveling", type: "TV" }),
    [`${BASE}/ajax/episode/list/6224`]: EPISODE_LIST,
  });
  const episodes = await load("episodes").getEpisodes({ url: `${SERIES_URL}/`, providerContext: context });
  assert.deepEqual(
    episodes.map((episode) => episode.title),
    ["Episode 1 - If I had one more chance", "Episode 2 - I'm used to it"],
  );
  assert.equal(episodes[0].link, `${SERIES_URL}/ep-1`);
  assert.ok(calls.some((url) => url.includes("/ajax/episode/list/6224")));
});

test("animesalt stream decrypts the MegaPlay payload into a playable HLS row", async () => {
  const { context, calls } = makeContext({
    [SERIES_URL]: metaPage({ title: "Solo Leveling", type: "TV" }),
    [`${BASE}/ajax/episode/list/6224`]: EPISODE_LIST,
    [`${BASE}/ajax/server/list?servers=TOKEN-TWO`]: SERVER_LIST,
    [`${BASE}/ajax/server?get=SUB-1`]: { type: "iframe", link: "https://megaplay.buzz/stream/s-2/114721/sub?stream=0" },
    [`${BASE}/ajax/server?get=DUB-1`]: { type: "iframe", link: "https://megaplay.buzz/stream/s-2/114721/dub?stream=0" },
    "megaplay.buzz/stream/s-2/114721/sub": EMBED_HTML,
    "megaplay.buzz/stream/s-2/114721/dub": EMBED_HTML,
    "stream/getSources": SOURCES,
    "master.m3u8": MASTER,
  });

  const streams = await load("stream").getStream({
    link: `${SERIES_URL}/ep-2`,
    type: "series",
    providerContext: context,
  });

  assert.equal(streams.length, 1, "both audio buttons point at the same file");
  const [stream] = streams;
  assert.equal(stream.server, "Vidstream-2 SUB");
  assert.equal(stream.type, "m3u8");
  assert.equal(stream.quality, "1080");
  assert.equal(stream.link, "https://cdn.example.test/anime/53adb96c/master.m3u8");
  assert.equal(stream.headers.Referer, "https://megaplay.buzz/");
  assert.equal(stream.subtitles.length, 2);
  assert.equal(stream.subtitles[0].type, "text/vtt");
  assert.ok(calls.some((url) => url.includes("id=103594")), "player id is taken from the embed");
});

test("animesalt stream fails closed when the page exposes no episode token", async () => {
  const { context } = makeContext({
    [SERIES_URL]: `<!doctype html><html><body><div id="wrapper" data-page="watch"></div></body></html>`,
  });
  const streams = await load("stream").getStream({
    link: `${SERIES_URL}/ep-1`,
    type: "series",
    providerContext: context,
  });
  assert.deepEqual(streams, []);
});