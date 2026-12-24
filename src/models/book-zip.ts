// AI-generated (Claude)
// Where the files of a book are in the ZIP it is exported as.

import { strFromU8 } from 'fflate';

import { check, limit } from './book-format';

// Version 1 uses STORE only. Verify both directories and CRC before exposing
// any entry. No extraction to disk and no allocation based on declared sizes.
export const archiveLimit = limit + 150000;
const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let v = index;
  for (let i = 0; i < 8; i++) v = (v >>> 1) ^ (v & 1 ? 0xedb88320 : 0);
  return v;
});
export function crcUpdate(crc: number, data: Uint8Array) {
  for (let j = 0; j < data.length; j++) crc = (crc >>> 8) ^ crcTable[(crc ^ data[j]) & 255];
  return crc;
}

export type RangeReader = (start: number, length: number) => Uint8Array;
export function zipIndex(length: number, read: RangeReader) {
  check(length >= 22 && length <= archiveLimit);
  const end = length - 22;
  const view = (i: number, n: number) => {
    check(i >= 0 && i + n <= length);
    const bytes = read(i, n);
    check(bytes.length === n);
    return new DataView(bytes.buffer, bytes.byteOffset, n);
  };
  const u = (i: number) => view(i, 4).getUint32(0, true);
  const s = (i: number) => view(i, 2).getUint16(0, true);
  const count = s(end + 10);
  let c = u(end + 16),
    l = 0;
  check(
    u(end) === 0x06054b50 &&
      !u(end + 4) &&
      !s(end + 20) &&
      count === s(end + 8) &&
      count <= 256 &&
      c + u(end + 12) === end,
  );
  const entries = new Map<string, { start: number; size: number; crc: number }>();
  let total = 0;
  for (let i = 0; i < count; i++) {
    check(u(c) === 0x02014b50 && u(l) === 0x04034b50 && u(c + 42) === l);
    const n = s(c + 28),
      size = u(c + 24);
    check(
      n <= 200 &&
        n === s(l + 26) &&
        !u(c + 8) &&
        !u(l + 6) &&
        !s(l + 28) &&
        !u(c + 30) &&
        !s(c + 34),
    );
    check(
      size === u(c + 20) &&
        size === u(l + 18) &&
        size === u(l + 22) &&
        l + 30 + n + size <= u(end + 16),
    );
    const name = strFromU8(read(c + 46, n));
    check(!entries.has(name) && name === strFromU8(read(l + 30, n)));
    check(u(c + 16) === u(l + 14) && (total += size) <= limit);
    l += 30 + n;
    entries.set(name, { start: l, size, crc: u(c + 16) });
    l += size;
    c += 46 + n;
  }
  check(c === end && l === u(end + 16));
  return entries;
}
