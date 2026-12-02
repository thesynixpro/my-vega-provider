# Vega Provider v2.0.0 — Website Edition

## What is actually implemented
- AniList provider: live public GraphQL anime catalog, trending/popular/airing/upcoming lists, genre browsing, search, and title metadata.
- Local SVG logo asset for every manifest entry; manifest icons no longer rely on Google Favicon URLs.
- YouTube-channel providers are disabled because this edition is intended for website providers.
- Crunchyroll, CineFreak and ToonStream remain disabled; no subscription bypass or unverified stream resolver is included.

## Important playback boundary
AniList is a metadata/catalog source, not a video host. It cannot provide season episode streams or MP4/HLS URLs. This release does not claim that AniKoto, AnimePahe, HiAnime or Gogoanime are working providers. HiAnime's former service was reported shut down in March 2026; similarly named replacement domains are not assumed authentic. Website launchers and unsupported scraping adapters were not fabricated. A provider must be integrated against a verified, permitted source and tested in Vega before being enabled.

## Logo note
The included SVG marks are locally generated generic provider badges/monograms, not official trademark artwork. Replace them with official brand assets only where authorized.

## Build
Run `npm install`, then `npm run build` and `npm test` in the repository environment. This archive includes source updates; compiled `dist` output was not regenerated in this environment because project build dependencies are not installed.
