## MY VEGA PROVIDER v3.0.1

Installable Vega provider pack. The archive holds `manifest.json` at its root plus
`dist/<provider>/<module>.js` bundles: the layout `ExtensionManager` fetches from
a provider source.

### Fixed: missing entries in Vega's provider list

Enabled the seven implemented adapters XNXX, XVideos, Eporner, Pornhub, Hanime,
HentaiHeaven and CosXplay. They were marked `disabled: true`, which hides them
from Vega's provider list. The manifest now has 13 enabled providers; only the
three unimplemented placeholders remain disabled. Refresh the provider source
after the updated manifest is published. Manifest regression tests now cover
the full implemented list instead of merely requiring one enabled entry.

### Added: anime providers

| Provider | Kind | Approach |
| --- | --- | --- |
| HindiAnime | Hindi-dubbed anime catalogue | The site's own public JSON endpoint (`/api/catalog.json`, with `movies` and `series` arrays). Metadata only; item links point at a third-party host this adapter never follows and the streamtape shortener it exposes is never resolved. |
| HindiDubAnime | Hindi-dubbed anime | WordPress `kiranime` markup scraped server-side: catalogue, search, details and the inline episode list. |
| AnimixStream | Hindi-dub anime streaming | Fully server-rendered site: catalogue, search, details and the episode grid are scraped. Only a plainly exposed MP4/HLS URL is played. |
| AnimaHD | Multi-audio anime | Public WordPress REST API for catalogue and search; details and the per-season episode rows are read from the post page. Metadata only. |
| Hindi Anime | Hindi/Tamil/Telugu-dubbed anime (Next.js App Router) | Server-rendered listings (`/latest`, `/popular`, `/movies`, `/genre/<slug>`) and detail page; search reads `sitemap.xml` because the site's own `/search` is client-rendered. Episode links come from the detail page. |

Each ships with its own settings schema and a distinct SVG logo under
`assets/providers/`.

### Removed: four providers

CineFreak (`cinefreak`), ToonStream (`toonstream`), AniList (`anilist`) and
Anime-Planet (`animeplanet`) are deleted from `providers/`, `dist/`,
`assets/providers/`, `manifest.json`, the docs and their tests.

### Added: Hindi Anime (now enabled)

Hindi Anime (`hindi-anime.com`) is a Next.js App Router site. Its listing routes
(`/latest`, `/popular`, `/movies`, `/genre/<slug>`) and its `/anime/<slug>` detail
page are **server-rendered**, so the catalogue, details and the episode list are
read straight from the HTML response — earlier releases shipped this disabled on
the assumption that the whole site was client-rendered, which the listing and
detail routes disprove. The site's own `/search` page *is* client-rendered, so
`getSearchPosts` reads the site's `sitemap.xml` instead. Episode pages pull their
media from a separate cloud host (`cloud.hindi-anime.com`) with no plain MP4/HLS
URL in the served HTML, so `getStream` returns `[]` and the source page opens
through the Info screen's **Web** action.

### Added: two disabled stubs (honest, not faked)

| Provider | Why disabled |
| --- | --- |
| HentaiCinema (`hentaicinema.com`) | Unimplemented placeholder; returns no catalogue, search results or streams. |
| The OG Pirate Bot (`theogpiratebot.online`) | Client-only React/Vite SPA; its documented `/api/*` routes return the app shell rather than data. |

These adapters return no data and are surfaced only so the intent is documented;
they carry a `note` and `disabled: true` in the manifest.

### Fixed: the non-playable "webview" stream type

Several adapters used to return a `type: "webview"` stream entry. Vega hands every
`getStream()` link to Media3/ExoPlayer, which cannot open a non-media URL and
fails with `ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED` (Media3 3003). Providers no
longer emit that pseudo-type: when a site exposes no plain media URL they return
an empty stream list, which renders Vega's normal "No Streams Available" state,
and the source page remains reachable through the Info screen's **Web** action
(`Info.webUrl`). Affected: the shared `webViewFallback` helper and AniKoto. The
existing adult adapters and their stream tests are unchanged; their non-media
fallbacks remain a playback limitation after the provider visibility fix.

### Fixed: live-site markup drift (catalogue + episodes)

The four reported provider self-test failures were traced to three live-site
changes and one false alarm:

- **HindiAnime** — the site replaced `/api/series.json` with `/api/catalog.json`
  (`movies` and `series` arrays). The catalogue, listing and metadata modules now
  read the new endpoint; the old section keys (`latestEpisodes`, `topAiring`, …)
  are gone.
- **HindiDubAnime** — episode markup moved to the `kiranime` theme's
  `.swiper-episode-anime` slides (one `<a>` per episode under `/watch/…-episode-N/`).
  `getEpisodes` now parses those instead of the removed list selectors.
- **AnimaHD** — the post page renders per-season episode rows as
  `a.app-ep-row-item` with `.gdrive-ep-meta` labels. A new `episodes.ts` lists
  them, and `meta.ts` now exposes the episode link.
- **AnimixStream** — no code change: the live `/browse/*`, genre and `.card`
  markup are intact. A re-fetch showed no challenge, so no selector fix was
  warranted.

**Streams remains unverifiable within this project's rules.** All four providers
resolve playback through third-party players (jwplayer, an iframe/`abysscdn`
embed, a `streamtape` shortener, Google-Drive files) that expose no plain MP4/HLS
URL. Decoding those payloads is out of scope, so the app's self-test will still
stop at the *playback*/Streams stage for these providers even though catalog,
posts, metadata and episodes now pass.

### Enabled providers (13)

| Provider | Kind | Playback |
| --- | --- | --- |
| AniKoto | anime streaming | direct MP4/HLS where the site exposes it |
| HindiAnime | anime catalogue (JSON API) | none; source page via the Web action |
| HindiDubAnime | anime | none; source page via the Web action |
| AnimixStream | anime streaming | only where a plain MP4/HLS URL is exposed |
| AnimaHD | anime metadata (REST) | none by design |
| Hindi Anime | anime (Next.js, server-rendered listings/details) | none; source page via the Web action |
| XNXX | tube | existing stream resolver; live playback unverified |
| XVideos | tube | existing stream resolver; live playback unverified |
| Eporner | tube | existing stream resolver; live playback unverified |
| Pornhub | tube | existing stream resolver; live playback unverified |
| Hanime | hentai | existing stream resolver; live playback unverified |
| HentaiHeaven | hentai | existing stream resolver; live playback unverified |
| CosXplay | cosplay tube | existing stream resolver; live playback unverified |

### Verification status

- **Build and tests: verified.** CI (`.github/workflows/build.yml`) runs install,
  typecheck, lint, manifest validation, build, dist validation, asset validation,
  the unit/contract suite, archive packaging and archive verification.
- **Playback: not verified for any provider.** No stream was played end to end and
  no device test was performed. The four new providers return their streams from
  fixtures trimmed from real markup, not from a live end-to-end play.
- **Live-site integration: not verified in CI.** Provider unit tests replay
  fixtures trimmed from real markup; they do not hit the live sites.

See `docs/PROVIDER-STATUS.md` for the per-provider matrix.
