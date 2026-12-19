# MY VEGA PROVIDER

Vega App provider pack — **v3.0.1**.

A collection of scraping providers for the [Vega App](https://github.com/vega-org/vega-app)
provider system. Providers are plain TypeScript modules that only use the
injected `providerContext` (`axios`, `cheerio`, `kvStore`); no third-party
packages, no Node built-ins, and no framework APIs beyond the interfaces in
`providers/types.ts`.

The manifest enables **16 implemented providers**. Vega hides entries with
`disabled: true`, so the eight existing adult/tube adapters must also be enabled
to appear in its provider list. Only the three unimplemented placeholders
(Crunchyroll, HentaiCinema and The OG Pirate Bot) remain disabled. After this
manifest is published to your provider source, refresh that source in Vega to
load the expanded list; a local edit does not update a GitHub-hosted source.

## What changed in v3.0.1

| Change | Detail |
| --- | --- |
| **Five anime providers added** | HindiAnime (public JSON API), HindiDubAnime (WordPress `kiranime` scrape), AnimixStream (fully server-rendered scrape), AnimaHD (WordPress REST API) and Hindi Anime (server-rendered Next.js listings/details). Each ships a settings schema and a distinct SVG logo. |
| **Two disabled stubs added** | HentaiCinema and The OG Pirate Bot are shipped `disabled` with a `note` because their adapters return no data (unimplemented placeholder / client-only SPA). Hindi Anime was drafted as a third stub but turned out to be server-rendered, so it now ships as a real adapter. |
| **Four providers removed** | CineFreak (`cinefreak`), ToonStream (`toonstream`), AniList (`anilist`) and Anime-Planet (`animeplanet`) are deleted from `providers/`, `dist/`, `assets/logos/`, `manifest.json`, the docs and their tests. |
| **Non-playable "webview" stream type removed** | Several adapters used to return a `type: "webview"` stream entry. Vega hands every `getStream()` link to Media3/ExoPlayer, which fails on a non-media URL (`ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED`). Providers now return `[]` when a site exposes no plain media URL, which renders the app's normal "No Streams Available" state, and the source page stays reachable through the Info screen's **Web** action (`Info.webUrl`). |

### Earlier work carried in this release

| Change | Detail |
| --- | --- |
| **All YouTube providers removed** | Muse Asia, Muse India, Ani-One Asia, Ani-One India, TMS Anime, GundamInfo and Toei Animation are deleted from `providers/`, `dist/`, `assets/logos/` and `manifest.json`. |
| **Provider discovery fixed** | Every functional entry was previously `"disabled": true`, and the Provider Manager filters those out, so the list appeared empty. Working providers are now enabled. |
| **Logos fixed** | Every `icon` is an absolute jsDelivr URL pointing at a real file in `assets/logos/`. |
| **Stale `dist/` fixed** | `dist/` is rebuilt from `providers/` by CI and validated in the same run. |
| **CI added** | `.github/workflows/build.yml` runs install → typecheck → lint → manifest validation → build → dist validation → asset validation → tests → ZIP packaging, and publishes the release on a `main` push. |

## Providers

| Provider | ID | Enabled | Kind | Playback |
| --- | --- | --- | --- | --- |
| AniKoto | `anikoto` | yes | anime streaming site | direct MP4/HLS via the site's own signed server chain |
| MetaPorn | `metaporn` | yes | tube aggregator (57 source tubes) | direct MP4/HLS read from the destination tube; JSON-LD, faphouse-style data attributes, KVS flashvars and embed fallback |
| AnimeSalt | `animesalt` | yes | sub/dub anime streaming site | direct HLS (1080p/720p/360p) via the site's SUB/DUB servers and the MegaPlay player, with subtitle tracks |
| HindiAnime | `hindianime` | yes | Hindi-dubbed anime catalogue | none — metadata only; source page via the Web action |
| HindiDubAnime | `hindidubanime` | yes | Hindi-dubbed anime | none — episode player payload is obfuscated; source page via the Web action |
| AnimixStream | `animixstream` | yes | Hindi-dub anime streaming | only where a plain MP4/HLS URL is exposed, else none |
| AnimaHD | `animahd` | yes | multi-audio anime (REST) | none — metadata only |
| Hindi Anime | `hindi-anime` | yes | server-rendered Next.js (listings/details) | none — episode media sits on a separate cloud host with no plain URL; source page via the Web action |
| HentaiCinema | `hentaicinema` | disabled | adult | unimplemented placeholder; no catalogue or streams |
| The OG Pirate Bot | `theogpiratebot` | disabled | client-only SPA | not implemented — API routes return the app shell |
| XNXX | `xnxx` | yes | tube | unchanged adapter |
| XVideos | `xvideos` | yes | tube | unchanged adapter |
| Eporner | `eporner` | yes | tube | unchanged adapter |
| Pornhub | `pornhub` | yes | tube | webmasters JSON + HTML fallback, HLS/MP4 resolution |
| Hanime | `hanime` | yes | hentai | unchanged adapter |
| HentaiHeaven | `hentaiheaven` | yes | hentai | unchanged adapter |
| CosXplay | `cosxplay` | yes | cosplay tube | unchanged adapter |
| Crunchyroll | `crunchyroll` | disabled | licensed streaming | not implemented — DRM and login gated |

Per-provider verification states, skip reasons and limitations are documented
in [`docs/PROVIDER-STATUS.md`](docs/PROVIDER-STATUS.md).

## Layout

```
providers/
  <id>/
    catalog.ts   categories / genres shown in the app   (required)
    posts.ts     listing + search scraping              (required)
    meta.ts      detail scraping                        (required)
    stream.ts    playback resolution (.mp4 / .m3u8)      (required)
    episodes.ts  dynamic episode list                   (optional)
    settings.ts  user settings schema                   (optional)
    common.ts    shared helpers, inlined at build time
  wpRest.ts      shared WordPress/HTML helpers (build-time inlined)
  sitePlayback.ts shared stream helpers (build-time inlined)
dist/
  <id>/*.js      build output consumed by the app
assets/logos/*.svg   provider logos (absolute URLs in the manifest)
.github/         CI workflow and validation scripts
tests/           offline unit tests
manifest.json    provider registry (value + version match the build stamp)
```

jsDelivr can serve cached `@main` assets after an update. When a logo changes,
give it a new filename (for example, `foo-mark.svg`) and update the manifest
so the app requests the new artwork.

## Manifest and the version stamp

`manifest.json` is the source of truth for provider IDs and versions. The build
stamps every emitted module with:

```
// @vega-provider <value>
// @vega-version <version>
```

`value` must equal the provider folder name and `version` must equal the
manifest `version` exactly, or the app throws `ProviderVersionMismatchError`.
`npm run build` fails loudly if a provider folder has no manifest entry, which
is why every folder has exactly one entry.

## Build

Regenerate `dist/` on a machine with Node.js 20+:

```bash
npm install
npm run build        # minified, production
npm run build:dev    # readable, no minification
npm run typecheck    # tsc --noEmit
npm run lint         # sandbox-safety lint for provider sources
npm run check:manifest
npm run check:assets
npm run check:dist   # after a build
```

## Test

```bash
npm run test:unit                       # offline unit tests, no network
npm run test:provider -- anikoto getPosts
npm test -- anikoto                      # end-to-end against the live site
```

`npm run test:unit` replays hand-trimmed HTML/JSON fixtures through a stubbed
`axios.get`. It validates listing URL shapes, card parsing, episode association,
server-chain resolution, the fail-closed contract (no context ⇒ `[]`), the
`dist/` file/exports contract, the version stamp, the manifest rules and the
logo assets. End-to-end tests hit the real sites and need network access.

CI runs the same suite through `.github/scripts/run-tests.js`, which globs
`tests/*.test.js`; a new test file is picked up automatically.

## Release

The CI workflow builds, validates, tests and packages on every push. It commits
the rebuilt `dist/` back to `main` and uploads `MY-VEGA-PROVIDER-v3.0.1.zip` as a
build artifact. The archive layout is the shape `ExtensionManager` fetches from a
provider source: `manifest.json` at the root and `dist/<value>/<module>.js` per
provider. A `main` push (or manual dispatch) additionally publishes the release
named by `.github/release-notes-v3.0.1.md`.

### Latest verified CI run

| Field | Value |
| --- | --- |
| Workflow | `Build, validate and package providers` (`.github/workflows/build.yml`) |
| Run | [#124](https://github.com/thesynixpro/my-vega-provider/actions/runs/47020271529) |
| Commit | `0ea9a5f` |
| Result | **success** — all 16 steps green, including archive packaging and release publish |
| Steps | install, typecheck, lint, manifest, build, dist, assets, tests, archive, artifact, release |

Run #106 on this branch had failed at typecheck because the three disabled stubs declared a `Promise<...>` return type on non-`async` functions; that is fixed and the disabled-provider contract tests were added. Per-provider verification states and limitations are in [`docs/PROVIDER-STATUS.md`](docs/PROVIDER-STATUS.md).

## Legal and content notice

This pack contains scrapers for third-party websites, including adult sites.
Use it only where such content is legal and only for personal use. Respect each
site's terms of service, robots directives and copyright. The maintainers do not
host or redistribute any media. Providers never bypass DRM, authentication,
CAPTCHA, paywalls, shorteners or ad gates.
