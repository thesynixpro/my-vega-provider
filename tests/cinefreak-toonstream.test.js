const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const cheerio = require('cheerio');

const root = path.join(__dirname, '..', 'dist');
const load = (provider, name) => require(path.join(root, provider, `${name}.js`));

function makeContext(htmlByUrl, webResult) {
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
      commonHeaders: { 'User-Agent': 'Vega test' },
      openWebView: async () => webResult || { data: '', cookies: '', cookieMap: {}, userAgent: 'Vega test', url: '' },
      kvStore: {
        get: async (key) => store[key],
        set: async (key, value) => { store[key] = value; },
        delete: async (key) => delete store[key],
        keys: async () => Object.keys(store),
        clear: async () => { Object.keys(store).forEach((key) => delete store[key]); },
      },
    },
  };
}

const CINE_URL = 'https://cinefreak.net/sample-series/';
const CINE_HTML = `<!doctype html><html><head><title>Sample Series – CineFreak</title>
<meta property="og:image" content="https://cinefreak.net/poster.jpg"></head><body>
<h1 class="entry-title">Sample Series (2026) Web Series</h1>
<div class="episode-row"><h3>Season 04</h3><p>Episode 09 NEW watched English Japanese WEB-DL</p>
<a href="https://cinecloud.top/watch/episode-09">Watch</a><a href="https://cinecloud.top/download/episode-09-720p">720p HEVC</a></div>
<div class="episode-row"><h3>Season 04</h3><p>Episode 08 watched English Japanese WEB-DL</p>
<a href="https://cinecloud.top/watch/episode-08">Watch</a><a href="https://cinecloud.top/download/episode-08-1080p">1080p HEVC</a></div>
</body></html>`;

const TOON_URL = 'https://toonstream.us/series/psyren';
const TOON_HTML = `<!doctype html><html><head><title>PSYREN Series - ToonStream</title>
<meta property="og:title" content="PSYREN"><meta property="og:image" content="https://toonstream.us/psyren.jpg"></head><body>
<h1 class="entry-title">PSYREN</h1><p>Action anime series synopsis that describes the story.</p>
<section class="episode-card"><img src="https://toonstream.us/ep1.jpg"><h5>S 1 | E 1</h5>
<a href="/episode/psyren-1x1/">View</a></section>
<section class="episode-card"><img src="https://toonstream.us/ep2.jpg"><h5>S 1 | E 2</h5>
<a href="/episode/psyren-1x2/">View</a></section>
</body></html>`;

test('CineFreak associates generic Watch and quality links with their EP row', async () => {
  const { context } = makeContext({ [CINE_URL]: CINE_HTML });
  const episodes = await load('cinefreak', 'episodes').getEpisodes({ url: CINE_URL, providerContext: context });
  assert.deepEqual(episodes.map((item) => item.title), ['Season 4 · Episode 8', 'Season 4 · Episode 9']);
  assert.equal(episodes[1].link, 'https://cinecloud.top/watch/episode-09');
});

test('CineFreak metadata exposes a usable episode-list action for series', async () => {
  const { context } = makeContext({ [CINE_URL]: CINE_HTML });
  const info = await load('cinefreak', 'meta').getMeta({ link: CINE_URL, provider: 'cinefreak', providerContext: context });
  assert.equal(info.type, 'series');
  assert.ok(info.linkList.some((item) => item.episodesLink === CINE_URL));
});

test('ToonStream parses /episode/ routes even when the link label is only View', async () => {
  const { context } = makeContext({ [TOON_URL]: TOON_HTML });
  const episodes = await load('toonstream', 'episodes').getEpisodes({ url: TOON_URL, providerContext: context });
  assert.deepEqual(episodes.map((item) => item.title), ['Season 1 · Episode 1', 'Season 1 · Episode 2']);
  assert.equal(episodes[0].link, 'https://toonstream.us/episode/psyren-1x1/');
});

test('ToonStream series metadata always wires its episode parser', async () => {
  const { context } = makeContext({ [TOON_URL]: TOON_HTML });
  const info = await load('toonstream', 'meta').getMeta({ link: TOON_URL, provider: 'toonstream', providerContext: context });
  assert.equal(info.type, 'series');
  assert.ok(info.linkList.some((item) => item.episodesLink === TOON_URL));
});

test('both providers pass direct MP4/HLS URLs to the native Vega player', async () => {
  const cine = await load('cinefreak', 'stream').getStream({ link: 'https://media.example/video.mp4?token=1' });
  const toon = await load('toonstream', 'stream').getStream({ link: 'https://media.example/master.m3u8?token=2' });
  assert.equal(cine[0].type, 'mp4');
  assert.equal(toon[0].type, 'm3u8');
});
