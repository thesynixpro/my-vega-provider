# Provider status report — v3.0.0

This report states exactly what was and was not verified. **A feature is only
marked verified when it was checked against real evidence during this release.**
Where a claim cannot be supported, the row says so.

## How each column was determined

| Column | Meaning |
| --- | --- |
| **Implemented** | The module exists and implements the real scraping contract. |
| **Build verified** | The module is bundled by `npm run build` in the CI workflow and passes `check:dist` (stamp, exports). |
| **Catalog verified** | `getPosts` was checked against the site's real listing markup. |
| **Search verified** | `getSearchPosts` was checked against the site's real search route and markup. |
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
| Anime-Planet (`animeplanet`) | yes — catalog, posts, meta, stream | CI | yes (real `a[href^='/anime/']` cards) | yes (real `/anime/all?name=` route) | n/a — no episodes | n/a — metadata only, no stream exists |
| AniList (`anilist`) | yes — catalog, posts, meta, stream | CI | yes (public GraphQL API) | yes (public GraphQL API) | n/a — no episodes | n/a — metadata only |
| CineFreak (`cinefreak`) | yes — catalog, posts, meta, episodes, stream | CI | yes (real `.movie-card` markup) | yes (WordPress `?s=` + `paged`) | yes (real inline `dataset` JSON) | **no** — player is Cloudflare Turnstile gated; adapter returns a user-operated WebView |
| ToonStream (`toonstream`) | yes — catalog, posts, meta, episodes, stream | CI | yes (real `article.post` / `h2.entry-title`) | yes (WordPress `?s=` + `paged`) | yes (real `ul#episode_by_temp`) | **no** — episode pages contain no media URL; adapter returns a user-operated WebView |

### AniKoto detail

Domains rotate, so the default host (`https://anikototv.bz`) is user-overridable
through the `baseUrlOverride` setting; the override is validated to stay on an
`anikoto` host. The adapter reproduces the site's own AJAX chain:

1. `/ajax/episode/list/<animeId>?style=default&vrf=<btoa(rc4("simple-hash", id))>`
2. `/ajax/server/list?servers=<data-ids of the chosen episode>`
3. `/ajax/server?get=<linkId>` → `{ result: { url } }`

The `vrf` signature is unit-tested against a hand-computed reference value
(`7457 → INCt0g==`). Only plain MP4/HLS URLs are returned. Encrypted player
payloads are **not** decrypted; that case falls back to a WebView entry instead
of a fabricated URL. The site publishes no download endpoint, so `isDownload`
returns `[]`.

Sub/Dub labels are read from the site's own `.ep-status.sub` / `.ep-status.dub`
badges. Nothing is inferred from the title.

### CineFreak detail

The live site is a WordPress theme with `a.movie-card` listings and a Turnstile
gate on playback. The series page publishes episode names in an inline
`const dataset = {...}` JSON literal and deliberately contains **no** file
codes. The adapter therefore exposes the real episode titles as search-route
links (never as invented media URLs) and reports the gate honestly. The previous
adapter looked for `article`, `.post-item`, `.entry-title` and `cinecloud.top`
links that the current site does not serve.

### ToonStream detail

The live site uses `article.post` cards and `ul#episode_by_temp > li > article`
episode rows. Episode pages build their player with page JavaScript and expose
no media URL to a scraper, so playback is offered through a user-operated
WebView. The previous adapter required `a[href*='/episode/']` anchors and
`.entry-title` cards that the current theme no longer renders.

## Disabled providers

| Provider | Reason |
| --- | --- |
| Crunchyroll (`crunchyroll`) | The catalogue is DRM-protected and login/subscription gated. Implementing it would require bypassing DRM and authentication, which this project does not do. Disabled and documented instead of shipping a fake adapter. |
| XNXX, XVideos, Eporner, Pornhub, Hanime, HentaiHeaven, CosXplay | Adult/tube providers that are out of scope for this anime-focused release. Their adapters are preserved and their automated tests still run; they are disabled by default and can be enabled manually. |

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

## Priority anime sites that could not be integrated

Each was checked before being dropped. None were added as fake entries.

| Site | Outcome | Reason |
| --- | --- | --- |
| AnimePahe | not added | Requires a per-session challenge token and encrypted (KWIK) player payloads. Adding it would mean bypassing an access gate and decrypting a protected player. |
| Gogoanime | not added | The longstanding domain is offline/seized; active mirrors are unverified and redirect through third-party gates. |
| HiAnime | not added | Serves an encrypted player payload behind its own JS challenge. |
| AnimeKai | not added | Enforced interstitial plus encrypted payload; no stable public contract. |
| Miruro | not added | Encrypted/obfuscated player payload with no public contract. |

AniKoto was the one priority site with a server-rendered catalogue and a public,
documented AJAX contract, so it is the only site-specific streaming adapter
added. Anime-Planet was added as a metadata-only provider because it genuinely
has no playable streams; marking it otherwise would be a fabricated claim.

## Remaining limitations

- **No device test.** No APK was built or installed in the authoring
  environment, so nothing here is confirmed on a real device or emulator.
- **No live playback.** No stream was played end to end. Playback is **not**
  verified for any provider.
- **CI is green as of run #46925963044** (`Build, validate and package providers`,
  commit `a74ba2f`, 33 s): install → typecheck → lint → manifest validation →
  build → dist validation → asset validation → 8 test files → archive → artifact
  all passed. The only annotation was GitHub's Node 20 deprecation warning for
  the pinned action versions, which does not affect the build.
- **Live breaker sites change.** AniKoto, CineFreak and ToonStream can change
  markup or domains at any time. The adapters fail closed (`[]`) or fall back to
  a WebView entry rather than fabricating results, but they can still break.
- **AniKoto default domain may rotate.** Use the `baseUrlOverride` setting to
  point at the current host; only `anikoto` hosts are accepted.
[exit code: 0]