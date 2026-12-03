const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const SCRAPING = [
  ["cinefreak", "https://cinefreak.net/"],
  ["toonstream", "https://toonstream.us/home"],
  ["anikoto", "https://anikototv.bz/most-viewed"],
];

for (const [id, pageUrl] of SCRAPING) {
  test(`${id} exposes real catalogue filters instead of a single external-site tile`, async () => {
    const base = path.join(__dirname, "..", "dist", id);
    const catalog = require(path.join(base, "catalog.js"));

    assert.ok(Array.isArray(catalog.catalog));
    assert.ok(catalog.catalog.length >= 3);
    assert.ok(!catalog.catalog[0].title.toLowerCase().includes("open "));
    for (const entry of catalog.catalog) {
      assert.equal(typeof entry.title, "string");
      assert.equal(typeof entry.filter, "string");
      assert.ok(entry.filter.length > 0);
    }
  });

  test(`${id} fails closed without a sandbox context`, async () => {
    const base = path.join(__dirname, "..", "dist", id);
    const posts = require(path.join(base, "posts.js"));
    const meta = require(path.join(base, "meta.js"));
    const stream = require(path.join(base, "stream.js"));

    assert.deepEqual(await posts.getPosts({ filter: "/", page: 1 }), []);
    assert.deepEqual(await posts.getSearchPosts({ searchQuery: "sample", page: 1 }), []);

    // A missing context must still yield a shaped Info object, never a throw.
    const details = await meta.getMeta({ link: pageUrl });
    assert.ok(details && Array.isArray(details.linkList));
    assert.notEqual(details.title, `Open ${id} website`);

    // A webpage URL is never passed through as a playable stream.
    assert.deepEqual(await stream.getStream({ link: pageUrl }), []);
  });

  test(`${id} passes through only direct MP4/HLS and rejects host players`, async () => {
    const stream = require(path.join(__dirname, "..", "dist", id, "stream.js"));

    assert.deepEqual(await stream.getStream({ link: "https://player.example.org/embed/123" }), []);

    const mp4Url = "https://media.example.org/video/movie.mp4?token=abc123";
    const mp4 = await stream.getStream({ link: mp4Url });
    assert.equal(mp4.length, 1);
    assert.equal(mp4[0].type, "mp4");
    assert.equal(mp4[0].link, mp4Url);
    assert.match(mp4[0].server, /MP4$/);

    const hlsUrl = "https://media.example.org/hls/master.m3u8?sig=xyz789";
    const hls = await stream.getStream({ link: hlsUrl });
    assert.equal(hls.length, 1);
    assert.equal(hls[0].type, "m3u8");
    assert.equal(hls[0].link, hlsUrl);
    assert.match(hls[0].server, /HLS$/);

    assert.deepEqual(await stream.getStream({ link: mp4Url, isDownload: true }), []);
    assert.deepEqual(await stream.getStream({ link: "javascript:alert(1)" }), []);
    assert.deepEqual(await stream.getStream({ link: "https://media.example.org/watch?id=42" }), []);
  });
}

test("animeplanet declares itself metadata-only and never fakes playback", async () => {
  const base = path.join(__dirname, "..", "dist", "animeplanet");
  const catalog = require(path.join(base, "catalog.js"));
  const posts = require(path.join(base, "posts.js"));
  const stream = require(path.join(base, "stream.js"));

  assert.ok(Array.isArray(catalog.catalog) && catalog.catalog.length >= 2);
  assert.deepEqual(await posts.getPosts({ filter: "/", page: 1 }), []);
  assert.deepEqual(await posts.getSearchPosts({ searchQuery: "x", page: 1 }), []);

  // Metadata-only: getStream returns nothing playable. A "webview"
  // entry would be handed to Media3/ExoPlayer and fail, so [] is correct and
  // the source page opens through Info.webUrl instead.
  assert.deepEqual(
    await stream.getStream({ link: "https://www.anime-planet.com/anime/frieren-beyond-journeys-end" }),
    [],
  );

  // Foreign hosts and non-URLs must not be turned into streams.
  assert.deepEqual(await stream.getStream({ link: "https://example.org/anime/x" }), []);
  assert.deepEqual(await stream.getStream({ link: "" }), []);
  // Downloads are never offered for a metadata-only source.
  assert.deepEqual(
    await stream.getStream({ link: "https://www.anime-planet.com/anime/x", isDownload: true }),
    [],
  );
});