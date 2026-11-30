import { Stream, ProviderContext } from "../types";
import {
  BRAND,
  DEFAULT_RETRIES,
  DEFAULT_TIMEOUT_SECS,
  HTML_HEADERS,
  HtvSource,
  absUrl,
  htvHandshake,
  htvSlugFromUrl,
  htvStreamHeaders,
  readBoolSetting,
  readNumberSetting,
  requestHtml,
  resolveBaseUrl,
} from "./common";

// Hanime playback resolver.
//
// Since the 2026-11 rebuild the player resolves its playlist through a signed
// handshake (`POST auth.hanime.tv/api/v11/handshake`). We reproduce that public
// player request — no account, CAPTCHA or DRM is touched — and return the real
// HLS renditions. Only if the handshake yields nothing do we fall back to a
// single webview entry pointing at the original page (never a fabricated URL).

function htvQualityLabel(source: HtvSource): string {
  if (source.height > 0) return source.height + "p";
  return source.label || "auto";
}

function htvResolutionOf(source: HtvSource): number {
  if (source.height > 0) return source.height;
  const digits = String(source.label || "").replace(/[^0-9]/g, "");
  return digits ? parseInt(digits, 10) || 0 : 0;
}

function htvNormalizeResolutions(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  const out: number[] = [];
  for (let i = 0; i < value.length; i++) {
    const n = parseInt(String(value[i]).replace(/[^0-9]/g, ""), 10);
    if (Number.isFinite(n) && n > 0 && out.indexOf(n) === -1) out.push(n);
  }
  return out;
}

export const getStream = async function ({
  link,
  type,
  signal,
  providerContext,
  isDownload,
}: {
  link: string;
  type: string;
  signal?: AbortSignal;
  providerContext: ProviderContext;
  isDownload?: boolean;
}): Promise<Stream[]> {
  const pageUrl = String(link || "").trim();
  if (!/^https?:\/\//i.test(pageUrl)) {
    throw new Error(BRAND + " getStream requires an absolute video URL, received: " + pageUrl);
  }

  const override = await providerContext.kvStore.get<unknown>("baseUrlOverride");
  const baseUrl = resolveBaseUrl(override);
  const timeoutSecs = await readNumberSetting(
    providerContext,
    "requestTimeoutSecs",
    DEFAULT_TIMEOUT_SECS,
  );
  const retries = await readNumberSetting(providerContext, "retryAttempts", DEFAULT_RETRIES);
  const includeHls = await readBoolSetting(providerContext, "includeHls", true);
  const allowedResolutions = htvNormalizeResolutions(
    await providerContext.kvStore.get<unknown>("allowedResolutions"),
  );
  const preferredRaw = await providerContext.kvStore.get<unknown>("preferredQuality");
  const preferredQuality = typeof preferredRaw === "string" ? preferredRaw.trim() : "";
  const timeoutMs = Math.round(timeoutSecs) * 1000;

  const headers = htvStreamHeaders();
  let sources: HtvSource[] = [];

  // 1) Signed handshake — the authoritative free renditions.
  const slug = htvSlugFromUrl(pageUrl);
  if (slug) {
    try {
      const result = await htvHandshake(providerContext, slug, { timeoutMs, signal });
      sources = result.sources;
    } catch (e) {
      sources = [];
    }
  }

  // 2) Optional: some builds embed a signed m3u8 directly in the page markup.
  if (!sources.length && includeHls) {
    try {
      const html = await requestHtml(providerContext, pageUrl, {
        timeoutMs,
        retries: Math.round(retries),
        signal,
        headers: HTML_HEADERS,
      });
      const match = html.match(/https?:\/\/[^"'\s\\]+\.m3u8[^"'\s\\]*/i);
      if (match) {
        sources = [
          {
            src: match[0].replace(/\\u0026/gi, "&").replace(/\\\//g, "/"),
            label: "Adaptive",
            height: 0,
            width: 0,
            kind: "normal",
          },
        ];
      }
    } catch (e) {
      sources = [];
    }
  }

  // Filter by the user's allowed resolutions, but never drop everything.
  let chosen = sources;
  if (allowedResolutions.length) {
    const filtered = sources.filter(function (s) {
      const h = htvResolutionOf(s);
      return h > 0 && allowedResolutions.indexOf(h) !== -1;
    });
    if (filtered.length) chosen = filtered;
  }

  // Best-first for streaming; lowest-first when the user wants a download.
  chosen = chosen.slice(0).sort(function (a, b) {
    const ha = htvResolutionOf(a);
    const hb = htvResolutionOf(b);
    return isDownload ? ha - hb : hb - ha;
  });

  // Honour an explicit preferred quality by floating it to the top.
  if (preferredQuality && preferredQuality !== "auto") {
    const want = parseInt(preferredQuality.replace(/[^0-9]/g, ""), 10);
    if (Number.isFinite(want) && want > 0) {
      const preferred = chosen.filter(function (s) {
        return htvResolutionOf(s) === want;
      });
      const rest = chosen.filter(function (s) {
        return htvResolutionOf(s) !== want;
      });
      chosen = preferred.concat(rest);
    }
  }

  const streams: Stream[] = [];
  if (includeHls) {
    for (let i = 0; i < chosen.length; i++) {
      const source = chosen[i];
      const resolved = absUrl(baseUrl, source.src);
      if (!/^https?:\/\//i.test(resolved)) continue;
      streams.push({
        server: BRAND + "-HLS",
        link: resolved,
        type: "m3u8",
        quality: htvQualityLabel(source),
        tag: source.label || undefined,
        headers: headers,
      });
    }
  }

  if (!streams.length) {
    streams.push({
      server: BRAND + "-Web",
      link: pageUrl,
      type: "webview",
      tag: isDownload ? "Open in browser to download" : "Open in browser",
    });
  }

  return streams;
};
