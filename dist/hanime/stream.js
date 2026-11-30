// @vega-provider hanime
// @vega-version 1.0.1
"use strict";
var DEFAULT_BASE_URL = "https://hanime.tv";

var DEFAULT_TIMEOUT_SECS = 20;

var DEFAULT_RETRIES = 2;

var BRAND = "Hanime";

var USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0";

var HTML_HEADERS = {
  "User-Agent": USER_AGENT,
  "Accept-Language": "en-US,en;q=0.9",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
};

// --- crypto: SHA-256 / AES-256-GCM / base64url (inlined from providers/hanime/crypto.ts) ---

function heU8Copy(a) {
  var out = new Uint8Array(a.length);
  for (var i = 0; i < a.length; i++) out[i] = a[i];
  return out;
}

function heRotr(x, n) {
  return ((x >>> n) | (x << (32 - n))) >>> 0;
}

var HE_SHA256_K = [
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

function heSha256Bytes(msg) {
  var h = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab,
    0x5be0cd19,
  ];
  var len = msg.length;
  var padded = ((len + 9 + 63) >> 6) << 6;
  var m = new Uint8Array(padded);
  var i;
  var t;

  for (i = 0; i < len; i++) m[i] = msg[i];
  m[len] = 0x80;

  var hi = Math.floor(len / 536870912);
  var lo = (len * 8) >>> 0;
  m[padded - 8] = (hi >>> 24) & 255;
  m[padded - 7] = (hi >>> 16) & 255;
  m[padded - 6] = (hi >>> 8) & 255;
  m[padded - 5] = hi & 255;
  m[padded - 4] = (lo >>> 24) & 255;
  m[padded - 3] = (lo >>> 16) & 255;
  m[padded - 2] = (lo >>> 8) & 255;
  m[padded - 1] = lo & 255;

  var w = new Array(64);
  for (var off = 0; off < padded; off += 64) {
    for (t = 0; t < 16; t++) {
      w[t] =
        ((m[off + 4 * t] << 24) |
          (m[off + 4 * t + 1] << 16) |
          (m[off + 4 * t + 2] << 8) |
          m[off + 4 * t + 3]) |
        0;
    }
    for (t = 16; t < 64; t++) {
      var s0 = heRotr(w[t - 15], 7) ^ heRotr(w[t - 15], 18) ^ (w[t - 15] >>> 3);
      var s1 = heRotr(w[t - 2], 17) ^ heRotr(w[t - 2], 19) ^ (w[t - 2] >>> 10);
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
    }

    var a = h[0];
    var b = h[1];
    var c = h[2];
    var d = h[3];
    var e = h[4];
    var f = h[5];
    var g = h[6];
    var hh = h[7];
    for (t = 0; t < 64; t++) {
      var S1 = heRotr(e, 6) ^ heRotr(e, 11) ^ heRotr(e, 25);
      var ch = (e & f) ^ (~e & g);
      var t1 = (hh + S1 + ch + HE_SHA256_K[t] + w[t]) | 0;
      var S0 = heRotr(a, 2) ^ heRotr(a, 13) ^ heRotr(a, 22);
      var maj = (a & b) ^ (a & c) ^ (b & c);
      var t2 = (S0 + maj) | 0;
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

  var out = new Uint8Array(32);
  for (i = 0; i < 8; i++) {
    out[4 * i] = (h[i] >>> 24) & 255;
    out[4 * i + 1] = (h[i] >>> 16) & 255;
    out[4 * i + 2] = (h[i] >>> 8) & 255;
    out[4 * i + 3] = h[i] & 255;
  }
  return out;
}

var HE_SBOX = [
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

function heXtime(a, b) {
  var p = 0;
  for (var i = 0; i < 8; i++) {
    if (b & 1) p ^= a;
    var hi = a & 0x80;
    a = (a << 1) & 0xff;
    if (hi) a ^= 0x1b;
    b >>= 1;
  }
  return p & 0xff;
}

function heAesKeySchedule(key) {
  var nk = key.length >> 2;
  var nr = nk + 6;
  var total = 4 * (nr + 1);
  var w = new Array(total);
  var i;
  var j;

  for (i = 0; i < nk; i++) {
    w[i] =
      ((key[4 * i] << 24) | (key[4 * i + 1] << 16) | (key[4 * i + 2] << 8) | key[4 * i + 3]) |
      0;
  }
  var rcon = 1;
  for (j = nk; j < total; j++) {
    var t = w[j - 1];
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

function heAesAddRoundKey(s, w, round) {
  for (var c = 0; c < 4; c++) {
    var word = w[round * 4 + c];
    s[4 * c] ^= (word >>> 24) & 255;
    s[4 * c + 1] ^= (word >>> 16) & 255;
    s[4 * c + 2] ^= (word >>> 8) & 255;
    s[4 * c + 3] ^= word & 255;
  }
}

function heAesSubBytes(s) {
  for (var i = 0; i < 16; i++) s[i] = HE_SBOX[s[i] & 255];
}

function heAesShiftRows(s) {
  var t = s.slice(0);
  for (var r = 0; r < 4; r++) {
    for (var c = 0; c < 4; c++) s[r + 4 * c] = t[r + 4 * ((c + r) % 4)];
  }
}

function heAesMixColumns(s) {
  for (var c = 0; c < 4; c++) {
    var i0 = 4 * c;
    var a0 = s[i0];
    var a1 = s[i0 + 1];
    var a2 = s[i0 + 2];
    var a3 = s[i0 + 3];
    s[i0] = heXtime(a0, 2) ^ heXtime(a1, 3) ^ a2 ^ a3;
    s[i0 + 1] = a0 ^ heXtime(a1, 2) ^ heXtime(a2, 3) ^ a3;
    s[i0 + 2] = a0 ^ a1 ^ heXtime(a2, 2) ^ heXtime(a3, 3);
    s[i0 + 3] = heXtime(a0, 3) ^ a1 ^ a2 ^ heXtime(a3, 2);
  }
}

function heAesEncryptBlock(ks, block) {
  var s = new Array(16);
  var rounds = ks.rounds;
  var w = ks.w;
  var i;

  for (i = 0; i < 16; i++) s[i] = block[i];
  heAesAddRoundKey(s, w, 0);
  for (var r = 1; r < rounds; r++) {
    heAesSubBytes(s);
    heAesShiftRows(s);
    heAesMixColumns(s);
    heAesAddRoundKey(s, w, r);
  }
  heAesSubBytes(s);
  heAesShiftRows(s);
  heAesAddRoundKey(s, w, rounds);

  var out = new Uint8Array(16);
  for (i = 0; i < 16; i++) out[i] = s[i] & 255;
  return out;
}

function heGf128Multiply(x, y) {
  var z = new Uint8Array(16);
  var v = heU8Copy(x);
  for (var i = 0; i < 128; i++) {
    if ((y[i >> 3] >> (7 - (i & 7))) & 1) {
      for (var j = 0; j < 16; j++) z[j] ^= v[j];
    }
    var lsb = v[15] & 1;
    for (var j2 = 15; j2 > 0; j2--) v[j2] = ((v[j2] >>> 1) | ((v[j2 - 1] & 1) << 7)) & 255;
    v[0] = (v[0] >>> 1) & 255;
    if (lsb) v[0] ^= 0xe1;
  }
  return z;
}

function heGcmInc32(block) {
  for (var i = 15; i >= 12; i--) {
    block[i] = (block[i] + 1) & 255;
    if (block[i] !== 0) break;
  }
}

function heGhash(h, aad, ct) {
  var padA = (16 - (aad.length % 16)) % 16;
  var padC = (16 - (ct.length % 16)) % 16;
  var buf = new Uint8Array(aad.length + padA + ct.length + padC + 16);
  var o = 0;
  var i;

  for (i = 0; i < aad.length; i++) buf[o++] = aad[i];
  o += padA;
  for (i = 0; i < ct.length; i++) buf[o++] = ct[i];
  o += padC;

  var abitA = Math.floor(aad.length / 536870912);
  var abitB = (aad.length * 8) >>> 0;
  var cbitA = Math.floor(ct.length / 536870912);
  var cbitB = (ct.length * 8) >>> 0;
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

  var y = new Uint8Array(16);
  for (var off = 0; off < buf.length; off += 16) {
    for (i = 0; i < 16; i++) y[i] ^= buf[off + i];
    y = heGf128Multiply(y, h);
  }
  return y;
}

function heGcmCtr(ks, j0, data) {
  var out = new Uint8Array(data.length);
  var counter = heU8Copy(j0);
  heGcmInc32(counter);
  for (var off = 0; off < data.length; off += 16) {
    var stream = heAesEncryptBlock(ks, counter);
    var n = Math.min(16, data.length - off);
    for (var j = 0; j < n; j++) out[off + j] = data[off + j] ^ stream[j];
    heGcmInc32(counter);
  }
  return out;
}

function heGcmJ0(iv) {
  if (iv.length !== 12) throw new Error("htv handshake expects a 12-byte IV");
  var j0 = new Uint8Array(16);
  for (var i = 0; i < 12; i++) j0[i] = iv[i];
  j0[15] = 1;
  return j0;
}

function heGcmTag(ks, h, j0, aad, ct) {
  var s = heGhash(h, aad, ct);
  var ek = heAesEncryptBlock(ks, j0);
  var tag = new Uint8Array(16);
  for (var i = 0; i < 16; i++) tag[i] = ek[i] ^ s[i];
  return tag;
}

function heAesGcmSeal(key, iv, aad, plaintext) {
  var ks = heAesKeySchedule(key);
  var h = heAesEncryptBlock(ks, new Uint8Array(16));
  var j0 = heGcmJ0(iv);
  var ct = heGcmCtr(ks, j0, plaintext);
  return { ct: ct, tag: heGcmTag(ks, h, j0, aad, ct) };
}

function heAesGcmOpen(key, iv, aad, ciphertext, tag) {
  if (tag.length !== 16) throw new Error("htv handshake tag must be 16 bytes");
  var ks = heAesKeySchedule(key);
  var h = heAesEncryptBlock(ks, new Uint8Array(16));
  var j0 = heGcmJ0(iv);
  var expected = heGcmTag(ks, h, j0, aad, ciphertext);
  var diff = 0;
  for (var i = 0; i < 16; i++) diff |= expected[i] ^ tag[i];
  if (diff !== 0) throw new Error("htv handshake token failed its integrity check");
  return heGcmCtr(ks, j0, ciphertext);
}

function heUtf8Encode(value) {
  var out = [];
  for (var i = 0; i < value.length; i++) {
    var c = value.charCodeAt(i);
    if (c < 0x80) {
      out.push(c);
    } else if (c < 0x800) {
      out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    } else if (c >= 0xd800 && c <= 0xdbff) {
      var c2 = value.charCodeAt(++i);
      var cp = 0x10000 + ((c & 0x3ff) << 10) + (c2 & 0x3ff);
      out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
    } else {
      out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
  }
  return new Uint8Array(out);
}

function heUtf8Decode(bytes) {
  var out = "";
  var i = 0;
  while (i < bytes.length) {
    var b = bytes[i++];
    if (b < 0x80) {
      out += String.fromCharCode(b);
    } else if ((b & 0xe0) === 0xc0) {
      var b2 = bytes[i++];
      out += String.fromCharCode(((b & 0x1f) << 6) | (b2 & 0x3f));
    } else if ((b & 0xf0) === 0xe0) {
      var b2b = bytes[i++];
      var b3 = bytes[i++];
      out += String.fromCharCode(((b & 0x0f) << 12) | ((b2b & 0x3f) << 6) | (b3 & 0x3f));
    } else {
      var b2c = bytes[i++];
      var b3c = bytes[i++];
      var b4 = bytes[i++];
      var cp = ((b & 7) << 18) | ((b2c & 0x3f) << 12) | ((b3c & 0x3f) << 6) | (b4 & 0x3f);
      cp -= 0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
    }
  }
  return out;
}

var HE_B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
var HE_B64_LOOKUP = {};
for (var heB64i = 0; heB64i < 64; heB64i++) HE_B64_LOOKUP[HE_B64.charAt(heB64i)] = heB64i;

function heB64Encode(bytes) {
  var out = "";
  var i = 0;
  while (i < bytes.length) {
    var b0 = bytes[i++];
    var b1 = i < bytes.length ? bytes[i++] : -1;
    var b2 = i < bytes.length ? bytes[i++] : -1;
    out += HE_B64.charAt(b0 >> 2);
    out += HE_B64.charAt(((b0 & 3) << 4) | ((b1 < 0 ? 0 : b1) >> 4));
    out += b1 < 0 ? "" : HE_B64.charAt(((b1 & 15) << 2) | ((b2 < 0 ? 0 : b2) >> 6));
    out += b2 < 0 ? "" : HE_B64.charAt(b2 & 63);
  }
  return out;
}

function heB64UrlEncode(bytes) {
  return heB64Encode(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function heB64UrlDecode(value) {
  var clean = String(value == null ? "" : value)
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .replace(/[^A-Za-z0-9+/]/g, "");
  var out = [];
  var i = 0;
  while (i < clean.length) {
    var c0 = HE_B64_LOOKUP[clean.charAt(i)] || 0;
    var c1 = i + 1 < clean.length ? HE_B64_LOOKUP[clean.charAt(i + 1)] || 0 : 0;
    var c2 = i + 2 < clean.length ? HE_B64_LOOKUP[clean.charAt(i + 2)] || 0 : 0;
    var c3 = i + 3 < clean.length ? HE_B64_LOOKUP[clean.charAt(i + 3)] || 0 : 0;
    out.push(((c0 << 2) | (c1 >> 4)) & 255);
    if (i + 2 < clean.length) out.push((((c1 & 15) << 4) | (c2 >> 2)) & 255);
    if (i + 3 < clean.length) out.push((((c2 & 3) << 6) | c3) & 255);
    i += 4;
  }
  return new Uint8Array(out);
}

function heToHex(bytes) {
  var out = "";
  for (var i = 0; i < bytes.length; i++) {
    var h = bytes[i].toString(16);
    out += h.length < 2 ? "0" + h : h;
  }
  return out;
}

function heSha256Hex(value) {
  return heToHex(heSha256Bytes(heUtf8Encode(String(value == null ? "" : value))));
}

async function heRandomBytes(providerContext, length) {
  var cryptoShim = providerContext && providerContext.Crypto;
  if (cryptoShim && typeof cryptoShim.getRandomBytesAsync === "function") {
    var raw = await cryptoShim.getRandomBytesAsync(length);
    var out = new Uint8Array(length);
    for (var i = 0; i < length; i++) out[i] = Number(raw && raw[i]) & 255;
    return out;
  }
  var fallback = new Uint8Array(length);
  for (var j = 0; j < length; j++) fallback[j] = Math.floor(Math.random() * 256) & 255;
  return fallback;
}

function resolveBaseUrl(override) {
  if (typeof override === "string" && /^https?:\/\//i.test(override.trim())) {
    return override.trim().replace(/\/+$/, "");
  }
  return DEFAULT_BASE_URL;
}

function absUrl(baseUrl, value) {
  var url = String(value == null ? "" : value).trim();
  if (!url) return "";
  if (/^https?:\/\//i.test(url)) return url;
  if (url.indexOf("//") === 0) return "https:" + url;
  return baseUrl + (url.charAt(0) === "/" ? url : "/" + url);
}

async function readNumberSetting(providerContext, key, fallback) {
  try {
    var value = await providerContext.kvStore.get(key);
    var parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  } catch (e) {
    return fallback;
  }
}

async function readBoolSetting(providerContext, key, fallback) {
  try {
    var value = await providerContext.kvStore.get(key);
    return typeof value === "boolean" ? value : fallback;
  } catch (e) {
    return fallback;
  }
}

function sleep(ms) {
  return new Promise(function (resolve) {
    setTimeout(resolve, ms);
  });
}

async function request(providerContext, url, options) {
  options = options || {};
  var timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_SECS * 1000;
  var retries = typeof options.retries === "number" ? options.retries : DEFAULT_RETRIES;
  var headers = options.headers || HTML_HEADERS;
  var lastError = null;

  for (var attempt = 0; attempt <= retries; attempt++) {
    try {
      var response = await providerContext.axios.get(url, {
        headers: headers,
        timeout: timeoutMs,
        signal: options.signal,
      });
      var data = response.data;
      if (data == null) throw new Error("Empty response body");
      if (options.responseType === "json") {
        if (typeof data === "object") return data;
        return JSON.parse(String(data));
      }
      var text = typeof data === "string" ? data : JSON.stringify(data);
      if (text.length < 50) throw new Error("Empty or truncated response body");
      return text;
    } catch (error) {
      lastError = error;
      if (attempt < retries) {
        await sleep(400 * (attempt + 1));
      }
    }
  }

  var message = lastError instanceof Error ? lastError.message : String(lastError);
  throw new Error(BRAND + " request failed for " + url + ": " + message);
}

async function requestHtml(providerContext, url, options) {
  return request(providerContext, url, options);
}

// --- signed handshake (inlined from providers/hanime/common.ts) ---

var HANDSHAKE_URL = "https://auth.hanime.tv/api/v11/handshake";
var CSRF_URL = "https://ct.hanime.tv/csrf-token";
var SIGN_ORIGIN = "https://hanime.tv";
var PLAYER_REFERER = "https://player.hanime.tv/";
var PLAYER_ORIGIN = "https://player.hanime.tv";

var HTV_KEY_SEED = "htv-insecure-handshake-v1";
var HTV_AAD_SEED = "htv-insecure-v1";

var htvKeyCache = null;
var htvAadCache = null;

function htvKey() {
  if (!htvKeyCache) htvKeyCache = heSha256Bytes(heUtf8Encode(HTV_KEY_SEED));
  return htvKeyCache;
}

function htvAad() {
  if (!htvAadCache) htvAadCache = heUtf8Encode(HTV_AAD_SEED);
  return htvAadCache;
}

function htvSeal(payloadJson, iv) {
  var sealed = heAesGcmSeal(htvKey(), iv, htvAad(), heUtf8Encode(payloadJson));
  var envelope = JSON.stringify({
    v: 1,
    alg: "AES-256-GCM",
    iv: heB64UrlEncode(iv),
    tag: heB64UrlEncode(sealed.tag),
    data: heB64UrlEncode(sealed.ct),
  });
  return heB64UrlEncode(heUtf8Encode(envelope));
}

function htvOpen(token) {
  var envelope = JSON.parse(heUtf8Decode(heB64UrlDecode(token)));
  if (
    !envelope ||
    typeof envelope.iv !== "string" ||
    typeof envelope.tag !== "string" ||
    typeof envelope.data !== "string"
  ) {
    throw new Error("Hanime handshake envelope is malformed");
  }
  var plain = heAesGcmOpen(
    htvKey(),
    heB64UrlDecode(envelope.iv),
    htvAad(),
    heB64UrlDecode(envelope.data),
    heB64UrlDecode(envelope.tag),
  );
  return heUtf8Decode(plain);
}

function htvSignature(timestamp) {
  return heSha256Hex(timestamp + ",Xkdi29," + SIGN_ORIGIN + ",mn2," + timestamp);
}

function htvSlugFromUrl(url) {
  var value = String(url == null ? "" : url).trim();
  if (!value) return "";
  var byId = value.match(/[?&]id=([^&#]+)/i);
  if (byId) return decodeURIComponent(byId[1]);
  var path = value.split("#")[0].split("?")[0].replace(/\/+$/, "");
  var last = path.slice(path.lastIndexOf("/") + 1);
  return /^[A-Za-z0-9._-]+$/.test(last) ? last : "";
}

async function htvFetchCsrfToken(providerContext, timeoutMs, signal) {
  var response = await providerContext.axios.get(CSRF_URL, {
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "application/json",
      Origin: SIGN_ORIGIN,
      Referer: SIGN_ORIGIN + "/",
    },
    timeout: timeoutMs,
    signal: signal,
  });
  var data = response && response.data;
  if (typeof data === "string") {
    try {
      data = JSON.parse(data);
    } catch (e) {
      data = null;
    }
  }
  var token = data && typeof data.csrf_token === "string" ? data.csrf_token.trim() : "";
  if (!token) throw new Error(BRAND + " could not obtain a CSRF token");
  return token;
}

function htvReadResponseHeader(headers, name) {
  if (!headers) return "";
  var direct = headers[name];
  if (typeof direct === "string" && direct) return direct;
  if (typeof headers.get === "function") {
    var viaGet = headers.get(name);
    if (viaGet) return String(viaGet);
    var viaLower = headers.get(name.toLowerCase());
    if (viaLower) return String(viaLower);
  }
  var keys = Object.keys(headers);
  for (var i = 0; i < keys.length; i++) {
    if (keys[i].toLowerCase() === name.toLowerCase()) {
      var value = headers[keys[i]];
      if (typeof value === "string") return value;
      if (value != null) return String(value);
    }
  }
  return "";
}

function htvParseSources(payloadJson) {
  var payload = null;
  try {
    payload = JSON.parse(payloadJson);
  } catch (e) {
    return [];
  }
  var list = payload && Array.isArray(payload.sources) ? payload.sources : [];
  var sources = [];
  for (var i = 0; i < list.length; i++) {
    var entry = list[i];
    if (!entry || typeof entry !== "object") continue;
    var src = typeof entry.src === "string" ? entry.src.trim() : "";
    if (!src) continue;
    var height = Number(entry.height) || 0;
    var label =
      typeof entry.label === "string" && entry.label.trim()
        ? entry.label.trim()
        : height
          ? String(height) + "p"
          : "";
    sources.push({
      src: src,
      label: label,
      height: height,
      width: Number(entry.width) || 0,
      kind: typeof entry.kind === "string" ? entry.kind : "",
      filesize: Number(entry.filesize) || undefined,
    });
  }
  return sources;
}

async function htvHandshake(providerContext, slug, options) {
  options = options || {};
  var timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_SECS * 1000;
  var csrfToken = options.csrfToken || (await htvFetchCsrfToken(providerContext, timeoutMs, options.signal));

  var timestamp = Math.floor(Date.now() / 1000);
  var iv = await heRandomBytes(providerContext, 12);
  var payload = JSON.stringify({
    timestamp_unix: timestamp,
    directive: "htv_player_handshake",
    slug: slug,
  });
  var token = htvSeal(payload, iv);

  var response = await providerContext.axios.post(
    HANDSHAKE_URL,
    { token: token },
    {
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        "user-agent": USER_AGENT,
        origin: SIGN_ORIGIN,
        referer: SIGN_ORIGIN + "/",
        "x-signature-version": "web2",
        "x-signature": htvSignature(timestamp),
        "x-time": String(timestamp),
        "x-csrf-token": csrfToken,
      },
      timeout: timeoutMs,
      signal: options.signal,
    },
  );

  var xToken = htvReadResponseHeader(response && response.headers, "x-token");
  if (!xToken) {
    var status = response ? response.status : "unknown";
    var detail = "";
    if (response && response.data) {
      var body = response.data;
      if (typeof body === "string") detail = body.slice(0, 120);
      else if (body.error_id) detail = String(body.error_id);
    }
    throw new Error(
      BRAND + " handshake returned no x-token (HTTP " + status + (detail ? ", " + detail : "") + ")",
    );
  }

  var opened = htvOpen(xToken);
  var all = htvParseSources(opened);
  var free = [];
  for (var i = 0; i < all.length; i++) {
    if (!all[i].kind || all[i].kind === "normal") free.push(all[i]);
  }
  return { sources: free, csrfToken: csrfToken };
}

function htvStreamHeaders() {
  return {
    "User-Agent": USER_AGENT,
    Referer: PLAYER_REFERER,
    Origin: PLAYER_ORIGIN,
    "Accept-Language": "en-US,en;q=0.9",
  };
}

// Hanime playback resolver.
//
// The player resolves its playlist through a signed handshake
// (`POST auth.hanime.tv/api/v11/handshake`) — the same public request the site's
// own JS bundle performs (no account, CAPTCHA or DRM is touched). We reproduce
// it and return the real HLS renditions. Only when nothing resolves do we fall
// back to a single webview entry pointing at the original page; no URL is ever
// fabricated. Helpers below are inlined from providers/hanime/common.ts.

function htvQualityLabel(source) {
  if (source.height > 0) return source.height + "p";
  return source.label || "auto";
}

function htvResolutionOf(source) {
  if (source.height > 0) return source.height;
  var digits = String(source.label || "").replace(/[^0-9]/g, "");
  return digits ? parseInt(digits, 10) || 0 : 0;
}

function htvNormalizeResolutions(value) {
  if (!Array.isArray(value)) return [];
  var out = [];
  for (var i = 0; i < value.length; i++) {
    var n = parseInt(String(value[i]).replace(/[^0-9]/g, ""), 10);
    if (Number.isFinite(n) && n > 0 && out.indexOf(n) === -1) out.push(n);
  }
  return out;
}

var getStream = async function ({ link, type, signal, providerContext, isDownload }) {
  var pageUrl = String(link || "").trim();
  if (!/^https?:\/\//i.test(pageUrl)) {
    throw new Error(BRAND + " getStream requires an absolute video URL, received: " + pageUrl);
  }

  var override = await providerContext.kvStore.get("baseUrlOverride");
  var baseUrl = resolveBaseUrl(override);
  var timeoutSecs = await readNumberSetting(providerContext, "requestTimeoutSecs", DEFAULT_TIMEOUT_SECS);
  var retries = await readNumberSetting(providerContext, "retryAttempts", DEFAULT_RETRIES);
  var includeHls = await readBoolSetting(providerContext, "includeHls", true);
  var allowedResolutions = htvNormalizeResolutions(
    await providerContext.kvStore.get("allowedResolutions"),
  );
  var preferredRaw = await providerContext.kvStore.get("preferredQuality");
  var preferredQuality = typeof preferredRaw === "string" ? preferredRaw.trim() : "";
  var timeoutMs = Math.round(timeoutSecs) * 1000;

  var headers = htvStreamHeaders();
  var sources = [];

  var slug = htvSlugFromUrl(pageUrl);
  if (slug) {
    try {
      var result = await htvHandshake(providerContext, slug, { timeoutMs: timeoutMs, signal: signal });
      sources = result.sources;
    } catch (e) {
      sources = [];
    }
  }

  if (!sources.length && includeHls) {
    try {
      var html = await requestHtml(providerContext, pageUrl, {
        timeoutMs: timeoutMs,
        retries: Math.round(retries),
        signal: signal,
        headers: HTML_HEADERS,
      });
      var match = html.match(/https?:\/\/[^"'\s\\]+\.m3u8[^"'\s\\]*/i);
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

  var chosen = sources;
  if (allowedResolutions.length) {
    var filtered = sources.filter(function (s) {
      var h = htvResolutionOf(s);
      return h > 0 && allowedResolutions.indexOf(h) !== -1;
    });
    if (filtered.length) chosen = filtered;
  }

  chosen = chosen.slice(0).sort(function (a, b) {
    var ha = htvResolutionOf(a);
    var hb = htvResolutionOf(b);
    return isDownload ? ha - hb : hb - ha;
  });

  if (preferredQuality && preferredQuality !== "auto") {
    var want = parseInt(preferredQuality.replace(/[^0-9]/g, ""), 10);
    if (Number.isFinite(want) && want > 0) {
      var preferred = chosen.filter(function (s) {
        return htvResolutionOf(s) === want;
      });
      var rest = chosen.filter(function (s) {
        return htvResolutionOf(s) !== want;
      });
      chosen = preferred.concat(rest);
    }
  }

  var streams = [];
  if (includeHls) {
    for (var i = 0; i < chosen.length; i++) {
      var source = chosen[i];
      var resolved = absUrl(baseUrl, source.src);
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

exports.getStream = getStream;

