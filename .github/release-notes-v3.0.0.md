## MY VEGA PROVIDER v3.0.0

Installable Vega provider pack. The archive holds `manifest.json` at its root plus
`dist/<provider>/<module>.js` bundles: the layout `ExtensionManager` fetches from
a provider source.

### Removed: all YouTube-channel providers

Muse Asia, Muse India, Ani-One Asia, Ani-One India, TMS Anime, GundamInfo and
Toei Animation. Removed from source, `dist/`, the manifest, handlers, logos and
dependencies.

### Enabled providers (5)

| Provider | Kind | Playback |
| --- | --- | --- |
| AniKoto | anime streaming | direct MP4/HLS where the site exposes it |
| Anime-Planet | anime metadata | none by design |
| AniList | anime metadata (GraphQL) | none by design |
| CineFreak | movies / series | user-mediated WebView (Cloudflare gated) |
| ToonStream | anime / cartoons | user-mediated WebView (page-JS player) |

### Repaired

- **CineFreak** and **ToonStream** rewritten against the markup the live sites
  actually serve; both previously targeted selectors that no longer exist.
- `dist/` was stale and missing four enabled providers. It is now built,
  validated and committed by CI.
- Manifest provider discovery, logo URLs and the version stamp fixed.
- Source defects fixed in Pornhub (missing import), Hanime (typed-array
  narrowing) and AniList (a helper shadowing `fetch`).

### Disabled

- **Crunchyroll**: DRM and login gated. Not implemented rather than faked, and
  documented as such.
- **XNXX, XVideos, Eporner, Pornhub, Hanime, HentaiHeaven, CosXplay**: adult/tube
  providers whose adapters and tests are preserved, disabled by default.

### Priority anime sites not integrated

Each was checked first; none were added as fake entries. AnimePahe (session token
plus encrypted player), Gogoanime (domain seized, mirrors unverified), HiAnime,
AnimeKai and Miruro (encrypted/obfuscated player payloads with no public
contract). AniKoto was the one priority site with a server-rendered catalogue and
a public AJAX contract; Anime-Planet was added as metadata-only because it
genuinely has no playable streams.

### Verification status

- **Build and tests: verified.** CI (`.github/workflows/build.yml`) runs install,
  typecheck, lint, manifest validation, build, dist validation, asset validation,
  the unit/contract suite, archive packaging and archive verification.
- **Playback: not verified for any provider.** No stream was played end to end.
- **Device test: not performed.** No APK was built, installed or run.
- **Live-site integration: not verified in CI.** Provider unit tests replay
  fixtures trimmed from real markup; they do not hit the live sites.

See `docs/PROVIDER-STATUS.md` for the per-provider matrix.
