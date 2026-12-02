# Vega Official Anime Provider Collection v1.4.0

This package adds official-channel discovery adapters for Muse Asia, Muse India, Ani-One Asia, Ani-One India, Anime! on TMS Official Channel, GUNDAM CHANNEL INTL and Toei Animation Official.

## Playback and language behavior
- Official YouTube uploads are opened in YouTube's own WebView/player. They are not converted into direct MP4/HLS URLs.
- Hindi, English, Japanese, Dub and Subtitle labels are inferred only from explicit wording in the publisher's video title. Absence of a label means unknown, not unavailable.
- YouTube RSS exposes recent uploads only; this is not a complete title/season catalogue and does not guarantee full episodes.
- Region restrictions, rights windows, captions and audio tracks are controlled by the rights holder/YouTube.
- CineFreak, ToonStream and the Crunchyroll placeholder are disabled because this repository does not currently contain a verified, working catalogue-to-episode adapter for them.

## Build
Run `npm install`, then `npm run build`. Commit the generated `dist/` folder and `manifest.json` together with `providers/`.
