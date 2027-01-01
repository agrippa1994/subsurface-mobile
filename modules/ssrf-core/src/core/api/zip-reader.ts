// AI-generated (Claude)
// Port of bindings/zip-reader.cpp: the files in a .sde of Suunto or a .dld of divelogs.de. It
// knows about ZIP and nothing about diving. Entries are stored or deflated; ZIP64, encryption
// and spanned archives do not occur there and are not read.

import { inflateSync } from 'fflate';

const SIG_LOCAL = 0x04034b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_EOCD = 0x06054b50;

const METHOD_STORE = 0;
const METHOD_DEFLATE = 8;

/** Deflate cannot do better: two bits stand for 258 bytes at most. */
const MAX_DEFLATE_RATIO = 1032;

/** `contents` is unpacked when asked for, and throws if that fails. */
export type ZipEntry = { name: string; contents: () => Uint8Array };

function bad(what: string): never {
  throw new Error(`malformed zip archive: ${what}`);
}

function read16(bytes: Uint8Array, at: number): number {
  if (at + 2 > bytes.length) bad('truncated');
  return bytes[at] | (bytes[at + 1] << 8);
}

function read32(bytes: Uint8Array, at: number): number {
  if (at + 4 > bytes.length) bad('truncated');
  return (read16(bytes, at) | (read16(bytes, at + 2) << 16)) >>> 0;
}

/** Whether it starts as an archive does, be it an empty one. */
export function looksLikeZip(bytes: Uint8Array): boolean {
  if (bytes.length < 4) return false;
  const signature = read32(bytes, 0);
  return signature === SIG_LOCAL || signature === SIG_EOCD;
}

/**
 * The end of the central directory is the end of the file, but for a comment of up to 64 KiB.
 */
function findEocd(bytes: Uint8Array): number {
  if (bytes.length < 22) bad('shorter than an end-of-central-directory record');
  const last = bytes.length - 22;
  for (let at = last; at >= Math.max(0, last - 0xffff); at -= 1) {
    if (bytes[at] === 0x50 && read32(bytes, at) === SIG_EOCD) return at;
  }
  return bad('no end-of-central-directory record');
}

function inflate(packed: Uint8Array, size: number): Uint8Array {
  const wrong = 'entry does not decompress to its declared size';
  if (size === 0) return new Uint8Array(0);
  // Checked first, as the size is what an attacker makes it and the memory is taken at once.
  if (size > packed.length * MAX_DEFLATE_RATIO) bad(wrong);
  let out: Uint8Array;
  try {
    // fflate drops what does not fit, so one byte of room shows whether there was more.
    out = inflateSync(packed, { out: new Uint8Array(size + 1) });
  } catch {
    return bad(wrong);
  }
  if (out.length !== size) bad(wrong);
  return out;
}

/** The files of the archive, in the order of its directory. Throws if it is damaged. */
export function zipReadAll(bytes: Uint8Array): ZipEntry[] {
  const eocd = findEocd(bytes);
  const count = read16(bytes, eocd + 10);
  const utf8 = new TextDecoder();
  const entries: ZipEntry[] = [];

  let at = read32(bytes, eocd + 16);
  for (let i = 0; i < count; i += 1) {
    if (read32(bytes, at) !== SIG_CENTRAL) bad(`central directory entry ${i} has no signature`);
    const method = read16(bytes, at + 10);
    const packedSize = read32(bytes, at + 20);
    const size = read32(bytes, at + 24);
    const nameLength = read16(bytes, at + 28);
    const extraLength = read16(bytes, at + 30);
    const commentLength = read16(bytes, at + 32);
    const local = read32(bytes, at + 42);
    const nameEnd = at + 46 + nameLength;
    if (nameEnd > bytes.length) bad('central directory entry name is truncated');
    const name = utf8.decode(bytes.subarray(at + 46, nameEnd));
    at = nameEnd + extraLength + commentLength;

    // A directory. It has no contents.
    if (name.endsWith('/')) continue;

    if (read32(bytes, local) !== SIG_LOCAL) bad(`entry '${name}' has no local header`);
    // The local header's own lengths: its extra field may be another than the directory's.
    const start = local + 30 + read16(bytes, local + 26) + read16(bytes, local + 28);
    if (start + packedSize > bytes.length) {
      bad(`entry '${name}' runs past the end of the archive`);
    }
    const packed = bytes.subarray(start, start + packedSize);

    if (method === METHOD_STORE) {
      if (packedSize !== size) bad(`stored entry '${name}' has mismatched sizes`);
      entries.push({ name, contents: () => packed });
    } else if (method === METHOD_DEFLATE) {
      entries.push({ name, contents: () => inflate(packed, size) });
    } else {
      throw new Error(`unsupported compression method ${method} in zip entry '${name}'`);
    }
  }
  return entries;
}
