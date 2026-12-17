import type { ProviderContext, Stream, TextTracks } from "./types";

/**
 * Shared extractor for the MegaPlay player family.
 *
 * Several anime sites (AnimeSalt, AniKoto mirrors, vidtube.site) embed the same
 * player: the iframe exposes a numeric `data-id`, and `stream/getSources`
 * answers with an AES-256-CBC `enc` payload that holds the real HLS/MP4 file.
 *
 * The sandbox has no `crypto.subtle`, so the decryption is implemented locally;
 * no third-party library is imported.
 */

/** Defaults published by MegaPlay's `e1-player` bundle. Re-read on every call. */
const DEFAULT_SOURCE_KEY = "i?LMTAx0Q6,:}50U";
const DEFAULT_SOURCE_IV = "W0;27ToaUpl_P%'c";

const MEGAPLAY_HOSTS = ["megaplay.buzz", "vidtube.site", "megaplay.cc", "megaplay.live"];

export interface MegaPlayResult {
  /** Plain HLS/MP4 URL. */
  file: string;
  /** "1080" / "720" / … when the master playlist could be read. */
  quality: string;
  /** Subtitle tracks published alongside the source. */
  subtitles: TextTracks;
  /** Origin that the CDN expects in the Referer header. */
  referer: string;
  embedUrl: string;
}

export function isMegaPlayUrl(value: string): boolean {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return MEGAPLAY_HOSTS.some((known) => host === known || host.endsWith("." + known));
  } catch (_error) {
    return false;
  }
}

// ---------------------------------------------------------------------------
// AES-256-CBC (pure JS)
// ---------------------------------------------------------------------------

const AES_SBOX = [
  0x63, 0x7c, 0x77, 0x7b, 0xf2, 0x6b, 0x6f, 0xc5, 0x30, 0x01, 0x67, 0x2b, 0xfe, 0xd7, 0xab, 0x76,
  0xca, 0x82, 0xc9, 0x7d, 0xfa, 0x59, 0x47, 0xf0, 0xad, 0xd4, 0xa2, 0xaf, 0x9c, 0xa4, 0x72, 0xc0,
  0xb7, 0xfd, 0x93, 0x26, 0x36, 0x3f, 0xf7, 0xcc, 0x34, 0xa5, 0xe5, 0xf1, 0x71, 0xd8, 0x31, 0x15,
  0x04, 0xc7, 0x23, 0xc3, 0x18, 0x96, 0x05, 0x9a, 0x07, 0x12, 0x80, 0xe2, 0xeb, 0x27, 0xb2, 0x75,
  0x09, 0x83, 0x2c, 0x1a, 0x1b, 0x6e, 0x5a, 0xa0, 0x52, 0x3b, 0xd6, 0xb3, 0x29, 0xe3, 0x2f, 0x84,
  0x53, 0xd1, 0x00, 0xed, 0x20, 0xfc, 0xb1, 0x5b, 0x6a, 0xcb, 0xbe, 0x39, 0x4a, 0x4c, 0x58, 0xcf,
  0xd0, 0xef, 0xaa, 0xfb, 0x43, 0x4d, 0x33, 0x85, 0x45, 0xf9, 0x02, 0x7f, 0x50, 0x3c, 0x9f, 0xa8,
  0x51, 0xa3, 0x40, 0x8f, 0x92, 0x9d, 0x38, 0xf5, 0xbc, 0xb6, 0xda, 0x21, 0x10, 0xff, 0xf3, 0xd2,
  0xcd, 0x0c, 0x13, 0xec, 0x5f, 0x97, 0x44, 0x17, 0xc4, 0xa7, 0x7e, 0x3d, 0x64, 0x5d, 0x19, 0x73,
  0x60, 0x81, 0x4f, 0xdc, 0x22, 0x2a, 0x90, 0x88, 0x46, 0xee, 0xb8, 0x14, 0xde, 0x5e, 0x0b, 0xdb,
  0xe0, 0x32, 0x3a, 0x0a, 0x49, 0x06, 0x24, 0x5c, 0xc2, 0xd3, 0xac, 0x62, 0x91, 0x95, 0xe4, 0x79,
  0xe7, 0xc8, 0x37, 0x6d, 0x8d, 0xd5, 0x4e, 0xa9, 0x6c, 0x56, 0xf4, 0xea, 0x65, 0x7a, 0xae, 0x08,
  0xba, 0x78, 0x25, 0x2e, 0x1c, 0xa6, 0xb4, 0xc6, 0xe8, 0xdd, 0x74, 0x1f, 0x4b, 0xbd, 0x8b, 0x8a,
  0x70, 0x3e, 0xb5, 0x66, 0x48, 0x03, 0xf6, 0x0e, 0x61, 0x35, 0x57, 0xb9, 0x86, 0xc1, 0x1d, 0x9e,
  0xe1, 0xf8, 0x98, 0x11, 0x69, 0xd9, 0x8e, 0x94, 0x9b, 0x1e, 0x87, 0xe9, 0xce, 0x55, 0x28, 0xdf,
  0x8c, 0xa1, 0x89, 0x0d, 0xbf, 0xe6, 0x42, 0x68, 0x41, 0x99, 0x2d, 0x0f, 0xb0, 0x54, 0xbb, 0x16,
];

const AES_INV_SBOX: number[] = (() => {
  const inverse: number[] = new Array(256).fill(0);
  for (let i = 0; i < 256; i += 1) inverse[AES_SBOX[i]] = i;
  return inverse;
})();

const AES_RCON = [0, 1, 2, 4, 8, 16, 32, 64, 128, 27, 54, 108, 216, 171, 77];

function aesMul(left: number, right: number): number {
  let product = 0;
  let a = left;
  let b = right;
  for (let i = 0; i < 8; i += 1) {
    if (b & 1) product ^= a;
    const high = a & 0x80;
    a = (a << 1) & 0xff;
    if (high) a ^= 0x1b;
    b >>= 1;
  }
  return product;
}

function aesKeySchedule(key: number[]): number[][] {
  const nk = 8;
  const rounds = 14;
  const words: number[] = [];
  for (let i = 0; i < nk; i += 1) {
    words[i] = (key[4 * i] << 24) | (key[4 * i + 1] << 16) | (key[4 * i + 2] << 8) | key[4 * i + 3];
  }
  for (let i = nk; i < 4 * (rounds + 1); i += 1) {
    let temp = words[i - 1];
    if (i % nk === 0) {
      temp = ((temp << 8) | (temp >>> 24)) >>> 0;
      temp =
        ((AES_SBOX[temp >>> 24] << 24) |
          (AES_SBOX[(temp >>> 16) & 255] << 16) |
          (AES_SBOX[(temp >>> 8) & 255] << 8) |
          AES_SBOX[temp & 255]) >>>
        0;
      temp = (temp ^ (AES_RCON[i / nk] << 24)) >>> 0;
    } else if (i % nk === 4) {
      temp =
        ((AES_SBOX[temp >>> 24] << 24) |
          (AES_SBOX[(temp >>> 16) & 255] << 16) |
          (AES_SBOX[(temp >>> 8) & 255] << 8) |
          AES_SBOX[temp & 255]) >>>
        0;
    }
    words[i] = (words[i - nk] ^ temp) >>> 0;
  }
  const roundKeys: number[][] = [];
  for (let round = 0; round <= rounds; round += 1) {
    const bytes: number[] = [];
    for (let column = 0; column < 4; column += 1) {
      const word = words[round * 4 + column];
      bytes.push((word >>> 24) & 255, (word >>> 16) & 255, (word >>> 8) & 255, word & 255);
    }
    roundKeys.push(bytes);
  }
  return roundKeys;
}

function aesAddRoundKey(state: number[], roundKey: number[]): void {
  for (let i = 0; i < 16; i += 1) state[i] ^= roundKey[i];
}

function aesInvShiftRows(state: number[]): void {
  const copy = state.slice();
  for (let row = 1; row < 4; row += 1) {
    for (let column = 0; column < 4; column += 1) {
      state[row + 4 * ((column + row) % 4)] = copy[row + 4 * column];
    }
  }
}

function aesInvMixColumns(state: number[]): void {
  for (let column = 0; column < 4; column += 1) {
    const offset = 4 * column;
    const a0 = state[offset];
    const a1 = state[offset + 1];
    const a2 = state[offset + 2];
    const a3 = state[offset + 3];
    state[offset] = aesMul(a0, 14) ^ aesMul(a1, 11) ^ aesMul(a2, 13) ^ aesMul(a3, 9);
    state[offset + 1] = aesMul(a0, 9) ^ aesMul(a1, 14) ^ aesMul(a2, 11) ^ aesMul(a3, 13);
    state[offset + 2] = aesMul(a0, 13) ^ aesMul(a1, 9) ^ aesMul(a2, 14) ^ aesMul(a3, 11);
    state[offset + 3] = aesMul(a0, 11) ^ aesMul(a1, 13) ^ aesMul(a2, 9) ^ aesMul(a3, 14);
  }
}

function aesDecryptBlock(input: number[], roundKeys: number[][]): number[] {
  const state = input.slice();
  const rounds = roundKeys.length - 1;
  aesAddRoundKey(state, roundKeys[rounds]);
  for (let round = rounds - 1; round >= 1; round -= 1) {
    aesInvShiftRows(state);
    for (let i = 0; i < 16; i += 1) state[i] = AES_INV_SBOX[state[i]];
    aesAddRoundKey(state, roundKeys[round]);
    aesInvMixColumns(state);
  }
  aesInvShiftRows(state);
  for (let i = 0; i < 16; i += 1) state[i] = AES_INV_SBOX[state[i]];
  aesAddRoundKey(state, roundKeys[0]);
  return state;
}

function decodeBase64Url(value: string): number[] {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const text = String(value || "").replace(/-/g, "+").replace(/_/g, "/");
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (let i = 0; i < text.length; i += 1) {
    const char = text.charAt(i);
    if (char === "=") break;
    const index = alphabet.indexOf(char);
    if (index < 0) continue;
    buffer = (buffer << 6) | index;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 255);
    }
  }
  return bytes;
}

function padKeyBytes(value: string, length: number): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < value.length; i += 1) bytes.push(value.charCodeAt(i) & 255);
  while (bytes.length < length) bytes.push(0);
  return bytes.slice(0, length);
}

function utf8FromBytes(bytes: number[]): string {
  let text = "";
  for (let i = 0; i < bytes.length; ) {
    const first = bytes[i];
    if (first < 0x80) {
      text += String.fromCharCode(first);
      i += 1;
    } else if (first < 0xe0) {
      text += String.fromCharCode(((first & 31) << 6) | (bytes[i + 1] & 63));
      i += 2;
    } else if (first < 0xf0) {
      text += String.fromCharCode(
        ((first & 15) << 12) | ((bytes[i + 1] & 63) << 6) | (bytes[i + 2] & 63),
      );
      i += 3;
    } else {
      const codePoint =
        ((first & 7) << 18) |
        ((bytes[i + 1] & 63) << 12) |
        ((bytes[i + 2] & 63) << 6) |
        (bytes[i + 3] & 63);
      text += String.fromCodePoint(codePoint);
      i += 4;
    }
  }
  return text;
}

/** Decrypts the base64url AES-256-CBC payload that `getSources` returns. */
export function decryptSourcePayload(value: string, keyText: string, ivText: string): string {
  const data = decodeBase64Url(value);
  if (!data.length || data.length % 16 !== 0) return "";
  const roundKeys = aesKeySchedule(padKeyBytes(keyText, 32));
  let previous = padKeyBytes(ivText, 16);
  const plain: number[] = [];
  for (let offset = 0; offset < data.length; offset += 16) {
    const block = data.slice(offset, offset + 16);
    const decrypted = aesDecryptBlock(block, roundKeys);
    for (let i = 0; i < 16; i += 1) plain.push(decrypted[i] ^ previous[i]);
    previous = block;
  }
  const padding = plain.length ? plain[plain.length - 1] : 0;
  if (padding > 0 && padding <= 16) plain.length = plain.length - padding;
  return utf8FromBytes(plain);
}

// ---------------------------------------------------------------------------
// Player resolution
// ---------------------------------------------------------------------------

/** Per-run cache: the same embed is often offered by several server buttons. */
const sourceCache: Record<string, MegaPlayResult | null> = {};
let cacheEntries = 0;

function originOf(value: string): string {
  try {
    return new URL(value).origin + "/";
  } catch (_error) {
    return "";
  }
}

async function getText(
  url: string,
  referer: string,
  context: ProviderContext,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<string> {
  const response = await context.axios.get(url, {
    headers: {
      ...(context.commonHeaders || {}),
      Accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
      Referer: referer,
    },
    timeout: timeoutMs,
    signal,
  });
  return typeof response.data === "string" ? response.data : String(response.data || "");
}

async function getJson(
  url: string,
  referer: string,
  context: ProviderContext,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<any | null> {
  try {
    const response = await context.axios.get(url, {
      headers: {
        ...(context.commonHeaders || {}),
        Accept: "application/json, text/javascript, */*; q=0.01",
        "X-Requested-With": "XMLHttpRequest",
        Referer: referer,
      },
      timeout: timeoutMs,
      signal,
    });
    const payload = response.data;
    return typeof payload === "string" ? JSON.parse(payload) : payload;
  } catch (_error) {
    return null;
  }
}

/** The player's own `SOURCE_ENC_KEY` / `SOURCE_ENC_IV`, with published defaults. */
async function sourceKeys(
  embedHtml: string,
  embedUrl: string,
  context: ProviderContext,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<{ key: string; iv: string }> {
  const fallback = { key: DEFAULT_SOURCE_KEY, iv: DEFAULT_SOURCE_IV };
  const scripts = String(embedHtml).match(/<script[^>]+src=["']([^"']+)["']/gi) || [];
  for (let index = 0; index < scripts.length; index += 1) {
    const src = (scripts[index].match(/src=["']([^"']+)["']/i) || [])[1] || "";
    if (!/e1-player|player/i.test(src) || /hls|jquery/i.test(src)) continue;
    let scriptUrl = "";
    try {
      scriptUrl = new URL(src, embedUrl).toString();
    } catch (_error) {
      continue;
    }
    try {
      const body = await getText(scriptUrl, embedUrl, context, timeoutMs, signal);
      // The published key and IV contain quotes, commas and apostrophes, so the
      // closing quote is matched with a backreference instead of a character
      // class that would stop at the first quote.
      const match =
        body.match(/SOURCE_ENC_KEY\s*=\s*(["'])([\s\S]*?)\1\s*,\s*SOURCE_ENC_IV\s*=\s*(["'])([\s\S]*?)\3/i) ||
        body.match(
          /SOURCE_ENC_KEY\s*=\s*(["'])([\s\S]*?)\1[\s\S]{0,200}?SOURCE_ENC_IV\s*=\s*(["'])([\s\S]*?)\3/i,
        );
      if (match) return { key: match[2], iv: match[4] };
    } catch (_error) {
      // A rotated or unreachable script falls through to the defaults.
    }
  }
  return fallback;
}

/** Highest declared height in an HLS master playlist. */
async function masterQuality(
  file: string,
  referer: string,
  context: ProviderContext,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<string> {
  if (!/\.m3u8(?:\?|$)/i.test(file)) return "";
  try {
    const manifest = await getText(file, referer, context, timeoutMs, signal);
    const heights: number[] = [];
    const pattern = /RESOLUTION\s*=\s*\d+x(\d+)/gi;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(manifest))) {
      const height = Number(match[1]);
      if (height >= 144 && height <= 2160) heights.push(height);
    }
    if (!heights.length) return "";
    heights.sort((left, right) => right - left);
    return String(heights[0]);
  } catch (_error) {
    return "";
  }
}

function subtitleTracks(tracks: any): TextTracks {
  const output: TextTracks = [];
  if (!Array.isArray(tracks)) return output;
  tracks.forEach((track: any) => {
    const file = typeof track === "string" ? track : track && track.file;
    if (!file || !/\.(?:vtt|srt|ass)(?:\?|$)/i.test(String(file))) return;
    const label = String((track && (track.label || track.language || track.kind)) || "Subtitle");
    output.push({
      title: label,
      language: label.toLowerCase().slice(0, 3),
      type: /\.srt(?:\?|$)/i.test(String(file)) ? "application/x-subrip" : "text/vtt",
      uri: String(file),
    });
  });
  return output;
}

/**
 * Resolve one MegaPlay-family embed to a plain stream.
 * Returns null when the payload cannot be decrypted or holds no media URL.
 */
export async function resolveMegaPlayStream(
  embedUrl: string,
  context: ProviderContext,
  options?: { timeoutMs?: number; signal?: AbortSignal },
): Promise<MegaPlayResult | null> {
  const timeoutMs = options && options.timeoutMs ? options.timeoutMs : 20000;
  const signal = options ? options.signal : undefined;
  if (!embedUrl) return null;
  if (Object.prototype.hasOwnProperty.call(sourceCache, embedUrl)) return sourceCache[embedUrl];

  const store = (value: MegaPlayResult | null) => {
    if (cacheEntries < 40) {
      sourceCache[embedUrl] = value;
      cacheEntries += 1;
    }
    return value;
  };

  let embedHtml = "";
  try {
    embedHtml = await getText(embedUrl, originOf(embedUrl), context, timeoutMs, signal);
  } catch (_error) {
    return store(null);
  }

  const playerId =
    (embedHtml.match(/id="megaplay-player"[^>]*data-id="([^"]+)"/i) || [])[1] ||
    (embedHtml.match(/data-id="([^"]+)"[^>]*id="megaplay-player"/i) || [])[1] ||
    (embedHtml.match(/(?:id|class)="[^"]*player[^"]*"[^>]*data-id="([^"]+)"/i) || [])[1] ||
    "";
  if (!playerId) return store(null);

  const inlineBase = (embedHtml.match(/base_url\s*[:=]\s*['"]([^'"]+)['"]/i) || [])[1] || "";
  const baseUrl = /^https?:\/\//i.test(inlineBase) ? inlineBase : originOf(embedUrl);
  if (!baseUrl) return store(null);

  let cdnParam = "";
  try {
    cdnParam = new URL(embedUrl).searchParams.get("s") || "";
  } catch (_error) {
    cdnParam = "";
  }

  const endpoint =
    baseUrl.replace(/\/+$/, "") +
    "/stream/getSources?id=" +
    encodeURIComponent(playerId) +
    "&platform=OTHER&st=other" +
    (cdnParam ? "&s=" + encodeURIComponent(cdnParam) : "");
  const payload = await getJson(endpoint, embedUrl, context, timeoutMs, signal);
  if (!payload) return store(null);

  let file = "";
  if (typeof payload.enc === "string" && payload.enc) {
    const keys = await sourceKeys(embedHtml, embedUrl, context, timeoutMs, signal);
    try {
      const decrypted = decryptSourcePayload(payload.enc, keys.key, keys.iv);
      const parsed = decrypted ? JSON.parse(decrypted) : null;
      if (parsed) {
        if (typeof parsed.file === "string") file = parsed.file;
        else if (Array.isArray(parsed.sources) && parsed.sources[0] && parsed.sources[0].file) {
          file = String(parsed.sources[0].file);
        }
      }
    } catch (_error) {
      file = "";
    }
  }
  if (!file && Array.isArray(payload.sources) && payload.sources.length) {
    file = String(payload.sources[0].file || "");
  }
  if (!file || !/^https?:\/\//i.test(file)) return store(null);

  const referer = originOf(embedUrl);
  const result: MegaPlayResult = {
    file,
    quality: await masterQuality(file, baseUrl, context, timeoutMs, signal),
    subtitles: subtitleTracks(payload.tracks),
    referer,
    embedUrl,
  };
  return store(result);
}

/** Shapes a resolved MegaPlay source into the app's Stream record. */
export function megaPlayStream(
  result: MegaPlayResult,
  server: string,
  tag?: string,
): Stream {
  const isHls = /\.m3u8(?:\?|$)/i.test(result.file);
  return {
    server,
    link: result.file,
    type: isHls ? "m3u8" : "mp4",
    quality: result.quality || undefined,
    tag: tag || (isHls ? "Adaptive HLS" : "Direct MP4"),
    subtitles: result.subtitles && result.subtitles.length ? result.subtitles : undefined,
    headers: {
      Referer: result.referer,
      Origin: result.referer.replace(/\/+$/, ""),
    },
  };
}