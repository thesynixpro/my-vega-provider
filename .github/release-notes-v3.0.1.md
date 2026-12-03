## MY VEGA PROVIDER v3.0.1

Installable Vega provider pack. The archive holds `manifest.json` at its root plus
`dist/<provider>/<module>.js` bundles: the layout `ExtensionManager` fetches from
a provider source.

### Added: four anime providers

| Provider | Kind | Approach |
| --- | --- | --- |
| HindiAnime | Hindi-dubbed anime catalogue | The site's own public JSON endpoints (`/api/series.json`). Metadata only; item links point at a third-party host this adapter never follows and the streamtape shortener it exposes is never resolved. |
| HindiDubAnime | Hindi-dubbed anime | WordPress `kiranime` markup scraped server-side: catalogue, search, details and the inline episode list. |
| AnimixStream | Hindi-dub anime streaming | Fully server-rendered site: catalogue, search, details and the episode grid are scraped. Only a plainly exposed MP4/HLS URL is played. |
| AnimaHD | Multi-audio anime | Public WordPress REST API for catalogue and search; details read from the post. Metadata only. |

Each ships with its own settings schema and a distinct SVG logo under
`assets/providers/`.

### Added: three disabled stubs (honest, not faked)

| Provider | Why disabled |
| --- | --- |
| Hindi Anime (`hindi-anime.com`) | Client-rendered Next.js streaming shell; no server-rendered catalogue and no public API. |
| HentaiCinema (`hentaicinema.com`) | Adult site, out of scope for this anime-focused collection; matches the existing adult/tube entries. |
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
(`Info.webUrl`). Affected: the shared `webViewFallback` helper, AniKoto and
AniList. The disabled adult adapters and their tests are intentionally left
unchanged.

### Enabled providers (9)

| Provider | Kind | Playback |
| --- | --- | --- |
| AniKoto | anime streaming | direct MP4/HLS where the site exposes it |
| Anime-Planet | anime metadata | none by design |
| AniList | anime metadata (GraphQL) | none by design |
| CineFreak | movies / series | user-mediated WebView (Cloudflare gated) |
| ToonStream | anime / cartoons | user-mediated WebView (page-JS player) |
| HindiAnime | anime catalogue (JSON API) | none; source page via the Web action |
| HindiDubAnime | anime | none; source page via the Web action |
| AnimixStream | anime streaming | only where a plain MP4/HLS URL is exposed |
| AnimaHD | anime metadata (REST) | none by design |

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
