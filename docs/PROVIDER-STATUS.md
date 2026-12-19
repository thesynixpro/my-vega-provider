# Provider status report — v3.0.1

This report states exactly what was and was not verified. **A feature is only
marked verified when it was checked against real evidence during this release.**
Where a claim cannot be supported, the row says so.

## How each column was determined

| Column | Meaning |
| --- | --- |
| **Implemented** | The module exists and implements the real scraping contract. |
| **Build verified** | The module is bundled by `npm run build` in the CI workflow and passes `check:dist` (stamp, exports). |
| **Catalog verified** | `getPosts` was checked against the site's real listing markup / API. |
| **Search verified** | `getSearchPosts` was checked against the site's real search route / API. |
| **Episode listing verified** | `getEpisodes` was checked against the site's real episode markup. |
| **Playback verified** | A real, playable media URL was obtained and loaded. |

"Verified" means verified against **fixtures trimmed from the live site's real
markup** (offline unit tests), plus, where stated, a live HTTP check of the
endpoint shape. It does **not** mean a device test was performed: no APK could
be built in the authoring environment, and no stream was played end to end.
Those gaps are listed under *Remaining limitations*.

## Streaming / metadata providers

| Provider | Implemented | Build verified | Catalog verified | Search verified | Episode listing verified | Playback verified |
| --- | --- | --- | --- | --- | --- | --- |
| AniKoto (`anikoto`) | yes — catalog, posts, meta, episodes, stream, settings | CI | yes (real `#list-items .item` markup) | yes (real `/filter?keyword=` route) | yes (real signed `/ajax/episode/list` fragment) | **no** — server-chain resolution is unit-tested against the site's documented response shape; no live stream was played |
| HindiAnime (`hindianime`) | yes — catalog, posts, meta, stream, settings | CI | yes (real `/api/catalog.json`) | yes (title filter over the published JSON) | n/a — no episode route | n/a — metadata only; item links point at a third-party host this adapter never follows |
| HindiDubAnime (`hindidubanime`) | yes — catalog, posts, meta, episodes, stream, settings | CI | yes (real `.kira-anime` cards) | yes (WordPress `?s=`) | yes (real `.swiper-episode-anime` slides) | **no** — episode player is an obfuscated third-party payload; source page opens through Info.webUrl |
| AnimixStream (`animixstream`) | yes — catalog, posts, meta, episodes, stream, settings | CI | yes (real `a.card` markup) | yes (real `/search?q=`) | yes (real `.ep-grid`) | **no** — the player loads a third-party obfuscated bundle; only a plainly exposed MP4/HLS URL is returned, otherwise the empty state |
| AnimaHD (`animahd`) | yes — catalog, posts, meta, episodes, stream, settings | CI | yes (WordPress REST API) | yes (REST `search` parameter) | yes (real `.app-ep-row-item` rows) | **no** — the post lists episodes; playback resolves through a third-party player this adapter does not decode |
| Hindi Anime (`hindi-anime`) | yes — catalog, posts, meta, episodes, stream, settings | CI | yes (real server-rendered `/latest`, `/popular`, `/movies`, `/genre/<slug>`) | yes (reads the site `sitemap.xml`; the site's own `/search` is client-rendered) | yes (real `<a href="/watch/.../ep-S-N">` anchors on the detail page) | **no** — episode media loads from `cloud.hindi-anime.com` with no plain MP4/HLS URL in the served HTML |
| AnimeSalt (`animesalt`) | yes — catalog, posts, meta, episodes, stream, settings | CI | yes (real `.flw-item` grid and `<li>` A-Z/upcoming rows) | yes (real `/filter?keyword=` page) | yes (real `/ajax/episode/list/<animeId>` fragment) | **yes** — the MegaPlay payload was decrypted live and the returned `master.m3u8` plus its variants answered 200 with the adapter's headers (1080p/720p/360p) |
| MetaPorn (`metaporn`) | yes — catalog, posts, meta, stream, settings | CI | yes (real `.cards-container .card` grid on `/new`, `/popular`, `/rating`, `/category/*`) | yes (real `/search?search_query[query]=` page) | n/a — every card is one video | **yes** — destination tubes were fetched live (bigbigtits, hardwhores, asianpornxl, porndr, faphouse-family, …) and their MP4 files answered 206 `video/mp4` with the adapter's headers |

### MetaPorn detail

MetaPorn is an aggregator: it hosts no video, every card points at its own
`/out/?l=<base64>` redirect whose payload embeds the destination tube URL as
plain text. The adapter decodes that locally (no request to the redirect) and
then reads the destination page:

| Step | Request | What the adapter reads |
| --- | --- | --- |
| Listing | `GET /new`, `/popular`, `/rating`, `/category/<slug>`, `/search?search_query[query]=` | `.cards-container .card` → `a.item-link[title]` + `href`, `img.item-image`, `.item-source`, `.item-score`, duration/quality badge |
| Destination | `GET <decoded tube URL>` | `og:title` / `og:description` / `og:image`, the JSON-LD `VideoObject` (name, keywords, genre, duration, `contentUrl`) |
| Playback | `GET <decoded tube URL>` | JSON-LD `contentUrl`, faphouse-family `data-el-hls-url` / `data-el-formats`, KVS `video_url` / `video_alt_url`, then a filtered generic scan; `/embed/` iframe fallback |

Cloudflare: metaporn.com challenges Node's TLS fingerprint intermittently. The
adapter retries a challenged request up to three times; only if the first-party
site still refuses is the user offered a one-time WebView, whose clearance
cookie is cached in `kvStore`. Destination tubes are never opened in a WebView.

`/out/` decoding, quality detection (including CDN width-style names such as
`640.mp4`) and the shared fetch path live in `providers/metaporn/common.ts`.
The logo is a flat-fill drawing of the site's heart mark (`#f43f5e` on
`#161618`).

### AnimeSalt detail

AnimeSalt serves its catalogue and detail pages as plain HTML but fills the
player through its own AJAX routes:

| Step | Request | What the adapter reads |
| --- | --- | --- |
| Detail | `GET /watch/<slug>` | `.block_area-detail` title, poster, synopsis, label/value meta rows, and `#wrapper[data-id]` (the site's movie id) |
| Episodes | `GET /ajax/episode/list/<movieId>` | `.ep-item[data-number][data-id]`; the number is stable, the token is re-read on every play |
| Servers | `GET /ajax/server/list?servers=<episodeToken>` | `.server-item[data-type=sub|dub]` → `Vidstream-2`, `HD-2`, `VidPlay` |
| Embed | `GET /ajax/server?get=<serverId>` | `{ type: "iframe", link: "https://megaplay.buzz/stream/…" }` |
| Player | `GET <embed>` then `GET <base>/stream/getSources?id=<playerId>` | `enc` payload, AES-256-CBC with the key/IV published in `e1-player.min.js` (defaults are the fallback) |
| Media | `GET <file>` | HLS master; `RESOLUTION=` gives the quality, `tracks[]` become subtitles |

`providers/megaplay.ts` holds the shared player family logic (MegaPlay,
vidtube.site mirrors): player-id discovery, key/IV lookup, the pure-JS AES
decryption, master-playlist quality and subtitle mapping. Streams carry
`Referer`/`Origin` for the player origin because the CDN answers 403 without
them. Episodes are addressed as `/watch/<slug>/ep-<n>`, so a stored link never
depends on an expiring token.

### AniKoto detail

Domains rotate, so the default host (`https://anikototv.bz`) is user-overridable
through the `baseUrlOverride` setting; the override is validated to stay on an
`anikoto` host. The adapter reproduces the site's own AJAX chain:

1. `/ajax/episode/list/<animeId>?style=default&vrf=<btoa(rc4("simple-hash", id))>`
2. `/ajax/server/list?servers=<data-ids of the chosen episode>`
3. `/ajax/server?get=<linkId>` → `{ result: { url } }`

The `vrf` signature is unit-tested against a hand-computed reference value
(`7457 → INCt0g==`). Only plain MP4/HLS URLs are returned. Encrypted player
payloads are **not** decrypted; that case returns an empty stream list instead
of a fabricated URL, and the source page opens through `Info.webUrl`. The site
publishes no download endpoint, so `isDownload` returns `[]`.

Sub/Dub labels are read from the site's own `.ep-status.sub` / `.ep-status.dub`
badges. Nothing is inferred from the title.

### New in v3.0.1 detail

- **HindiAnime** reads the site's own `/api/catalog.json` (`movies` and `series`
  arrays). The stored item link
  points at a third-party host (`watchanimeworld.one`, `desidubanime.me`) which
  the adapter never fetches; the card instead points at the site's own
  `/detail.html?link=&title=` route. The `streamtape.com` shortener the JSON
  exposes is never resolved. Catalogue only.
- **HindiDubAnime** scrapes the `kiranime` theme. Two sibling anchors share the
  same href per card (an image overlay inside `.kira-anime` and the `<h2>`
  title), so the parser merges title and image by href. Episode links come from
  the theme's `.swiper-episode-anime` slides. Episode pages embed a
  `ravok.buzz` jwplayer host with an eval-packed payload; no plain media URL is
  exposed, so `getStream` returns `[]`.
- **AnimixStream** is fully server-rendered: listing, search, detail (with
  JSON-LD) and the `.ep-grid` episode list are scraped. Its player loads
  `abysscdn.com` → `iamcdn.net` with an obfuscated payload, so only a plainly
  exposed MP4/HLS URL is played. The site's own notice now names a concrete
  shutdown date: **10 December 2026**.
- **AnimaHD** uses the public WordPress REST API
  (`/wp-json/wp/v2/posts?search=&_embed`) and resolves a category slug to its
  numeric id before listing. Archive pages obfuscate links with a `sec_route`
  scheme, so the adapter never scrapes them. The post page also renders the full
  per-season episode list as `a.app-ep-row-item` rows, which `getEpisodes` reads
  via the `.gdrive-ep-meta` labels. Playback still resolves through a third-party
  player, so `getStream` only passes through an explicitly supplied direct link.
- **Hindi Anime** is a Next.js App Router site whose listing routes (`/latest`,
  `/popular`, `/movies`, `/genre/<slug>`) and `/anime/<slug>` detail page are
  **server-rendered**, so catalogue, details and the episode anchors are read
  straight from the HTML. The site's own `/search` page *is* client-rendered, so
  `getSearchPosts` reads `sitemap.xml` instead. Episode pages pull their media
  from `cloud.hindi-anime.com` with no plain MP4/HLS URL in the served HTML, so
  `getStream` returns `[]`. The earlier "client-rendered shell" note was based on
  the home route only and was wrong.

## Providers removed in v3.0.1

These four were deleted from `providers/`, `dist/`, `assets/logos/`,
`manifest.json`, the docs and their tests:

| Provider | ID | Why removed |
| --- | --- | --- |
| CineFreak | `cinefreak` | Removed at the maintainer's request. |
| ToonStream | `toonstream` | Removed at the maintainer's request. |
| AniList | `anilist` | Removed at the maintainer's request. |
| Anime-Planet | `animeplanet` | Removed at the maintainer's request. |

## Provider visibility

Vega excludes entries with `disabled: true` from its provider list. All 13
implemented adapters are enabled in the manifest, including XNXX, XVideos,
Eporner, Pornhub, Hanime, HentaiHeaven and CosXplay. Those seven were previously
hidden by an anime-only default despite having implementations and offline
tests. Enabling discovery does not establish live playback verification.

## Disabled providers

| Provider | Reason |
| --- | --- |
| Crunchyroll (`crunchyroll`) | The catalogue is DRM-protected and login/subscription gated. Implementing it would require bypassing DRM and authentication, which this project does not do. Disabled and documented instead of shipping a fake adapter. |
| HentaiCinema (`hentaicinema`) | Unimplemented placeholder: the adapter returns no catalogue, search results or streams. |
| The OG Pirate Bot (`theogpiratebot`) | Client-only React/Vite SPA whose documented `/api/*` routes return the app shell rather than data. No catalogue or metadata can be read, so it is shipped disabled instead of guessing an endpoint. |

## Providers removed in v3.0.0

These were YouTube/channel providers and are gone from source, `dist/`, logos
and the manifest:

- Muse Asia (`museasia`)
- Muse India (`museindia`)
- Ani-One Asia (`anioneasia`)
- Ani-One India (`anioneindia`)
- TMS Anime (`tmsanime`)
- GundamInfo (`gundaminfo`)
- Toei Animation (`toeianimation`)

## The non-playable "webview" stream type

Earlier adapters could return a stream entry with `type: "webview"`. The Vega
player has no handler for a non-media stream type: it hands every `getStream()`
link to Media3/ExoPlayer, so a source HTML page produced
`ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED` (Media3 3003 / error 23003).

The shared `webViewFallback` helper now returns `[]`, and AniKoto no longer
emits the type. When a site exposes no plain media URL the provider returns an
empty stream list, which renders the app's normal "No Streams Available" state;
the source page stays reachable through the Info screen's **Web** action
(`Info.webUrl`). The existing adult adapters still emit the type and their tests
still assert it; their stream modules were left untouched by the discovery fix.
Those fallback entries remain a playback limitation even though the providers
are now visible.

## The provider self-test: why these five stop at the Streams stage

The Vega app's provider self-test (`testProvider`) walks catalog -> posts ->
metadata -> episodes -> streams and requires two things a metadata-only source
cannot supply: a non-empty `linkList` **and** at least one returned stream. A
provider that only browses therefore fails the test even when every browsing
stage is correct.

For the five providers that browse correctly but cannot play in this release,
that is exactly what happens:

| Provider | Reaches past | Stops at | Why |
| --- | --- | --- | --- |
| HindiAnime (`hindianime`) | catalog, posts, metadata | playback | `getMeta` returns no `linkList`; its only playable link is a `streamtape.com` shortener this adapter never resolves |
| HindiDubAnime (`hindidubanime`) | catalog, posts, metadata, episodes | streams | episode pages embed an obfuscated third-party `jwplayer` host with no plain media URL |
| AnimixStream (`animixstream`) | catalog, posts, metadata, episodes | streams | the watch page loads an `abysscdn.com` iframe and exposes no plain MP4/HLS URL |
| AnimaHD (`animahd`) | catalog, posts, metadata, episodes | streams | playback resolves through a third-party player page (Google-Drive file ids) with no plain media URL |
| Hindi Anime (`hindi-anime`) | catalog, posts, metadata, episodes | streams | episode media loads from `cloud.hindi-anime.com`; the served HTML carries no plain MP4/HLS URL |

This is accepted and documented rather than worked around. Asked for a stream,
these providers return `[]`, which renders the app's normal "No Streams
Available" state, and the source page stays reachable through the Info screen's
**Web** action. They are **not** made to pass by emitting a non-media
`type: "webview"` stream: the player would hand it to Media3/ExoPlayer and fail
(see the previous section).

## Priority anime sites that could not be integrated

Each was checked before being dropped. None were added as fake entries.

| Site | Outcome | Reason |
| --- | --- | --- |
| AnimePahe | not added | Requires a per-session challenge token and encrypted (KWIK) player payloads. |
| Gogoanime | not added | The longstanding domain is offline/seized; active mirrors are unverified. |
| HiAnime | not added | Serves an encrypted player payload behind its own JS challenge. |
| AnimeKai | not added | Enforced interstitial plus encrypted payload; no stable public contract. |
| Miruro | not added | Encrypted/obfuscated player payload with no public contract. |
| The OG Pirate Bot | added disabled | Client-only SPA whose API routes return the app shell. |

AniKoto and Hindi Anime were the priority sites with server-rendered catalogues
(a public documented AJAX contract, and Next.js server-rendered listings/details
respectively), so they are the two site-specific streaming adapters integrated.
Hindi Anime's episode media still lives behind a separate cloud host, so only its
browsing stages work.

## Remaining limitations

- **No device test.** No APK was built, installed or run in the authoring
  environment, so nothing here is confirmed on a real device or emulator.
- **No live playback.** No stream was played end to end. Playback is **not**
  verified for any provider.
- **CI:** the workflow installs, typechecks, lints, validates the manifest,
  builds, validates `dist/` and the assets, runs the unit/contract suite,
  packages the archive and verifies it, then publishes the release. Every step up
  to the test suite passed while integrating Hindi Anime; the run then failed
  only because `tests/new-providers.test.js` still asserted that `hindi-anime`
  returns no posts/meta/stream. That stale assertion was removed (the provider is
  now covered by `tests/hindi-anime.test.js`). Confirm the latest run under the
  repository's Actions tab for the definitive status.
- **Live sites change.** AniKoto, HindiDubAnime, AnimixStream and Hindi Anime can
  change markup or domains at any time. The adapters fail closed (`[]`) rather
  than fabricating results, but they can still break.
- **AniKoto default domain may rotate.** Use the `baseUrlOverride` setting to
  point at the current host; only `anikoto` hosts are accepted.
