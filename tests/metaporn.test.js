// Contract tests for the MetaPorn adapter (metaporn.com).
//
// MetaPorn is an aggregator: every card points at the site's own `/out/?l=`
// redirect, whose base64 payload embeds the destination tube URL. The fixtures
// below mirror the shapes the adapter actually consumes:
//   - `.cards-container .card` listing markup,
//   - a real `l` value (decoded offline, never requested),
//   - destination pages with og: tags plus a JSON-LD VideoObject,
//   - destination pages that publish the file as JSON-LD `contentUrl`.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const cheerio = require("cheerio");

const root = path.join(__dirname, "..", "dist");
const load = (name) => require(path.join(root, "metaporn", `${name}.js`));

const BASE = "https://www.metaporn.com";
// Captured from /new: segment 0 carries the public id, segment 1 the URL.
const OUT_LINK =
  BASE +
  "/out/?l=3AAScs4iZQbPq2ZlbzZPM0ljQW5JAtl/aHR0cHM6Ly9iaWdiaWd0aXRzLmNvbS92aWRlby83ODA3NzcvYW1hdGV1ci1sYXRpbmEtYmFiZS1zdWNrcy1odWdlLWNvY2stYW5kLWhhcy1zZXgtaW4tZG9nZ3ktc3R5bGUtYW5kLWNvd2dpcmwvP3V0bV9jYW1wYWlnbj10Zs0FU6J0YwHNCdqkZGF0ZQHZMHsiYWxsIjoiIiwib3JpZW50YXRpb24iOiJzdHJhaWdodCIsInByaWNpbmciOiIifcDOayWIFMDOBIYm5sDZPVt7IjEiOiJDeXFLUVdDdmNnTiJ9LHsiMiI6IkhHRkJSRTN2QzRSIn0seyIzIjoiVGEwTW95bkVPZUIifV0%3D&c=995a2c99d0236a6c&v=3&";
const TARGET =
  "https://bigbigtits.com/video/780777/amateur-latina-babe-sucks-huge-cock-and-has-sex-in-doggy-style-and-cowgirl/?utm_campaign=tf";
const PUBLIC_ID = "feo6O3IcAnI";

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
    return { data: typeof body === "string" ? body : JSON.stringify(body), status: 200, request: { res: { responseUrl: String(url) } } };
  };
  const context = {
    axios: { get: async (url) => respond(url) },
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

const CARD = (title, id, source, badge) => `
<div class="card sub group relative" data-public-id="${id}">
  <a class="item-link rate-link" href="/out/?l=3AAScs4iZQbPq2ZlbzZPM0ljQW5JAtl/aHR0cHM6Ly9leGFtcGxlLmNvbS92aWRlby8xL3Rlc3Q%2F&utm_campaign=tf&amp;c=${id}&amp;v=3" target="_blank" title="${title}" rel="nofollow">
    <img class="item-image" width="360" height="200" src="https://c1.ttcache.com/thumbnail/${id}/288x162/poster-1280.jpg" alt="${title}"/>
    <span class="item-meta-container"><span class="badge"><span class="font-bold italic">HD</span> ${badge}</span></span>
  </a>
  <div class="item-footer">
    <a class="item-title item-link" href="/out/?l=x" title="${title}">${title}</a>
    <div class="item-source-rating-container">
      <a class="item-source" href="/source/${source.toLowerCase()}">${source}</a>
      <span class="item-score text-green-600">85%</span>
    </div>
  </div>
</div>`;

const LISTING = `<!doctype html><html><body>
<div class="cards-container">
  ${CARD("Amateur Latina babe sucks huge cock", "feo6O3IcAnI", "BigBigTits", "5:14")}
  ${CARD("Second clip on the page", "CyqKQWCvcgN", "HardWhores", "12:03")}
</div>
</body></html>`;

const DESTINATION = `<!doctype html><html><head>
<title>Amateur Latina babe - BIGBIGTITS</title>
<meta property="og:title" content="Amateur Latina babe - BIGBIGTITS"/>
<meta property="og:description" content="The horny amateur Latina babe strips down."/>
<meta property="og:image" content="https://cdnstatic.example.com/media/60e4c54fbd/poster-1280.webp"/>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"VideoObject","name":"Amateur Latina babe","description":"LD description","duration":"PT5M14S","keywords":"busty, doggystyle, big tits","genre":"Amateur","thumbnailUrl":["https://cdnstatic.example.com/media/60e4c54fbd/poster-1280.webp"],"contentUrl":"https://cdn4.example.com/60e4c54fbd/720.mp4?secure=abc%3D%3D,1798243200&rs=691200","embedUrl":"https://bigbigtits.com/embed/780777/"}</script>
</head><body>
<span class="no-preview">https://cdn4.example.com/60e4c54fbd/720.mp4?secure=abc%3D%3D,1798243200&rs=691200</span>
<img src="https://previews4.example.com/78f9c2717a/preview.mp4"/>
<a href="https://thumbs.example.com/t/123.mp4">still</a>
</body></html>`;

test("metaporn catalog exposes feeds and categories", () => {
  const { catalog, genres } = load("catalog");
  assert.ok(catalog.some((entry) => entry.filter === "/new"));
  assert.ok(catalog.some((entry) => entry.filter === "/popular"));
  assert.ok(catalog.some((entry) => entry.filter === "/rating"));
  assert.ok(genres.length >= 20, "expected a broad category list");
  assert.ok(genres.some((entry) => entry.filter === "/category/indian"));
  assert.equal(new Set([...catalog, ...genres].map((entry) => entry.filter)).size, catalog.length + genres.length);
});

test("metaporn listings read the card grid and keep the /out/ link", async () => {
  const { context } = makeContext({ [`${BASE}/new`]: LISTING });
  const posts = await load("posts").getPosts({ filter: "/new", page: 1, providerContext: context });
  assert.equal(posts.length, 2);
  const [first, second] = posts;
  assert.equal(first.title, "Amateur Latina babe sucks huge cock");
  assert.match(first.link, /^https:\/\/www\.metaporn\.com\/out\/\?l=/);
  assert.equal(first.image, "https://c1.ttcache.com/thumbnail/feo6O3IcAnI/288x162/poster-1280.jpg");
  assert.equal(first.tag, "BigBigTits · 85%");
  assert.equal(first.cornerTag, "5:14");
  assert.equal(second.cornerTag, "12:03");
  assert.equal(first.provider, "metaporn");
});

test("metaporn paginates catalogue filters with the site's page parameter", async () => {
  const { context, calls } = makeContext({ [`${BASE}/category/indian`]: LISTING });
  await load("posts").getPosts({ filter: "/category/indian", page: 4, providerContext: context });
  assert.equal(calls[0], `${BASE}/category/indian?page=4`);
});

test("metaporn search passes the keyword through the site's search form field", async () => {
  const { context, calls } = makeContext({ [`${BASE}/search`]: LISTING });
  const posts = await load("posts").getSearchPosts({ searchQuery: "big tits", page: 2, providerContext: context });
  assert.equal(posts.length, 2);
  assert.match(calls[0], /\/search\?/);
  assert.match(calls[0], /search_query%5Bquery%5D=big\+tits/);
  assert.match(calls[0], /page=2/);
});

test("metaporn rejects a foreign filter instead of fetching it", async () => {
  const { context, calls } = makeContext({ [`${BASE}/new`]: LISTING });
  const posts = await load("posts").getPosts({ filter: "https://evil.example.com/x", page: 1, providerContext: context });
  assert.deepEqual(posts, []);
  assert.equal(calls.length, 0);
});

test("metaporn meta decodes the /out/ link and reads the destination page", async () => {
  const { context, calls } = makeContext({ [TARGET]: DESTINATION });
  const info = await load("meta").getMeta({ link: OUT_LINK, providerContext: context });

  assert.ok(calls.some((url) => url.startsWith(TARGET)), "the decoded destination must be requested");
  assert.ok(!calls.some((url) => url.includes("/out/?l=")), "the redirect itself is never requested");
  assert.equal(info.type, "movie");
  assert.equal(info.title, "Amateur Latina babe");
  assert.equal(info.image, "https://cdnstatic.example.com/media/60e4c54fbd/poster-1280.webp");
  assert.equal(info.synopsis, "The horny amateur Latina babe strips down.");
  assert.ok(info.tags.includes("busty"), "JSON-LD keywords become tags");
  assert.ok(info.tags.includes("5:14"), "duration is surfaced as a tag");
  assert.equal(info.linkList.length, 1);
  assert.equal(info.linkList[0].directLinks[0].type, "movie");
  assert.equal(info.linkList[0].directLinks[0].description, "5:14");
  assert.equal(info.webUrl, TARGET);
});

test("metaporn meta falls back to the card thumbnail when the destination is unreadable", async () => {
  const { context } = makeContext({ [TARGET]: { __status: 403, body: "blocked" } });
  const info = await load("meta").getMeta({ link: OUT_LINK, providerContext: context });
  assert.equal(info.type, "movie");
  assert.equal(info.image, `https://c1.ttcache.com/thumbnail/${PUBLIC_ID}/288x162/poster-1280.jpg`);
  assert.ok(info.linkList[0].directLinks[0].link, "the link stays playable even without metadata");
});

test("metaporn stream resolves the destination's published file", async () => {
  const { context, calls } = makeContext({ [TARGET]: DESTINATION });
  const streams = await load("stream").getStream({ link: OUT_LINK, type: "movie", providerContext: context });

  assert.equal(streams.length, 1, "previews and thumbnails must be dropped");
  const [stream] = streams;
  assert.equal(stream.type, "mp4");
  assert.equal(stream.quality, "720");
  assert.match(stream.link, /^https:\/\/cdn4\.example\.com\/60e4c54fbd\/720\.mp4/);
  assert.equal(stream.server, "bigbigtits.com 720p MP4");
  assert.equal(stream.headers.Referer, "https://bigbigtits.com/");
  assert.ok(calls.some((url) => url.startsWith(TARGET)));
});

test("metaporn stream keeps only the allowed renditions and prefers MP4 for downloads", async () => {
  const multi = `<!doctype html><html><head>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"VideoObject","name":"x","contentUrl":["https://cdn.example.com/v/1080.mp4","https://cdn.example.com/v/720.mp4","https://cdn.example.com/v/240.mp4"]}</script>
</head><body><video><source src="https://cdn.example.com/v/1080.m3u8"/></video></body></html>`;
  const { context } = makeContext({ [TARGET]: multi });

  const streams = await load("stream").getStream({ link: OUT_LINK, type: "movie", providerContext: context });
  assert.deepEqual(
    streams.filter((s) => s.type === "mp4").map((s) => s.quality),
    ["1080", "720", "240"],
    "best quality first",
  );
  assert.equal(streams.filter((s) => s.type === "m3u8").length, 1);

  const downloads = await load("stream").getStream({ link: OUT_LINK, type: "movie", isDownload: true, providerContext: context });
  assert.equal(downloads[0].type, "mp4", "downloads list MP4 before HLS");
  assert.equal(downloads.filter((s) => s.type === "m3u8").length, 1);
});

test("metaporn stream fails closed without a resolvable destination", async () => {
  const { context } = makeContext({ [BASE + "/out/?l=zzz"]: { __status: 404, body: "nope" } });
  const streams = await load("stream").getStream({ link: BASE + "/out/?l=zzz", type: "movie", providerContext: context });
  assert.deepEqual(streams, []);

  const silent = load("stream").getStream({ link: "", type: "movie", providerContext: context });
  assert.deepEqual(await silent, []);
});

test("metaporn exposes a settings schema", async () => {
  const { context } = makeContext({});
  const schema = await load("settings").getSettingsSchema({ providerContext: context });
  const keys = schema.map((field) => field.key);
  assert.ok(keys.includes("preferredQuality"));
  assert.ok(keys.includes("allowedResolutions"));
  assert.ok(keys.includes("baseUrlOverride"));
  assert.ok(keys.includes("requestTimeoutSecs"));
});