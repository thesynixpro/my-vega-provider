# CineFreak and ToonStream playback scope

The `cinefreak` and `toonstream` providers expose native Vega playback only for a
complete, direct media URL supplied to `getStream`:

- `.mp4` URLs are returned with `type: "mp4"`.
- `.m3u8` URLs are returned with `type: "m3u8"` (Vega's HLS stream type).
- Ordinary article, catalogue, embed, redirect, and homepage URLs return an
  empty stream list. They are not treated as playable media.
- Only absolute `http://` and `https://` URLs are accepted. URL query strings,
  including signed tokens, are preserved.

Example provider calls:

```js
await getStream({ link: "https://cdn.example.org/title/video.mp4?token=..." });
await getStream({ link: "https://cdn.example.org/title/master.m3u8?token=..." });
```

This implementation is intentionally a direct-URL pass-through. It does not
crawl either catalogue, inspect embedded players, resolve external file hosts,
fetch or rewrite playlists, bypass DRM, defeat CAPTCHA, or supply missing
cookies/referer headers. A URL must come from a source that is authorised to
provide that media. A site page URL is not enough to start native playback.

The provider source files are under `providers/<id>/stream.ts`; the matching
Vega bundle files are under `dist/<id>/stream.js`. The provider versions are
`1.1.0` in `manifest.json` and in every built file header for both providers.
