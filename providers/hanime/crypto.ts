// Dependency-free cryptography for the Hanime signed handshake.
//
// The Vega sandbox has no `crypto.subtle`, no `Buffer` and no npm modules, so
// the AES-256-GCM "htv-insecure" message scheme used by
// `auth.hanime.tv/api/v11/handshake` is implemented here in plain ES2015:
// SHA-256, AES-256 (FIPS-197), GCM (SP 800-38D), UTF-8 and base64url.
//
// Verified against official vectors (see tests/hanime-crypto.test.js):
// - SHA-256: empty, "abc", NIST two-block message
// - AES-128 / AES-256 FIPS-197 block vectors, NIST SP 800-38A ECB block
// - AES-GCM: AES-128 and AES-256 zero-key/two-block, empty message tag,
//   and the McGrew-Viega AES-256 case with 20-byte AAD
//
// Everything is synchronous and pure: no providerContext, no globals.

function heU8Copy(a: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length);
  for (let i = 0; i < a.length; i++) out[i] = a[i];
  return out;
}

function heRotr(x: number, n: number): number {
  return ((x >>> n) | (x << (32 - n))) >>> 0;
}

const HE_SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4,
  0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe,
  0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f,
  0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
  0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc,
  0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116,
  0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7,
  0xc67178f2,
];

// SHA-256 over raw bytes (FIPS 180-4).
export function heSha256Bytes(msg: Uint8Array): Uint8Array {
  const h = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab,
    0x5be0cd19,
  ];
  const len = msg.length;
  const padded = ((len + 9 + 63) >> 6) << 6;
  const m = new Uint8Array(padded);
  let i: number;
  let t: number;

  for (i = 0; i < len; i++) m[i] = msg[i];
  m[len] = 0x80;

  // 64-bit big-endian message length in bits.
  const hi = Math.floor(len / 536870912);
  const lo = (len * 8) >>> 0;
  m[padded - 8] = (hi >>> 24) & 255;
  m[padded - 7] = (hi >>> 16) & 255;
  m[padded - 6] = (hi >>> 8) & 255;
  m[padded - 5] = hi & 255;
  m[padded - 4] = (lo >>> 24) & 255;
  m[padded - 3] = (lo >>> 16) & 255;
  m[padded - 2] = (lo >>> 8) & 255;
  m[padded - 1] = lo & 255;

  const w = new Array(64);
  for (let off = 0; off < padded; off += 64) {
    for (t = 0; t < 16; t++) {
      w[t] =
        ((m[off + 4 * t] << 24) |
          (m[off + 4 * t + 1] << 16) |
          (m[off + 4 * t + 2] << 8) |
          m[off + 4 * t + 3]) |
        0;
    }
    for (t = 16; t < 64; t++) {
      const s0 = heRotr(w[t - 15], 7) ^ heRotr(w[t - 15], 18) ^ (w[t - 15] >>> 3);
      const s1 = heRotr(w[t - 2], 17) ^ heRotr(w[t - 2], 19) ^ (w[t - 2] >>> 10);
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
    }

    let a = h[0];
    let b = h[1];
    let c = h[2];
    let d = h[3];
    let e = h[4];
    let f = h[5];
    let g = h[6];
    let hh = h[7];
    for (t = 0; t < 64; t++) {
      const S1 = heRotr(e, 6) ^ heRotr(e, 11) ^ heRotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + HE_SHA256_K[t] + w[t]) | 0;
      const S0 = heRotr(a, 2) ^ heRotr(a, 13) ^ heRotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) | 0;
      hh = g;
      g = f;
      f = e;
      e = (d + t1) | 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) | 0;
    }
    h[0] = (h[0] + a) | 0;
    h[1] = (h[1] + b) | 0;
    h[2] = (h[2] + c) | 0;
    h[3] = (h[3] + d) | 0;
    h[4] = (h[4] + e) | 0;
    h[5] = (h[5] + f) | 0;
    h[6] = (h[6] + g) | 0;
    h[7] = (h[7] + hh) | 0;
  }

  const out = new Uint8Array(32);
  for (i = 0; i < 8; i++) {
    out[4 * i] = (h[i] >>> 24) & 255;
    out[4 * i + 1] = (h[i] >>> 16) & 255;
    out[4 * i + 2] = (h[i] >>> 8) & 255;
    out[4 * i + 3] = h[i] & 255;
  }
  return out;
}

const HE_SBOX = [
  0x63, 0x7c, 0x77, 0x7b, 0xf2, 0x6b, 0x6f, 0xc5, 0x30, 0x01, 0x67, 0x2b, 0xfe, 0xd7,
  0xab, 0x76, 0xca, 0x82, 0xc9, 0x7d, 0xfa, 0x59, 0x47, 0xf0, 0xad, 0xd4, 0xa2, 0xaf,
  0x9c, 0xa4, 0x72, 0xc0, 0xb7, 0xfd, 0x93, 0x26, 0x36, 0x3f, 0xf7, 0xcc, 0x34, 0xa5,
  0xe5, 0xf1, 0x71, 0xd8, 0x31, 0x15, 0x04, 0xc7, 0x23, 0xc3, 0x18, 0x96, 0x05, 0x9a,
  0x07, 0x12, 0x80, 0xe2, 0xeb, 0x27, 0xb2, 0x75, 0x09, 0x83, 0x2c, 0x1a, 0x1b, 0x6e,
  0x5a, 0xa0, 0x52, 0x3b, 0xd6, 0xb3, 0x29, 0xe3, 0x2f, 0x84, 0x53, 0xd1, 0x00, 0xed,
  0x20, 0xfc, 0xb1, 0x5b, 0x6a, 0xcb, 0xbe, 0x39, 0x4a, 0x4c, 0x58, 0xcf, 0xd0, 0xef,
  0xaa, 0xfb, 0x43, 0x4d, 0x33, 0x85, 0x45, 0xf9, 0x02, 0x7f, 0x50, 0x3c, 0x9f, 0xa8,
  0x51, 0xa3, 0x40, 0x8f, 0x92, 0x9d, 0x38, 0xf5, 0xbc, 0xb6, 0xda, 0x21, 0x10, 0xff,
  0xf3, 0xd2, 0xcd, 0x0c, 0x13, 0xec, 0x5f, 0x97, 0x44, 0x17, 0xc4, 0xa7, 0x7e, 0x3d,
  0x64, 0x5d, 0x19, 0x73, 0x60, 0x81, 0x4f, 0xdc, 0x22, 0x2a, 0x90, 0x88, 0x46, 0xee,
  0xb8, 0x14, 0xde, 0x5e, 0x0b, 0xdb, 0xe0, 0x32, 0x3a, 0x0a, 0x49, 0x06, 0x24, 0x5c,
  0xc2, 0xd3, 0xac, 0x62, 0x91, 0x95, 0xe4, 0x79, 0xe7, 0xc8, 0x37, 0x6d, 0x8d, 0xd5,
  0x4e, 0xa9, 0x6c, 0x56, 0xf4, 0xea, 0x65, 0x7a, 0xae, 0x08, 0xba, 0x78, 0x25, 0x2e,
  0x1c, 0xa6, 0xb4, 0xc6, 0xe8, 0xdd, 0x74, 0x1f, 0x4b, 0xbd, 0x8b, 0x8a, 0x70, 0x3e,
  0xb5, 0x66, 0x48, 0x03, 0xf6, 0x0e, 0x61, 0x35, 0x57, 0xb9, 0x86, 0xc1, 0x1d, 0x9e,
  0xe1, 0xf8, 0x98, 0x11, 0x69, 0xd9, 0x8e, 0x94, 0x9b, 0x1e, 0x87, 0xe9, 0xce, 0x55,
  0x28, 0xdf, 0x8c, 0xa1, 0x89, 0x0d, 0xbf, 0xe6, 0x42, 0x68, 0x41, 0x99, 0x2d, 0x0f,
  0xb0, 0x54, 0xbb, 0x16,
];

function heXtime(a: number, b: number): number {
  let p = 0;
  for (let i = 0; i < 8; i++) {
    if (b & 1) p ^= a;
    const hi = a & 0x80;
    a = (a << 1) & 0xff;
    if (hi) a ^= 0x1b;
    b >>= 1;
  }
  return p & 0xff;
}

interface HeAesKey {
  w: number[];
  rounds: number;
}

// AES key schedule (FIPS-197) for 128/192/256-bit keys.
function heAesKeySchedule(key: Uint8Array): HeAesKey {
  const nk = key.length >> 2;
  const nr = nk + 6;
  const total = 4 * (nr + 1);
  const w = new Array(total);
  let i: number;
  let j: number;

  for (i = 0; i < nk; i++) {
    w[i] =
      ((key[4 * i] << 24) | (key[4 * i + 1] << 16) | (key[4 * i + 2] << 8) | key[4 * i + 3]) |
      0;
  }
  let rcon = 1;
  for (j = nk; j < total; j++) {
    let t = w[j - 1];
    if (j % nk === 0) {
      t = ((t << 8) | (t >>> 24)) >>> 0;
      t =
        ((HE_SBOX[(t >>> 24) & 255] << 24) |
          (HE_SBOX[(t >>> 16) & 255] << 16) |
          (HE_SBOX[(t >>> 8) & 255] << 8) |
          HE_SBOX[t & 255]) >>>
        0;
      t = (t ^ (rcon << 24)) >>> 0;
      rcon = heXtime(rcon, 2);
    } else if (nk > 6 && j % nk === 4) {
      t =
        ((HE_SBOX[(t >>> 24) & 255] << 24) |
          (HE_SBOX[(t >>> 16) & 255] << 16) |
          (HE_SBOX[(t >>> 8) & 255] << 8) |
          HE_SBOX[t & 255]) >>>
        0;
    }
    w[j] = (w[j - nk] ^ t) >>> 0;
  }
  return { w: w, rounds: nr };
}

function heAesAddRoundKey(s: number[], w: number[], round: number): void {
  for (let c = 0; c < 4; c++) {
    const word = w[round * 4 + c];
    s[4 * c] ^= (word >>> 24) & 255;
    s[4 * c + 1] ^= (word >>> 16) & 255;
    s[4 * c + 2] ^= (word >>> 8) & 255;
    s[4 * c + 3] ^= word & 255;
  }
}

function heAesSubBytes(s: number[]): void {
  for (let i = 0; i < 16; i++) s[i] = HE_SBOX[s[i] & 255];
}

function heAesShiftRows(s: number[]): void {
  const t = s.slice(0);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) s[r + 4 * c] = t[r + 4 * ((c + r) % 4)];
  }
}

function heAesMixColumns(s: number[]): void {
  for (let c = 0; c < 4; c++) {
    const i0 = 4 * c;
    const a0 = s[i0];
    const a1 = s[i0 + 1];
    const a2 = s[i0 + 2];
    const a3 = s[i0 + 3];
    s[i0] = heXtime(a0, 2) ^ heXtime(a1, 3) ^ a2 ^ a3;
    s[i0 + 1] = a0 ^ heXtime(a1, 2) ^ heXtime(a2, 3) ^ a3;
    s[i0 + 2] = a0 ^ a1 ^ heXtime(a2, 2) ^ heXtime(a3, 3);
    s[i0 + 3] = heXtime(a0, 3) ^ a1 ^ a2 ^ heXtime(a3, 2);
  }
}

function heAesEncryptBlock(ks: HeAesKey, block: Uint8Array): Uint8Array {
  const s = new Array(16);
  const rounds = ks.rounds;
  const w = ks.w;
  let i: number;

  for (i = 0; i < 16; i++) s[i] = block[i];
  heAesAddRoundKey(s, w, 0);
  for (let r = 1; r < rounds; r++) {
    heAesSubBytes(s);
    heAesShiftRows(s);
    heAesMixColumns(s);
    heAesAddRoundKey(s, w, r);
  }
  heAesSubBytes(s);
  heAesShiftRows(s);
  heAesAddRoundKey(s, w, rounds);

  const out = new Uint8Array(16);
  for (i = 0; i < 16; i++) out[i] = s[i] & 255;
  return out;
}

// GF(2^128) multiplication for GHASH (SP 800-38D, R = 0xe1 << 120).
function heGf128Multiply(x: Uint8Array, y: Uint8Array): Uint8Array {
  const z = new Uint8Array(16);
  const v = heU8Copy(x);
  for (let i = 0; i < 128; i++) {
    if ((y[i >> 3] >> (7 - (i & 7))) & 1) {
      for (let j = 0; j < 16; j++) z[j] ^= v[j];
    }
    const lsb = v[15] & 1;
    for (let j = 15; j > 0; j--) v[j] = ((v[j] >>> 1) | ((v[j - 1] & 1) << 7)) & 255;
    v[0] = (v[0] >>> 1) & 255;
    if (lsb) v[0] ^= 0xe1;
  }
  return z;
}

function heGcmInc32(block: Uint8Array): void {
  for (let i = 15; i >= 12; i--) {
    block[i] = (block[i] + 1) & 255;
    if (block[i] !== 0) break;
  }
}

function heGhash(h: Uint8Array, aad: Uint8Array, ct: Uint8Array): Uint8Array {
  const padA = (16 - (aad.length % 16)) % 16;
  const padC = (16 - (ct.length % 16)) % 16;
  const buf = new Uint8Array(aad.length + padA + ct.length + padC + 16);
  let o = 0;
  let i: number;

  for (i = 0; i < aad.length; i++) buf[o++] = aad[i];
  o += padA;
  for (i = 0; i < ct.length; i++) buf[o++] = ct[i];
  o += padC;

  // Two 64-bit big-endian bit lengths: associated data, then ciphertext.
  const abitA = Math.floor(aad.length / 536870912);
  const abitB = (aad.length * 8) >>> 0;
  const cbitA = Math.floor(ct.length / 536870912);
  const cbitB = (ct.length * 8) >>> 0;
  buf[o++] = (abitA >>> 24) & 255;
  buf[o++] = (abitA >>> 16) & 255;
  buf[o++] = (abitA >>> 8) & 255;
  buf[o++] = abitA & 255;
  buf[o++] = (abitB >>> 24) & 255;
  buf[o++] = (abitB >>> 16) & 255;
  buf[o++] = (abitB >>> 8) & 255;
  buf[o++] = abitB & 255;
  buf[o++] = (cbitA >>> 24) & 255;
  buf[o++] = (cbitA >>> 16) & 255;
  buf[o++] = (cbitA >>> 8) & 255;
  buf[o++] = cbitA & 255;
  buf[o++] = (cbitB >>> 24) & 255;
  buf[o++] = (cbitB >>> 16) & 255;
  buf[o++] = (cbitB >>> 8) & 255;
  buf[o++] = cbitB & 255;

  let y: Uint8Array = new Uint8Array(16);
  for (let off = 0; off < buf.length; off += 16) {
    for (i = 0; i < 16; i++) y[i] ^= buf[off + i];
    y = heGf128Multiply(y, h);
  }
  return y;
}

// GCM counter-mode pass. J0 is the pre-counter block (iv || 0x00000001 for
// 96-bit IVs); encryption starts at inc32(J0) as required by SP 800-38D.
function heGcmCtr(
  ks: HeAesKey,
  j0: Uint8Array,
  data: Uint8Array,
): Uint8Array {
  const out = new Uint8Array(data.length);
  const counter = heU8Copy(j0);
  heGcmInc32(counter);
  for (let off = 0; off < data.length; off += 16) {
    const stream = heAesEncryptBlock(ks, counter);
    const n = Math.min(16, data.length - off);
    for (let j = 0; j < n; j++) out[off + j] = data[off + j] ^ stream[j];
    heGcmInc32(counter);
  }
  return out;
}

function heGcmJ0(iv: Uint8Array): Uint8Array {
  if (iv.length !== 12) throw new Error("htv handshake expects a 12-byte IV");
  const j0 = new Uint8Array(16);
  for (let i = 0; i < 12; i++) j0[i] = iv[i];
  j0[15] = 1;
  return j0;
}

function heGcmTag(
  ks: HeAesKey,
  h: Uint8Array,
  j0: Uint8Array,
  aad: Uint8Array,
  ct: Uint8Array,
): Uint8Array {
  const s = heGhash(h, aad, ct);
  const ek = heAesEncryptBlock(ks, j0);
  const tag = new Uint8Array(16);
  for (let i = 0; i < 16; i++) tag[i] = ek[i] ^ s[i];
  return tag;
}

export interface HeGcmResult {
  ct: Uint8Array;
  tag: Uint8Array;
}

// AES-GCM seal with a 128-bit tag.
export function heAesGcmSeal(
  key: Uint8Array,
  iv: Uint8Array,
  aad: Uint8Array,
  plaintext: Uint8Array,
): HeGcmResult {
  const ks = heAesKeySchedule(key);
  const h = heAesEncryptBlock(ks, new Uint8Array(16));
  const j0 = heGcmJ0(iv);
  const ct = heGcmCtr(ks, j0, plaintext);
  return { ct: ct, tag: heGcmTag(ks, h, j0, aad, ct) };
}

// AES-GCM open; throws when the tag does not authenticate.
export function heAesGcmOpen(
  key: Uint8Array,
  iv: Uint8Array,
  aad: Uint8Array,
  ciphertext: Uint8Array,
  tag: Uint8Array,
): Uint8Array {
  if (tag.length !== 16) throw new Error("htv handshake tag must be 16 bytes");
  const ks = heAesKeySchedule(key);
  const h = heAesEncryptBlock(ks, new Uint8Array(16));
  const j0 = heGcmJ0(iv);
  const expected = heGcmTag(ks, h, j0, aad, ciphertext);
  let diff = 0;
  for (let i = 0; i < 16; i++) diff |= expected[i] ^ tag[i];
  if (diff !== 0) throw new Error("htv handshake token failed its integrity check");
  return heGcmCtr(ks, j0, ciphertext);
}

export function heUtf8Encode(value: string): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < value.length; i++) {
    const c = value.charCodeAt(i);
    if (c < 0x80) {
      out.push(c);
    } else if (c < 0x800) {
      out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    } else if (c >= 0xd800 && c <= 0xdbff) {
      const c2 = value.charCodeAt(++i);
      const cp = 0x10000 + ((c & 0x3ff) << 10) + (c2 & 0x3ff);
      out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
    } else {
      out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
  }
  return new Uint8Array(out);
}

export function heUtf8Decode(bytes: Uint8Array): string {
  let out = "";
  let i = 0;
  while (i < bytes.length) {
    const b = bytes[i++];
    if (b < 0x80) {
      out += String.fromCharCode(b);
    } else if ((b & 0xe0) === 0xc0) {
      const b2 = bytes[i++];
      out += String.fromCharCode(((b & 0x1f) << 6) | (b2 & 0x3f));
    } else if ((b & 0xf0) === 0xe0) {
      const b2 = bytes[i++];
      const b3 = bytes[i++];
      out += String.fromCharCode(((b & 0x0f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f));
    } else {
      const b2 = bytes[i++];
      const b3 = bytes[i++];
      const b4 = bytes[i++];
      let cp = ((b & 7) << 18) | ((b2 & 0x3f) << 12) | ((b3 & 0x3f) << 6) | (b4 & 0x3f);
      cp -= 0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
    }
  }
  return out;
}

const HE_B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const HE_B64_LOOKUP: Record<string, number> = {};
for (let bi = 0; bi < 64; bi++) HE_B64_LOOKUP[HE_B64.charAt(bi)] = bi;

function heB64Encode(bytes: Uint8Array): string {
  let out = "";
  let i = 0;
  while (i < bytes.length) {
    const b0 = bytes[i++];
    const b1 = i < bytes.length ? bytes[i++] : -1;
    const b2 = i < bytes.length ? bytes[i++] : -1;
    out += HE_B64.charAt(b0 >> 2);
    out += HE_B64.charAt(((b0 & 3) << 4) | ((b1 < 0 ? 0 : b1) >> 4));
    out += b1 < 0 ? "" : HE_B64.charAt(((b1 & 15) << 2) | ((b2 < 0 ? 0 : b2) >> 6));
    out += b2 < 0 ? "" : HE_B64.charAt(b2 & 63);
  }
  return out;
}

// base64url without padding, as used by the handshake envelope.
export function heB64UrlEncode(bytes: Uint8Array): string {
  return heB64Encode(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// Accepts base64url and plain base64, with or without padding.
export function heB64UrlDecode(value: unknown): Uint8Array {
  const clean = String(value == null ? "" : value)
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .replace(/[^A-Za-z0-9+/]/g, "");
  const out: number[] = [];
  let i = 0;
  while (i < clean.length) {
    const c0 = HE_B64_LOOKUP[clean.charAt(i)] || 0;
    const c1 = i + 1 < clean.length ? HE_B64_LOOKUP[clean.charAt(i + 1)] || 0 : 0;
    const c2 = i + 2 < clean.length ? HE_B64_LOOKUP[clean.charAt(i + 2)] || 0 : 0;
    const c3 = i + 3 < clean.length ? HE_B64_LOOKUP[clean.charAt(i + 3)] || 0 : 0;
    out.push(((c0 << 2) | (c1 >> 4)) & 255);
    if (i + 2 < clean.length) out.push((((c1 & 15) << 4) | (c2 >> 2)) & 255);
    if (i + 3 < clean.length) out.push((((c2 & 3) << 6) | c3) & 255);
    i += 4;
  }
  return new Uint8Array(out);
}

export function heToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    const h = bytes[i].toString(16);
    out += h.length < 2 ? "0" + h : h;
  }
  return out;
}

export function heFromHex(value: unknown): Uint8Array {
  const hex = String(value == null ? "" : value);
  const out = new Uint8Array(hex.length >> 1);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}

export function heSha256Hex(value: unknown): string {
  return heToHex(heSha256Bytes(heUtf8Encode(String(value == null ? "" : value))));
}

// Fills 12 bytes from the sandbox RNG. `providerContext.Crypto` is the Vega
// expo-crypto shim; when it is unavailable we fall back to Math.random, which
// only affects IV uniqueness (the server does not verify IV entropy).
export async function heRandomBytes(
  providerContext: any,
  length: number,
): Promise<Uint8Array> {
  const cryptoShim = providerContext && (providerContext as any).Crypto;
  if (cryptoShim && typeof cryptoShim.getRandomBytesAsync === "function") {
    const raw = await cryptoShim.getRandomBytesAsync(length);
    const out = new Uint8Array(length);
    for (let i = 0; i < length; i++) out[i] = Number(raw && raw[i]) & 255;
    return out;
  }
  const out = new Uint8Array(length);
  for (let i = 0; i < length; i++) out[i] = Math.floor(Math.random() * 256) & 255;
  return out;
}