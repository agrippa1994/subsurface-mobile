// AI-generated (Claude)
// The reader of zipped dives (api/zip-reader.ts, and api/base64.ts beside it).

import { readFileSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';

import { base64Decode } from '../../modules/ssrf-core/src/core/api/base64';
import { looksLikeZip, zipReadAll } from '../../modules/ssrf-core/src/core/api/zip-reader';
import { fixture } from '../harness/fixtures';

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
const read = (bytes: Uint8Array) =>
  zipReadAll(bytes).map(({ name, contents }) => [name, text(contents())]);

/** Where `signature` is for the `nth` time. */
function find(bytes: Uint8Array, signature: number[], nth = 0): number {
  let left = nth;
  for (let at = 0; at < bytes.length; at += 1) {
    if (signature.every((byte, i) => bytes[at + i] === byte)) {
      if (left === 0) return at;
      left -= 1;
    }
  }
  throw new Error('not there');
}
const CENTRAL = [0x50, 0x4b, 1, 2];
const EOCD = [0x50, 0x4b, 5, 6];

function patched(bytes: Uint8Array, at: number, ...values: number[]): Uint8Array {
  const copy = Uint8Array.from(bytes);
  copy.set(values, at);
  return copy;
}

describe('zipReadAll', () => {
  const long = 'dive '.repeat(50000);
  const archive = zipSync({
    'a.xml': strToU8(long),
    'stored.xml': [strToU8('as it is'), { level: 0 }],
    'empty.xml': new Uint8Array(0),
    pictures: { 'Hälvälä.jpg': strToU8('x') },
    nothing: {},
  });

  it('reads stored and deflated files and leaves out directories', () => {
    expect(looksLikeZip(archive)).toBe(true);
    expect(read(archive)).toEqual([
      ['a.xml', long],
      ['stored.xml', 'as it is'],
      ['empty.xml', ''],
      ['pictures/Hälvälä.jpg', 'x'],
    ]);
  });

  it('reads the archives of Suunto and of divelogs.de', () => {
    for (const name of ['TestDiveDM3.SDE', 'TestDiveDivelogsDE.DLD']) {
      const entries = read(readFileSync(fixture(name)));
      expect(entries.length).toBeGreaterThan(0);
      for (const [entry, contents] of entries) {
        if (entry.endsWith('.xml')) expect(contents).toMatch(/<\?xml|<\w/);
      }
    }
  });

  it('finds the directory before a comment', () => {
    const end = archive.length - 2;
    const comment = new Uint8Array(archive.length + 300);
    comment.set(archive);
    comment.set([300 & 255, 300 >> 8], end);
    expect(read(comment)).toHaveLength(4);
  });

  it('reads an archive of nothing', () => {
    const empty = zipSync({});
    expect(looksLikeZip(empty)).toBe(true);
    expect(read(empty)).toEqual([]);
  });

  it('is no archive without a signature', () => {
    expect(looksLikeZip(strToU8('<divelog>'))).toBe(false);
    expect(looksLikeZip(strToU8('PK'))).toBe(false);
  });

  it('says what is wrong with a damaged archive', () => {
    const central = find(archive, CENTRAL);
    const stored = find(archive, CENTRAL, 1);
    const eocd = find(archive, EOCD);
    expect(() => read(archive.subarray(0, 21))).toThrow(
      'malformed zip archive: shorter than an end-of-central-directory record',
    );
    expect(() => read(archive.subarray(0, archive.length - 30))).toThrow(
      'malformed zip archive: no end-of-central-directory record',
    );
    expect(() => read(patched(archive, central, 0))).toThrow(
      'malformed zip archive: central directory entry 0 has no signature',
    );
    expect(() => read(patched(archive, eocd + 16, 255, 255, 255, 255))).toThrow(
      'malformed zip archive: truncated',
    );
    expect(() => read(patched(archive, 0, 0))).toThrow(
      "malformed zip archive: entry 'a.xml' has no local header",
    );
    expect(() => read(patched(archive, central + 23, 1))).toThrow(
      "malformed zip archive: entry 'a.xml' runs past the end of the archive",
    );
    expect(() => read(patched(archive, stored + 24, 9))).toThrow(
      "malformed zip archive: stored entry 'stored.xml' has mismatched sizes",
    );
    expect(() => read(patched(archive, central + 10, 12))).toThrow(
      "unsupported compression method 12 in zip entry 'a.xml'",
    );
  });

  it('does not trust the size an entry declares', () => {
    const central = find(archive, CENTRAL);
    const wrong = 'malformed zip archive: entry does not decompress to its declared size';
    const size = long.length;
    for (const declared of [1, size - 1, size + 1, 0xffffffff]) {
      const bytes = [0, 8, 16, 24].map((shift) => (declared >>> shift) & 255);
      expect(() => read(patched(archive, central + 24, ...bytes))).toThrow(wrong);
    }
  });

  it('comes to an end wherever a byte is wrong', () => {
    const good = readFileSync(fixture('TestDiveDM3.SDE'));
    for (let i = 0; i < 2000; i += 1) {
      const at = (i * 7919) % good.length;
      try {
        read(patched(good, at, (i * 31) & 255));
      } catch (error) {
        expect((error as Error).message).toMatch(/^(malformed zip|unsupported compression)/);
      }
    }
  });
});

describe('base64Decode', () => {
  it('reads what base64 writes', () => {
    for (let length = 0; length < 20; length += 1) {
      const bytes = Uint8Array.from({ length }, (_, i) => i * 37 + 200);
      expect([...base64Decode(Buffer.from(bytes).toString('base64'))]).toEqual([...bytes]);
    }
  });

  it('minds neither whitespace nor padding, wherever they are', () => {
    expect(text(base64Decode(' aGVs\r\n\tbG8'))).toBe('hello');
    expect(text(base64Decode('aGVs=bG8=='))).toBe('hello');
  });

  it('refuses any other character', () => {
    for (const wrong of ['aGVs-bG8', 'aGVsbG8!', 'aGVsbG8ä']) {
      expect(() => base64Decode(wrong)).toThrow('invalid base64 input');
    }
  });
});
