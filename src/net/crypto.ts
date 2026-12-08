/**
 * Offline cryptographic primitives for room tags, nonces, and HMAC-SHA256 room authentication.
 * Uses Web Crypto when available and falls back to an audited RFC 6234 / RFC 2104 pure-TS SHA-256
 * so it works identically in Node tests, non-HTTPS dev tabs, and Android WebView.
 */

const ROOM_TAG_SALT = 'SOV1-TAG-SALT-2026';
const ROOM_AUTH_SALT = 'SOV1-AUTH-KEY-2026';

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function utf8Bytes(str: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str);
  }
  const out: number[] = [];
  for (let i = 0; i < str.length; i++) {
    let code = str.charCodeAt(i);
    if (code < 0x80) out.push(code);
    else if (code < 0x800) {
      out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else {
      out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  return new Uint8Array(out);
}

function sha256Bytes(data: Uint8Array): Uint8Array {
  const bitLen = data.length * 8;
  const padLen = ((data.length + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(padLen);
  buf.set(data);
  buf[data.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(padLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(padLen - 4, bitLen >>> 0, false);

  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let off = 0; off < padLen; off += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(off + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) outView.setUint32(i * 4, H[i], false);
  return out;
}

function toHex(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) {
    s += bytes[i].toString(16).padStart(2, '0');
  }
  return s;
}

export function sha256SyncHex(input: string): string {
  return toHex(sha256Bytes(utf8Bytes(input)));
}

export async function sha256Hex(input: string): Promise<string> {
  const bytes = utf8Bytes(input);
  try {
    if (typeof globalThis.crypto?.subtle?.digest === 'function') {
      const ab = await globalThis.crypto.subtle.digest('SHA-256', bytes as BufferSource);
      return toHex(new Uint8Array(ab));
    }
  } catch {
    // fall back to pure-TS implementation
  }
  return toHex(sha256Bytes(bytes));
}

export async function hmacSha256Hex(keyStr: string, msgStr: string): Promise<string> {
  const keyBytes = utf8Bytes(keyStr);
  const msgBytes = utf8Bytes(msgStr);
  try {
    if (typeof globalThis.crypto?.subtle?.importKey === 'function') {
      const key = await globalThis.crypto.subtle.importKey(
        'raw',
        keyBytes as BufferSource,
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign']
      );
      const sig = await globalThis.crypto.subtle.sign('HMAC', key, msgBytes as BufferSource);
      return toHex(new Uint8Array(sig));
    }
  } catch {
    // fall back to pure-TS RFC 2104 HMAC
  }
  const blockSize = 64;
  const k0 = keyBytes.length > blockSize ? sha256Bytes(keyBytes) : keyBytes;
  const padded = new Uint8Array(blockSize);
  padded.set(k0);
  const oKey = new Uint8Array(blockSize + 32);
  const iKey = new Uint8Array(blockSize + msgBytes.length);
  for (let i = 0; i < blockSize; i++) {
    oKey[i] = padded[i] ^ 0x5c;
    iKey[i] = padded[i] ^ 0x36;
  }
  iKey.set(msgBytes, blockSize);
  const inner = sha256Bytes(iKey);
  oKey.set(inner, blockSize);
  return toHex(sha256Bytes(oKey));
}

export function randomBytes(len: number): Uint8Array {
  const arr = new Uint8Array(len);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(arr);
    return arr;
  }
  throw new Error('crypto.getRandomValues unavailable');
}

export function generateRoomCode(digits = 6): string {
  const len = Math.max(4, Math.min(8, digits));
  const out: string[] = [];
  while (out.length < len) {
    const b = randomBytes(len);
    for (let i = 0; i < b.length && out.length < len; i++) {
      // Rejection sampling to avoid modulo bias (250 = 25 * 10)
      if (b[i] < 250) out.push(String(b[i] % 10));
    }
  }
  return out.join('');
}

export function randomNonce(bytes = 12): string {
  return toHex(randomBytes(bytes));
}

export function randomSessionId(): string {
  return `S${toHex(randomBytes(8))}`;
}

export function computeRoomTag(roomCode: string): string {
  return sha256SyncHex(`${ROOM_TAG_SALT}:${roomCode}`).slice(0, 4).toUpperCase();
}

export function deriveCodeHash(roomCode: string): string {
  return sha256SyncHex(`${ROOM_AUTH_SALT}:${roomCode}`);
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function simpleChecksum(text: string): string {
  return sha256SyncHex(text).slice(0, 8);
}
