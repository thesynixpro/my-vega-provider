// Contract tests for the two providers shipped disabled in v3.0.1:
//   hentaicinema.com      (adult site, out of scope)
//   theogpiratebot.online (client-only SPA)
//
// These adapters exist so the intent is documented, but they must never emit
// data, a stream, or a non-media "webview" entry. Each one is asserted to fail
// closed both with and without a sandbox context.
//
// (hindi-anime.com was shipped disabled in earlier drafts of v3.0.1 too, but its
// listings and detail page turned out to be server-rendered, so it is now a real
// adapter covered by tests/hindi-anime.test.js instead of this disabled set.)
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const cheerio = require("cheerio");

const root = path.join(__dirname, "..", "dist");
const load = (provider, name) => require(path.join(root, provider, `${name}.js`));

function makeContext() {
  const store = {};
  return {
    axios: {
      get: async (url) => {
        throw new Error(`disabled provider must not fetch: ${url}`);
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
  };
}

const DISABLED = [
  {
    value: "hentaicinema",
    home: "https://hentaicinema.com",
    detail: "https://hentaicinema.com/anime/some-slug/",
  },
  {
    value: "theogpiratebot",
    home: "https://theogpiratebot.online",
    detail: "https://theogpiratebot.online/watch/some-slug",
  },
];

DISABLED.forEach(({ value, home, detail }) => {
  test(`${value} returns no posts with or without a sandbox context`, async () => {
    const posts = load(value, "posts");
    assert.deepEqual(await posts.getPosts({ filter: "/", page: 1 }), []);
    assert.deepEqual(await posts.getSearchPosts({ searchQuery: "naruto", page: 1 }), []);
    assert.deepEqual(
      await posts.getPosts({ filter: "/", page: 1, providerValue: value, signal: undefined, providerContext: makeContext() }),
      [],
    );
    assert.deepEqual(
      await posts.getSearchPosts({ searchQuery: "naruto", page: 1, providerValue: value, signal: undefined, providerContext: makeContext() }),
      [],
    );
  });

  test(`${value} getMeta returns a shaped, stream-free Info that opens the source page`, async () => {
    const meta = load(value, "meta");
    const info = await meta.getMeta({ link: detail, provider: value, providerContext: makeContext() });

    assert.equal(typeof info.title, "string");
    assert.ok(info.title.length > 0);
    assert.deepEqual(info.linkList, []);
    assert.deepEqual(info.cast, []);
    assert.equal(info.imdbId, "");
    assert.equal(info.type, "series");
    assert.ok(info.webUrl.startsWith(home));
  });

  test(`${value} getMeta still resolves a webUrl without a sandbox context`, async () => {
    const info = await load(value, "meta").getMeta({ link: detail, provider: value, providerContext: undefined });
    assert.ok(info.webUrl.startsWith(home));
    assert.deepEqual(info.linkList, []);
  });

  test(`${value} never returns a stream`, async () => {
    const stream = load(value, "stream");
    assert.deepEqual(await stream.getStream({ link: detail, type: "series", providerContext: makeContext() }), []);
    assert.deepEqual(await stream.getStream({ link: detail, type: "series", providerContext: undefined }), []);
    assert.deepEqual(await stream.getStream({ link: "https://cdn.example.org/x.mp4", type: "mp4", providerContext: undefined }), []);
    assert.deepEqual(
      await stream.getStream({ link: "https://cdn.example.org/x.m3u8", type: "m3u8", isDownload: true, providerContext: undefined }),
      [],
    );
  });
});
