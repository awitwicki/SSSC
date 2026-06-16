// Pure-JS SHA-256 (engine-independent — no Node crypto, no browser SubtleCrypto).
// Works in Node >=18 and PixInsight's V8 engine.

// Standard K constants (cube roots of first 64 primes, fractional parts)
const K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5,
  0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc,
  0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
  0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3,
  0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5,
  0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

// Initial hash values (square roots of first 8 primes, fractional parts)
const H0 = [
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
  0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
];

function rotr32(x, n) {
  return ((x >>> n) | (x << (32 - n))) >>> 0;
}

/**
 * sha256hex(str) — SHA-256 of a JS string (UTF-8 encoded).
 * Returns lowercase hex digest.
 */
export function sha256hex(str) {
  // UTF-8 encode: unescape(encodeURIComponent(str)) gives a byte string
  // where each charCode is one byte (0-255). Engine-portable.
  const byteStr = unescape(encodeURIComponent(str));
  const msgLen = byteStr.length; // byte length

  // Number of 512-bit (64-byte) blocks. Padding: 1 byte 0x80, then zeros,
  // then 8 bytes for the 64-bit big-endian bit count.
  // Total padded length must be ≡ 0 (mod 64).
  const bitLen = msgLen * 8;
  // blocks needed: ceil((msgLen + 1 + 8) / 64) blocks
  const blockCount = Math.ceil((msgLen + 9) / 64);
  const totalBytes = blockCount * 64;

  // Build a Uint8Array of the padded message
  const msg = new Uint8Array(totalBytes);
  for (let i = 0; i < msgLen; i++) {
    msg[i] = byteStr.charCodeAt(i);
  }
  msg[msgLen] = 0x80; // append bit '1'
  // append 64-bit big-endian bit length at end
  // bitLen can exceed 32 bits for large inputs; handle high 32 bits too
  const highBits = Math.floor(bitLen / 0x100000000);
  const lowBits = bitLen >>> 0;
  msg[totalBytes - 8] = (highBits >>> 24) & 0xff;
  msg[totalBytes - 7] = (highBits >>> 16) & 0xff;
  msg[totalBytes - 6] = (highBits >>> 8) & 0xff;
  msg[totalBytes - 5] = highBits & 0xff;
  msg[totalBytes - 4] = (lowBits >>> 24) & 0xff;
  msg[totalBytes - 3] = (lowBits >>> 16) & 0xff;
  msg[totalBytes - 2] = (lowBits >>> 8) & 0xff;
  msg[totalBytes - 1] = lowBits & 0xff;

  // Initialize working hash
  let [h0, h1, h2, h3, h4, h5, h6, h7] = H0;

  // Process each 512-bit block
  const W = new Uint32Array(64);
  for (let b = 0; b < blockCount; b++) {
    const off = b * 64;

    // Prepare message schedule
    for (let i = 0; i < 16; i++) {
      W[i] =
        ((msg[off + i * 4] << 24) |
         (msg[off + i * 4 + 1] << 16) |
         (msg[off + i * 4 + 2] << 8) |
          msg[off + i * 4 + 3]) >>> 0;
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr32(W[i - 15], 7) ^ rotr32(W[i - 15], 18) ^ (W[i - 15] >>> 3);
      const s1 = rotr32(W[i - 2], 17) ^ rotr32(W[i - 2], 19) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }

    // Working variables
    let a = h0, b_ = h1, c = h2, d = h3, e = h4, f = h5, g = h6, hh = h7;

    // 64 rounds
    for (let i = 0; i < 64; i++) {
      const S1 = rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25);
      const ch = ((e & f) ^ (~e & g)) >>> 0;
      const temp1 = (hh + S1 + ch + K[i] + W[i]) >>> 0;
      const S0 = rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22);
      const maj = ((a & b_) ^ (a & c) ^ (b_ & c)) >>> 0;
      const temp2 = (S0 + maj) >>> 0;

      hh = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b_;
      b_ = a;
      a = (temp1 + temp2) >>> 0;
    }

    // Add the compressed chunk to the current hash value
    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b_) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + hh) >>> 0;
  }

  // Produce the final hash value (big-endian hex)
  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((x) => x.toString(16).padStart(8, "0"))
    .join("");
}

// Dual-export shim for CommonJS environments (e.g. PixInsight's require())
if (typeof module !== "undefined" && module.exports) {
  module.exports = { sha256hex };
}
