const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const providers = [
  ['cinefreak', 'https://cinefreak.net/'],
  ['toonstream', 'https://toonstream.us/home'],
];

for (const [id, pageUrl] of providers) {
  test(`${id} exposes real catalogue filters instead of a single external-site tile`, async () => {
    const base = path.join(__dirname, '..', 'dist', id);
    const catalog = require(path.join(base, 'catalog.js'));
    const posts = require(path.join(base, 'posts.js'));
    const meta = require(path.join(base, 'meta.js'));

    assert.ok(Array.isArray(catalog.catalog));
    assert.ok(catalog.catalog.length >= 3);
    assert.ok(!catalog.catalog[0].title.toLowerCase().includes('open '));

    // A missing sandbox context must fail closed, never return a fake homepage card.
    assert.deepEqual(await posts.getPosts({ filter: '/', page: 1 }), []);
    assert.deepEqual(await posts.getSearchPosts({ searchQuery: 'sample', page: 1 }), []);

    const details = await meta.getMeta({ link: pageUrl });
    assert.ok(details && Array.isArray(details.linkList));
    assert.notEqual(details.title, `Open ${id} website`);
  });

  test(`${id} passes through direct MP4/HLS and rejects webpage/host-player URLs`, async () => {
    const base = path.join(__dirname, '..', 'dist', id);
    const stream = require(path.join(base, 'stream.js'));

    assert.deepEqual(await stream.getStream({ link: pageUrl }), []);
    assert.deepEqual(await stream.getStream({ link: 'https://player.example.org/embed/123' }), []);

    const mp4Url = 'https://media.example.org/video/movie.mp4?token=abc123';
    const mp4 = await stream.getStream({ link: mp4Url });
    assert.equal(mp4.length, 1);
    assert.equal(mp4[0].type, 'mp4');
    assert.equal(mp4[0].link, mp4Url);
    assert.match(mp4[0].server, /MP4$/);

    const hlsUrl = 'https://media.example.org/hls/master.m3u8?sig=xyz789';
    const hls = await stream.getStream({ link: hlsUrl });
    assert.equal(hls.length, 1);
    assert.equal(hls[0].type, 'm3u8');
    assert.equal(hls[0].link, hlsUrl);
    assert.match(hls[0].server, /HLS$/);

    assert.deepEqual(await stream.getStream({ link: mp4Url, isDownload: true }), []);
    assert.deepEqual(await stream.getStream({ link: 'javascript:alert(1)' }), []);
    assert.deepEqual(await stream.getStream({ link: 'https://media.example.org/watch?id=42' }), []);
  });
}
