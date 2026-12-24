// AI-generated (Claude)
import { beforeEach, expect, it, vi } from 'vitest';

import { keepSharedDive, sharedDivePath } from './shared-dive-file';

const fs = vi.hoisted(() => ({ files: new Map<string, string>() }));

vi.mock('expo-file-system', () => {
  class Entry {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = parts.map((part) => (typeof part === 'string' ? part : part.uri)).join('/');
    }
    get exists() {
      return fs.files.has(this.uri);
    }
    get parentDirectory(): Entry {
      return new Entry(this.uri.slice(0, this.uri.lastIndexOf('/')));
    }
    get md5() {
      return fs.files.get(this.uri) ?? null;
    }
    create() {
      fs.files.set(this.uri, '');
    }
    copySync(to: Entry) {
      fs.files.set(to.uri, fs.files.get(this.uri)!);
    }
  }
  return { File: Entry, Directory: Entry, Paths: { cache: { uri: 'file:///cache' } } };
});

const HASH = 'a'.repeat(32);

beforeEach(() => fs.files.clear());

it('keeps a copy that outlives the file, under one name however often it comes', () => {
  fs.files.set('file:///inbox/dive%20%231.ssrf', HASH);
  fs.files.set('file:///inbox/again.ssrf', HASH);
  expect(keepSharedDive('/inbox/dive #1.ssrf')).toBe(HASH);
  expect(keepSharedDive('/inbox/again.ssrf')).toBe(HASH);
  fs.files.delete('file:///inbox/again.ssrf');
  expect(fs.files.get(`file://${sharedDivePath(HASH)}`)).toBe(HASH);
});

it('refuses a file that is not there, and a name that is none', () => {
  expect(() => keepSharedDive('/inbox/gone.ssrf')).toThrow('Cannot read');
  for (const name of ['', '../logbook', `${HASH}/..`]) {
    expect(() => sharedDivePath(name)).toThrow('Not a shared dive');
  }
});
