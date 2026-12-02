# CineFreak and ToonStream provider behavior

Both providers now scrape first-party catalogue pages and search results, parse item metadata, and expose first-party episode pages where the page structure provides them.

Native playback is intentionally limited to direct, non-DRM MP4/HLS media URLs that are explicitly exposed in a page's video/source metadata or supplied as a direct URL. An ordinary article or episode page is not itself a stream. The providers do not crawl third-party iframe hosts, resolve external file-host pages, pass ad shorteners, automate daily ad gates, defeat CAPTCHA/anti-bot challenges, bypass DRM, or invent stream URLs.

The current CineFreak article format lists Watch links on third-party host domains. ToonStream also indexes third-party services and has a user-facing shortener/ad-gate flow. Those destinations are not fetched or bypassed by these provider scripts. If the first-party page does not expose an openly playable MP4/HLS source, Vega will show the metadata but no native stream will be returned.

The app's native player receives `.mp4` sources as `type: "mp4"` and `.m3u8` sources as `type: "m3u8"`. URL query strings are preserved. Page requests use the provider's injected Axios instance and common headers.

Provider versions are `1.2.0` in `manifest.json` and the generated `dist/<provider>/` bundle headers.
