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

const BASE = "https://animahd.com";
const CAT_URL = `${BASE}/wp-json/wp/v2/categories?slug=action&_fields=id&per_page=1`;
const LIST_URL = `${BASE}/wp-json/wp/v2/posts?_embed&per_page=24&page=1&categories=16`;
const SEARCH_URL = `${BASE}/wp-json/wp/v2/posts?search=naruto&_embed&per_page=24&page=1`;
const META_URL = `${BASE}/wp-json/wp/v2/posts?slug=naruto-shippuden&_embed`;
const ANIME_URL = `${BASE}/naruto-shippuden/`;

// Trimmed from the live REST responses to the fields the provider reads.
const POSTS = [
  {
    id: 194,
    date: "2026-10-28T03:09:47",
    link: `${BASE}/naruto-shippuden/`,
    title: { rendered: "Naruto Shippuden All Seasons [Hindi] Multi Audio [Completed]" },
    _embedded: {
      "wp:featuredmedia": [{ source_url: `${BASE}/wp-content/uploads/2026/06/naruto.jpg` }],
      "wp:term": [[{ name: "Action" }, { name: "Hindi Dub" }]],
    },
  },
];

// Trimmed from the live post page: a season <select> (first option is the one
// shown on load) plus the .app-ep-row-item episode rows, newest first.
const ANIME_HTML = `<!doctype html><html><body>
<select id="animahd-season-filter">
  <option value="Season 1">SEASON 1</option>
  <option value="Season 3 [PART-1]">SEASON 3 [PART-1]</option>
</select>
<div class="ff-episodes-list">
  <a href='${BASE}/?sec_route=1&#038;p=BBB&#038;s=yyy' class='app-ep-row-item' data-season='Season 1'>
    <div class='gdrive-ep-meta' data-fileid='f2'><div style='font-size:14px'>[ANIMAHD.COM] S1E02 Jobless Reincarnation.mkv</div><div>1080p HD &bull; Size: <span class='ep-size'>120.00 MB</span></div></div>
  </a>
  <a href='${BASE}/?sec_route=1&#038;p=AAA&#038;s=xxx' class='app-ep-row-item' data-season='Season 1'>
    <div class='gdrive-ep-meta' data-fileid='f1'><div style='font-size:14px'>[ANIMAHD.COM] S1E01 Jobless Reincarnation.mkv</div><div>1080p HD &bull; Size: <span class='ep-size'>268.97 MB</span></div></div>
  </a>
  <a href='${BASE}/?sec_route=1&#038;p=CCC&#038;s=zzz' class='app-ep-row-item' data-season='Season 3 [PART-1]'>
    <div class='gdrive-ep-meta' data-fileid='f3'><div style='font-size:14px'>[ANIMAHD.COM] S3E01 Jobless Reincarnation.mkv</div><div>1080p HD &bull; Size: <span class='ep-size'>300.00 MB</span></div></div>
  </a>
</div>
</body></html>`;

test("animahd resolves the category slug and lists posts from the REST API", async () => {
  const { context, calls } = makeContext({ [CAT_URL]: [{ id: 16 }], [LIST_URL]: POSTS });
  const posts = await load("animahd", "posts").getPosts({
    filter: "action",
    page: 1,
    providerValue: "animahd",
    signal: undefined,
    providerContext: context,
  });

  assert.deepEqual(calls.urls, [CAT_URL, LIST_URL]);
  assert.equal(posts.length, 1);
  assert.match(posts[0].title, /^Naruto Shippuden/);
  assert.equal(posts[0].link, `${BASE}/naruto-shippuden/`);
  assert.equal(posts[0].image, `${BASE}/wp-content/uploads/2026/06/naruto.jpg`);
  assert.match(posts[0].tag, /Action/);
});

test("animahd search uses the REST search parameter", async () => {
  const { context, calls } = makeContext({ [SEARCH_URL]: POSTS });
  const posts = await load("animahd", "posts").getSearchPosts({
    searchQuery: "naruto",
    page: 1,
    providerValue: "animahd",
    signal: undefined,
    providerContext: context,
  });
  assert.equal(calls.urls[0], SEARCH_URL);
  assert.equal(posts.length, 1);
});

test("animahd meta reads the post via its slug and wires the episode list", async () => {
  const post = {
    id: 194,
    link: `${BASE}/naruto-shippuden/`,
    title: { rendered: "Naruto Shippuden All Seasons [Hindi] Multi Audio [Completed]" },
    excerpt: { rendered: "<p>Naruto Shippuden watch online all episodes.</p>" },
    yoast_head_json: { description: "Stream Naruto Shippuden online in premium HD." },
    _mal_cached_thumb: `${BASE}/wp-content/uploads/2026/07/naruto.jpg`,
    _mal_cached_year: "2007",
    _mal_cached_score: "8.29",
    _embedded: { "wp:term": [[{ name: "Action" }, { name: "Hindi Dub" }]] },
  };
  const { context } = makeContext({ [META_URL]: [post] });
  const info = await load("animahd", "meta").getMeta({ link: ANIME_URL, provider: "animahd", providerContext: context });

  assert.match(info.title, /Naruto Shippuden/);
  assert.equal(info.image, `${BASE}/wp-content/uploads/2026/07/naruto.jpg`);
  assert.match(info.synopsis, /premium HD/);
  assert.ok(info.tags.includes("Action"));
  assert.ok(info.tags.includes("2007"));
  assert.equal(info.rating, "8.29");
  assert.deepEqual(info.linkList, [{ title: "Episodes", episodesLink: ANIME_URL }]);
  assert.equal(info.webUrl, ANIME_URL);
});

test("animahd episodes parse the default season's rows in numeric order", async () => {
  const { context, calls } = makeContext({ [ANIME_URL]: ANIME_HTML });
  const episodes = await load("animahd", "episodes").getEpisodes({ url: ANIME_URL, providerContext: context });

  assert.equal(calls.urls[0], ANIME_URL);
  // Only the season the page shows by default (its first <option>) is returned.
  assert.deepEqual(episodes.map((item) => item.title), ["Episode 1", "Episode 2"]);
  assert.ok(episodes[0].link.startsWith(`${BASE}/?sec_route=1`));
  assert.match(episodes[0].link, /p=AAA/);
  assert.equal(episodes[0].description, "268.97 MB");
});

test("animahd passes through only direct MP4/HLS and returns nothing otherwise", async () => {
  const stream = load("animahd", "stream");

  const mp4Url = "https://cdn.example.org/v/movie.mp4?t=1";
  const mp4 = await stream.getStream({ link: mp4Url, type: "mp4", providerContext: {} });
  assert.equal(mp4.length, 1);
  assert.equal(mp4[0].type, "mp4");

  assert.deepEqual(await stream.getStream({ link: `${BASE}/naruto-shippuden/`, type: "series", providerContext: {} }), []);
  assert.deepEqual(await stream.getStream({ link: mp4Url, isDownload: true, providerContext: {} }), []);
});

test("animahd fails closed without a sandbox context", async () => {
  const posts = load("animahd", "posts");
  assert.deepEqual(await posts.getPosts({ filter: "action", page: 1 }), []);
  assert.deepEqual(await posts.getSearchPosts({ searchQuery: "x", page: 1 }), []);
});
