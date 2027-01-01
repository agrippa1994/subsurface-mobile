// AI-generated (Claude)
// Port of core/sha1.cpp: SHA-1 of a whole message. The ids of dives, devices and dive sites
// are its first four bytes, so it has to be exactly this hash.

const encoder = new TextEncoder();
const words = new Int32Array(80);

const rotate = (x: number, n: number): number => (x << n) | (x >>> (32 - n));

/** The 20 bytes of the hash. Text is hashed as UTF-8. */
export function sha1(data: Uint8Array | string): Uint8Array {
  const input = typeof data === 'string' ? encoder.encode(data) : data;
  const length = input.length;
  const padded = new Uint8Array((((length + 8) >>> 6) + 1) << 6);
  padded.set(input);
  padded[length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor(length / 0x20000000));
  view.setUint32(padded.length - 4, (length << 3) >>> 0);

  let h0 = 0x67452301;
  let h1 = 0xefcdab89 | 0;
  let h2 = 0x98badcfe | 0;
  let h3 = 0x10325476;
  let h4 = 0xc3d2e1f0 | 0;
  for (let block = 0; block < padded.length; block += 64) {
    for (let i = 0; i < 16; i += 1) words[i] = view.getInt32(block + i * 4);
    for (let i = 16; i < 80; i += 1) {
      words[i] = rotate(words[i - 3] ^ words[i - 8] ^ words[i - 14] ^ words[i - 16], 1);
    }
    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    for (let i = 0; i < 80; i += 1) {
      let f: number;
      if (i < 20) f = ((b & c) | (~b & d)) + 0x5a827999;
      else if (i < 40) f = (b ^ c ^ d) + 0x6ed9eba1;
      else if (i < 60) f = ((b & c) | (b & d) | (c & d)) + 0x8f1bbcdc;
      else f = (b ^ c ^ d) + 0xca62c1d6;
      const next = (rotate(a, 5) + f + e + words[i]) | 0;
      e = d;
      d = c;
      c = rotate(b, 30);
      b = a;
      a = next;
    }
    h0 = (h0 + a) | 0;
    h1 = (h1 + b) | 0;
    h2 = (h2 + c) | 0;
    h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0;
  }

  const hash = new Uint8Array(20);
  const out = new DataView(hash.buffer);
  [h0, h1, h2, h3, h4].forEach((h, i) => out.setInt32(i * 4, h));
  return hash;
}

/** The first four bytes as a little-endian uint32, which is what the file format has. */
export function sha1Uint32(data: Uint8Array | string): number {
  return new DataView(sha1(data).buffer).getUint32(0, true);
}
