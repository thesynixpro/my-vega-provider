# CineFreak and ToonStream provider behavior

Provider version: 1.3.0

## Catalogue and episodes

- CineFreak parses the public article metadata and the per-episode `Watch` / quality links. Generic Watch labels are associated with their nearest `EPxx` / `Episode xx` row.
- ToonStream recognizes `/series/<slug>` pages and extracts episode links from `/episode/<slug>` anchors even when their visible label is only `View`. Latest-episode cards can be listed separately from series cards.

## Playback

Both providers first inspect public page markup for direct `.mp4` or `.m3u8` URLs. If a player only becomes available after the user interacts with the source site, the provider can open that page in Vega's user-controlled WebView. A passive monitor observes media URLs attached or requested by the page after the user operates its controls. It never clicks buttons, follows shorteners, solves ad gates, or automates protected flows.

A native Vega stream is returned only when a direct MP4/HLS URL is actually exposed. If the site uses a `blob:` player, protected iframe, DRM, or only offers a different download format such as MKV, a native MP4/HLS stream cannot be guaranteed and the provider falls back to the source page.

## Source-site access requirements

ToonStream may redirect episode URLs to its own 24-hour access page. Complete any access step shown by the source yourself; the provider may retain the resulting WebView cookies for later requests. The provider does not bypass the page's shortener, advertisements, or access controls.

CineFreak episode pages can show a JavaScript-driven `Prepare Stream` button and external `Watch` links. Open and operate those controls yourself. The provider can only pass a directly exposed MP4/HLS resource to Vega; it does not crawl or bypass third-party file hosts.

## Validation

The TypeScript source was syntax/type-checked with local ambient declarations. Build bundles are shipped in `dist/`. This environment did not have the project's npm dependencies installed, so the full npm build and live Android Vega playback could not be run here.
