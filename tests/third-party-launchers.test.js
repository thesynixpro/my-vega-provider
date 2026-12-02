const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const providers = [
  ['cinefreak', 'https://cinefreak.net/'],
  ['toonstream', 'https://toonstream.us/home'],
];

for (const [id, pageUrl] of providers) {
  test(`${id} accepts direct MP4/HLS URLs but does not treat a webpage as a stream`, async () => {
    const base = path.join(__dirname, '..', 'dist', id);
    const stream = require(path.join(base, 'stream.js'));
    const pageStreams = await stream.getStream({ link: pageUrl });
    assert.deepEqual(pageStreams, []);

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

    assert.deepEqual(await stream.getStream({ link: 'javascript:alert(1)' }), []);
    assert.deepEqual(await stream.getStream({ link: 'https://media.example.org/watch?id=42' }), []);
  });
}
