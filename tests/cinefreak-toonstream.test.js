const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const cheerio = require("cheerio");

const root = path.join(__dirname, "..", "dist");
const load = (provider, name) => require(path.join(root, provider, `${name}.js`));

function makeContext(htmlByUrl) {
  const store = {};
  const urls = [];
  return {
    urls,
    context: {
      axios: {
        get: async (url) => {
          urls.push(String(url));
          const html = htmlByUrl[String(url)];
          if (html === undefined) throw new Error(`Unexpected URL: ${url}`);
          return { data: html };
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

// Trimmed from the live CineFreak series page. The episode names are published
// as an inline `dataset` literal; the page carries no file codes by design.
const CINE_URL = "https://cinefreak.net/buddy-daddies-2023-full-series-download/";
const CINE_HTML = `<!doctype html><html><head>
<title>Buddy Daddies (2023) Full Series Download - CineFreak</title>
<meta property="og:image" content="https://image.tmdb.org/t/p/w600_and_h900_bestv2/abc.jpg">
</head><body>
<h1 class="entry-title">Buddy Daddies (2023) Web Series</h1>
<div class="entry-content"><p>A comedy about two hitmen who end up raising a four-year-old girl together after a job goes sideways.</p></div>
<script>
const dataset = {"type":"series","is_combo":true,"seasons":[{"season_name":"Season 01","season_title":"Buddy Daddies (2023)","episodes":[
{"k":"p","ep_num":"01-04","ep_title":"Episodes 01-04","ep_meta":"Buddy Daddies (2023) \u2022 Hindi & English","sources":"e0_0","h":["82eeb0cf188e"]},
{"k":"p","ep_num":"05-08","ep_title":"Episodes 05-08","ep_meta":"Buddy Daddies (2023) \u2022 Hindi & English","sources":"e0_1","h":["9a1b2c3d4e5f"]}
]}]};
</script>
</body></html>`;

// Trimmed from the live CineFreak homepage: a.movie-card > .movie-card-content > h3.movie-card-title.
const CINE_HOME = `<!doctype html><html><body><main>
<a href="https://cinefreak.net/dark-2017-full-series-download/" class="movie-card" aria-label="Dark (2017) details">
  <div class="movie-card-image">
    <div class="series-info-bottom"><span class="status-ep">EP 02 ADDED</span></div>
    <div class="quality-badges"><span class="movie-card-format web-dl" title="WEB-DL">WEB-DL</span></div>
    <img alt="Dark" src="https://image.tmdb.org/t/p/w600_and_h900_bestv2/dark.jpg" class="external-img wp-post-image w-full h-full object-cover" />
    <div class="movie-card-overlay"><div class="movie-card-formats"><span class="movie-card-format">Dual Audio</span></div></div>
  </div>
  <div class="movie-card-content">
    <h3 class="movie-card-title">Dark (2017)</h3>
    <p class="movie-card-meta"><span class="time-ago">2 hours ago</span></p>
  </div>
</a>
<a href="https://cinefreak.net/category/anime/" class="movie-card" aria-label="Anime category">
  <img alt="Category" src="https://cinefreak.net/cat.jpg" class="wp-post-image" />
  <div class="movie-card-content"><h3 class="movie-card-title">Anime</h3></div>
</a>
</main></body></html>`;

// Trimmed from the live ToonStream series page: ul#episode_by_temp > li > article.post.episodes.
const TOON_URL = "https://toonstream.us/series/psyren";
const TOON_HTML = `<!doctype html><html><head>
<title>PSYREN Series - ToonStream</title>
<meta property="og:title" content="PSYREN"><meta property="og:image" content="https://image.tmdb.org/t/p/w780/psyren.jpg">
</head><body>
<h1 class="entry-title">PSYREN</h1>
<p>Action anime series synopsis that describes the story after a mysterious phone card appears.</p>
<ul id="episode_by_temp" class="post-lst rw sm rcl2 rcl3a rcl4b rcl3c rcl4d rcl8e eqcl">
  <li><article class="post dfx fcl episodes fa-play-circle lg">
    <div class="post-thumbnail2"><figure><img loading="lazy" src="https://image.tmdb.org/t/p/w780/psyren1.jpg"></figure></div>
    <header class="entry-header">
      <div style="display:flex"><span class="num-epi">1x1</span><span class="play fa-play"></span></div>
      <h5 class="entry-title1">S 1 | E 1</h5>
      <span class="view">View</span>
    </header>
    <a href="/episode/psyren-1x1/" class="lnk-blk"></a>
  </article></li>
  <li><article class="post dfx fcl episodes fa-play-circle lg">
    <div class="post-thumbnail2"><figure><img loading="lazy" src="https://image.tmdb.org/t/p/w780/psyren2.jpg"></figure></div>
    <header class="entry-header">
      <div style="display:flex"><span class="num-epi">1x2</span><span class="play fa-play"></span></div>
      <h5 class="entry-title1">S 1 | E 2</h5>
      <span class="view">View</span>
    </header>
    <a href="/episode/psyren-1x2/" class="lnk-blk"></a>
  </article></li>
</ul>
</body></html>`;

// Trimmed from the live ToonStream home page: article.post > .post-thumbnail + header > h2.entry-title + a.lnk-blk.
const TOON_HOME = `<!doctype html><html><body><main>
<article class="post dfx fcl movies">
  <div class="post-thumbnail"><figure><img loading="lazy" src="https://image.tmdb.org/t/p/w780/psyren.jpg"></figure><span class="epic">RS</span></div>
  <header class="entry-header"><h2 class="entry-title">PSYREN</h2></header>
  <a href="https://toonstream.us/series/psyren" class="lnk-blk"></a>
</article>
<article class="post dfx fcl movies">
  <div class="post-thumbnail"><figure><img loading="lazy" src="https://image.tmdb.org/t/p/w780/other.jpg"></figure></div>
  <header class="entry-header"><h2 class="entry-title">Some Cartoon</h2></header>
  <a href="https://toonstream.us/series/some-cartoon" class="lnk-blk"></a>
</article>
</main></body></html>`;

test("CineFreak reads the inline series dataset and never invents a playable episode URL", async () => {
  const { context } = makeContext({ [CINE_URL]: CINE_HTML });
  const episodes = await load("cinefreak", "episodes").getEpisodes({ url: CINE_URL, providerContext: context });

  assert.deepEqual(
    episodes.map((item) => item.title),
    ["Season 01 \u00b7 Episodes 01-04", "Season 01 \u00b7 Episodes 05-08"],
  );
  for (const episode of episodes) {
    assert.equal(new URL(episode.link).hostname, "cinefreak.net");
    assert.ok(!/cinecloud|\.mp4|\.m3u8/i.test(episode.link), "must not fabricate a media URL");
  }
});

test("CineFreak listing parses the real .movie-card markup and drops category links", async () => {
  const { context } = makeContext({ "https://cinefreak.net/": CINE_HOME });
  const posts = await load("cinefreak", "posts").getPosts({
    filter: "/",
    page: 1,
    providerValue: "cinefreak",
    signal: undefined,
    providerContext: context,
  });

  assert.equal(posts.length, 1);
  assert.equal(posts[0].title, "Dark (2017)");
  assert.equal(posts[0].link, "https://cinefreak.net/dark-2017-full-series-download/");
  assert.equal(posts[0].image, "https://image.tmdb.org/t/p/w600_and_h900_bestv2/dark.jpg");
  assert.match(posts[0].tag, /WEB-DL/);
});

test("CineFreak metadata exposes a usable episode-list action for a series", async () => {
  const { context } = makeContext({ [CINE_URL]: CINE_HTML });
  const info = await load("cinefreak", "meta").getMeta({ link: CINE_URL, provider: "cinefreak", providerContext: context });
  assert.equal(info.type, "series");
  assert.ok(info.linkList.some((item) => item.episodesLink === CINE_URL));
});

test("ToonStream parses ul#episode_by_temp articles into ordered episodes", async () => {
  const { context } = makeContext({ [TOON_URL]: TOON_HTML });
  const episodes = await load("toonstream", "episodes").getEpisodes({ url: TOON_URL, providerContext: context });
  assert.deepEqual(episodes.map((item) => item.title), ["Season 1 \u00b7 Episode 1", "Season 1 \u00b7 Episode 2"]);
  assert.equal(episodes[0].link, "https://toonstream.us/episode/psyren-1x1/");
});

test("ToonStream listing parses article.post cards with h2.entry-title", async () => {
  const { context } = makeContext({ "https://toonstream.us/home": TOON_HOME });
  const posts = await load("toonstream", "posts").getPosts({
    filter: "/home",
    page: 1,
    providerValue: "toonstream",
    signal: undefined,
    providerContext: context,
  });
  assert.deepEqual(posts.map((item) => item.title), ["PSYREN", "Some Cartoon"]);
  assert.equal(posts[0].link, "https://toonstream.us/series/psyren");
});

test("ToonStream series metadata always wires its episode parser", async () => {
  const { context } = makeContext({ [TOON_URL]: TOON_HTML });
  const info = await load("toonstream", "meta").getMeta({ link: TOON_URL, provider: "toonstream", providerContext: context });
  assert.equal(info.type, "series");
  assert.ok(info.linkList.some((item) => item.episodesLink === TOON_URL));
});

test("both providers pass direct MP4/HLS URLs to the native Vega player", async () => {
  const cine = await load("cinefreak", "stream").getStream({ link: "https://media.example/video.mp4?token=1" });
  const toon = await load("toonstream", "stream").getStream({ link: "https://media.example/master.m3u8?token=2" });
  assert.equal(cine[0].type, "mp4");
  assert.equal(toon[0].type, "m3u8");
});
[exit code: 0]