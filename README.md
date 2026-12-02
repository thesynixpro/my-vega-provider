# MY VEGA PROVIDER

Vega App provider pack — **v3.0.0**.

A collection of scraping providers for the [Vega App](https://github.com/vega-org/vega-app)
provider system. Providers are plain TypeScript modules that only use the
injected `providerContext` (`axios`, `cheerio`, `kvStore`); no third-party
packages, no Node built-ins, and no framework APIs beyond the interfaces in
`providers/types.ts`.

## What changed in v3.0.0

| Change | Detail |
| --- | --- |
| **All YouTube providers removed** | Muse Asia, Muse India, Ani-One Asia, Ani-One India, TMS Anime, GundamInfo and Toei Animation are deleted from `providers/`, `dist/`, `assets/providers/` and `manifest.json`, together with the shared `youtubeOfficial` helper. |
| **Provider discovery fixed** | Every functional entry was previously `"disabled": true`, and the Provider Manager filters those out (`available.filter(item => !item.disabled)`), so the list appeared empty. The working providers are now enabled; only the adult/tube set and the unrepairable Crunchyroll adapter stay disabled. |
| **Logos fixed** | Every `icon` was a relative path (`assets/providers/x.svg`), which is not a resolvable URI for `<Image uri>` / `<SvgUri uri>`, so nothing rendered. All icons are now absolute jsDelivr URLs pointing at a real file in `assets/providers/`. |
| **Stale `dist/` fixed** | `dist/anilist/` did not exist even though the only enabled entry was `anilist`, so installation 404'd. `dist/` is now rebuilt from `providers/` by CI and validated in the same run. |
| **New providers** | AniKoto (full scraper with direct MP4/HLS playback where the site exposes it) and Anime-Planet (metadata only, explicitly labelled). |
| **CineFreak and ToonStream repaired** | Both adapters were written against markup the live sites do not use. They now parse the real `.movie-card` / `article.post` listings, the real `ul#episode_by_temp` episode list, and CineFreak's inline `dataset` JSON. |
| **CI added** | `.github/workflows/build.yml` runs install → typecheck → lint → manifest validation → build → dist validation → asset validation → tests → ZIP packaging, and publishes the release on a `v*` tag. |

## Providers

| Provider | ID | Enabled | Kind | Playback |
| --- | --- | --- | --- | --- |
| AniKoto | `anikoto` | yes | anime streaming site | direct MP4/HLS via the site's own signed server chain |
| Anime-Planet | `animeplanet` | yes | anime metadata database | none by design (metadata reference only) |
| AniList | `anilist` | yes | anime metadata (GraphQL) | none by design (metadata reference only) |
| CineFreak | `cinefreak` | yes | movies / series / anime | user-mediated — player is Cloudflare-gated |
| ToonStream | `toonstream` | yes | anime / cartoons | user-mediated — player is built by page JS |
| XNXX | `xnxx` | disabled | tube | unchanged adapter |
| XVideos | `xvideos` | disabled | tube | unchanged adapter |
| Eporner | `eporner` | disabled | tube | unchanged adapter |
| Pornhub | `pornhub` | disabled | tube | unchanged adapter |
| Hanime | `hanime` | disabled | hentai | unchanged adapter |
| HentaiHeaven | `hentaiheaven` | disabled | hentai | unchanged adapter |
| CosXplay | `cosxplay` | disabled | cosplay tube | unchanged adapter |
| Crunchyroll | `crunchyroll` | disabled | licensed streaming | not implemented — DRM and login gated |

The previous “official anime” section of this README described the YouTube
channels that v3.0.0 removes; it has been deleted rather than left to mislead.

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
dist/
  <id>/*.js      build output consumed by the app
assets/providers/*.svg   provider logos (absolute URLs in the manifest)
.github/         CI workflow and validation scripts
tests/           offline unit tests
manifest.json    provider registry (value + version match the build stamp)
```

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

## Release

The CI workflow builds, validates, tests and packages on every push. It commits
the rebuilt `dist/` back to `main` and uploads `MY-VEGA-PROVIDER-v3.0.0.zip` as a
build artifact. The archive layout is the shape `ExtensionManager` fetches from a
provider source: `manifest.json` at the root and `dist/<value>/<module>.js` per
provider. Pushing a `v3.0.0` tag additionally attaches the archive to the GitHub
release.

### Latest verified CI run

| Field | Value |
| --- | --- |
| Workflow | `Build, validate and package providers` (`.github/workflows/build.yml`) |
| Run | [#46925963044](https://github.com/thesynixpro/my-vega-provider/actions/runs/46925963044) |
| Commit | `a74ba2f` |
| Result | **success** in 33 s |
| Steps | install, typecheck, lint, manifest, build, dist, assets, tests, archive, artifact |

All steps passed. The only annotation was the Node 20 deprecation notice for the
pinned action versions; it does not affect the build.

## Legal and content notice

This pack contains scrapers for third-party websites, including adult sites.
Use it only where such content is legal and only for personal use. Respect each
site's terms of service, robots directives and copyright. The maintainers do not
host or redistribute any media. Providers never bypass DRM, authentication,
CAPTCHA, paywalls, shorteners or ad gates.
