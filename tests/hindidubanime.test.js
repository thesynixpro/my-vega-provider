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

const BASE = "https://hindidubanime.com";
const LIST_URL = `${BASE}/genre/action/`;
const ANIME_URL = `${BASE}/anime/the-water-magician-hindi-dubbed/`;

// Trimmed from the live genre archive: the card image/status live inside the
// .kira-anime wrapper while the title anchor sits in the sibling <h2>.
const LIST_HTML = `<!doctype html><html><body>
<div class="grid grid-anime-auto gap-4">
  <div class="w-full">
    <div class="block relative w-full group kira-anime add-rem overflow-hidden">
      <div class="status_show"><span>Completed</span></div>
      <img data-lazyloaded="1" src="data:image/gif;base64,R0lGOD" data-src="https://hindidubanime.com/wp-content/uploads/the-water-magician.jpg" />
      <a href="${ANIME_URL}" class="group-hover:bg-opacity-75 bg-overlay hidden group-hover:flex"><svg></svg></a>
    </div>
    <h2><a href="${ANIME_URL}" class="text-sm line-clamp-2"><span data-en-title>The Water Magician</span><span data-nt-title class="show">The Water Magician Hindi Dubbed</span></a></h2>
  </div>
</div>
</body></html>`;

// Trimmed from the live /anime/<slug>/ page: metadata tags plus the episode
// swiper the kiranime theme renders server-side, newest episode first.
const ANIME_HTML = `<!doctype html><html><head>
<meta property="og:title" content="The Water Magician Season 1 Hindi Dubbed" />
<meta property="og:image" content="https://hindidubanime.com/wp-content/uploads/the-water-magician.jpg" />
<meta name="description" content="Watch The Water Magician Hindi Dubbed all episodes online in HD." />
</head><body>
<a href="/genre/action/">Action</a>
<a href="/genre/fantasy/">Fantasy</a>
<span class="status_show"><span>Completed</span></span>
<div class="swiper swiper-episode-anime" data-current-slider="episode-list"><div class="swiper-wrapper">
  <div class="swiper-slide"><a href="${BASE}/watch/the-water-magician-hindi-dubbed-episode-10/" title="The Water Magician Hindi Dubbed Episode 10" class="w-full flex">Episode 10</a></div>
  <div class="swiper-slide"><a href="${BASE}/watch/the-water-magician-hindi-dubbed-episode-2/" title="The Water Magician Hindi Dubbed Episode 2" class="w-full flex">Episode 2</a></div>
</div></div>
</body></html>`;

test("hindidubanime listing merges the card title and image by link", async () => {
  const { context, calls } = makeContext({ [LIST_URL]: LIST_HTML });
  const posts = await load("hindidubanime", "posts").getPosts({
    filter: "/genre/action/",
    page: 1,
    providerValue: "hindidubanime",
    signal: undefined,
    providerContext: context,
  });

  assert.equal(calls.urls[0], LIST_URL);
  assert.equal(posts.length, 1);
  assert.equal(posts[0].title, "The Water Magician");
  assert.equal(posts[0].link, ANIME_URL);
  assert.equal(posts[0].image, "https://hindidubanime.com/wp-content/uploads/the-water-magician.jpg");
  assert.equal(posts[0].tag, "Completed");
});

test("hindidubanime meta reads the real detail page and wires the episode parser", async () => {
  const { context } = makeContext({ [ANIME_URL]: ANIME_HTML });
  const info = await load("hindidubanime", "meta").getMeta({ link: ANIME_URL, provider: "hindidubanime", providerContext: context });

  assert.equal(info.title, "The Water Magician Season 1 Hindi Dubbed");
  assert.equal(info.image, "https://hindidubanime.com/wp-content/uploads/the-water-magician.jpg");
  assert.ok(info.tags.includes("Action"));
  assert.ok(info.tags.includes("Fantasy"));
  assert.equal(info.type, "series");
  assert.ok(info.linkList.some((item) => item.episodesLink === ANIME_URL));
});

test("hindidubanime episodes parse the episode swiper in numeric order", async () => {
  const { context } = makeContext({ [ANIME_URL]: ANIME_HTML });
  const episodes = await load("hindidubanime", "episodes").getEpisodes({ url: ANIME_URL, providerContext: context });
  assert.deepEqual(episodes.map((item) => item.title), ["Episode 2", "Episode 10"]);
  assert.equal(episodes[0].link, `${BASE}/watch/the-water-magician-hindi-dubbed-episode-2/`);
});

test("hindidubanime never returns a stream (no plain media exposed)", async () => {
  const stream = load("hindidubanime", "stream");
  assert.deepEqual(await stream.getStream({ link: ANIME_URL, type: "series", providerContext: {} }), []);
  assert.deepEqual(await stream.getStream({ link: "https://cdn.example.org/x.mp4", type: "mp4", providerContext: {} }), []);
});

test("hindidubanime fails closed without a sandbox context", async () => {
  const posts = load("hindidubanime", "posts");
  assert.deepEqual(await posts.getPosts({ filter: "/", page: 1 }), []);
  assert.deepEqual(await posts.getSearchPosts({ searchQuery: "x", page: 1 }), []);
});
