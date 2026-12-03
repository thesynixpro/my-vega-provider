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
  exposed MP4/HLS URL is played. The site has announced a shutdown in December
  2026.
- **AnimaHD** uses the public WordPress REST API
  (`/wp-json/wp/v2/posts?search=&_embed`) and resolves a category slug to its
  numeric id before listing. Archive pages obfuscate links with a `sec_route`
  scheme, so the adapter never scrapes them. The post page also renders the full
  per-season episode list as `a.app-ep-row-item` rows, which `getEpisodes` reads
  via the `.gdrive-ep-meta` labels. Playback still resolves through a third-party
  player, so `getStream` only passes through an explicitly supplied direct link.

## Providers removed in v3.0.1

These four were deleted from `providers/`, `dist/`, `assets/providers/`,
`manifest.json`, the docs and their tests:

| Provider | ID | Why removed |
| --- | --- | --- |
| CineFreak | `cinefreak` | Removed at the maintainer's request. |
| ToonStream | `toonstream` | Removed at the maintainer's request. |
| AniList | `anilist` | Removed at the maintainer's request. |
| Anime-Planet | `animeplanet` | Removed at the maintainer's request. |

## Disabled providers

| Provider | Reason |
| --- | --- |
| Crunchyroll (`crunchyroll`) | The catalogue is DRM-protected and login/subscription gated. Implementing it would require bypassing DRM and authentication, which this project does not do. Disabled and documented instead of shipping a fake adapter. |
| Hindi Anime (`hindi-anime`) | Client-rendered Next.js streaming shell: every server response is a suspense skeleton, and no public API exists. There is nothing a provider can read, so the adapter is shipped disabled instead of faking an integration. |
| HentaiCinema (`hentaicinema`) | Adult site, out of scope for this anime-focused collection. The adapter is preserved but returns no data, matching the existing adult/tube entries; it never surfaces adult titles, images or fixtures. |
| The OG Pirate Bot (`theogpiratebot`) | Client-only React/Vite SPA whose documented `/api/*` routes return the app shell rather than data. No catalogue or metadata can be read, so it is shipped disabled instead of guessing an endpoint. |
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

## The non-playable "webview" stream type

Earlier adapters could return a stream entry with `type: "webview"`. The Vega
player has no handler for a non-media stream type: it hands every `getStream()`
link to Media3/ExoPlayer, so a source HTML page produced
`ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED` (Media3 3003 / error 23003).

The shared `webViewFallback` helper now returns `[]`, and AniKoto no longer
emits the type. When a site exposes no plain media URL the provider returns an
empty stream list, which renders the app's normal "No Streams Available" state;
the source page stays reachable through the Info screen's **Web** action
(`Info.webUrl`). The disabled adult adapters still emit the type and their tests
still assert it; those modules and tests were deliberately left untouched by
this change.

## The provider self-test: why these four stop at the Streams stage

The Vega app's provider self-test (`testProvider`) walks catalog -> posts ->
metadata -> episodes -> streams and requires two things a metadata-only source
cannot supply: a non-empty `linkList` **and** at least one returned stream. A
provider that only browses therefore fails the test even when every browsing
stage is correct.

For the four providers fixed in this release, that is exactly what happens:

| Provider | Reaches past | Stops at | Why |
| --- | --- | --- | --- |
| HindiAnime (`hindianime`) | catalog, posts, metadata | playback | `getMeta` returns no `linkList`; its only playable link is a `streamtape.com` shortener this adapter never resolves |
| HindiDubAnime (`hindidubanime`) | catalog, posts, metadata, episodes | streams | episode pages embed an obfuscated third-party `jwplayer` host with no plain media URL |
| AnimixStream (`animixstream`) | catalog, posts, metadata, episodes | streams | the watch page loads an `abysscdn.com` iframe and exposes no plain MP4/HLS URL |
| AnimaHD (`animahd`) | catalog, posts, metadata, episodes | streams | playback resolves through a third-party player page (Google-Drive file ids) with no plain media URL |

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
| Hindi Anime | added disabled | Client-rendered Next.js shell with no server-rendered data or API. |
| The OG Pirate Bot | added disabled | Client-only SPA whose API routes return the app shell. |

AniKoto was the one priority site with a server-rendered catalogue and a public,
documented AJAX contract, so it is the only site-specific streaming adapter
added for playback.

## Remaining limitations

- **No device test.** No APK was built, installed or run in the authoring
  environment, so nothing here is confirmed on a real device or emulator.
- **No live playback.** No stream was played end to end. Playback is **not**
  verified for any provider.
- **CI:** the workflow installs, typechecks, lints, validates the manifest,
  builds, validates `dist/` and the assets, runs the unit/contract suite,
  packages the archive and verifies it, then publishes the release. Run 106
  failed at typecheck because the three disabled stubs declared `Promise<...>`
  return types on non-`async` functions; that is fixed, the disabled-provider
  contract tests were added, and the release-notes file the release step reads
  (`.github/release-notes-v3.0.1.md`) exists. Confirm the latest run under
  the repository's Actions tab for the definitive status.
- **Live sites change.** AniKoto, HindiDubAnime and AnimixStream can change
  markup or domains at any time. The adapters fail closed (`[]`) rather than
  fabricating results, but they can still break.
- **AniKoto default domain may rotate.** Use the `baseUrlOverride` setting to
  point at the current host; only `anikoto` hosts are accepted.