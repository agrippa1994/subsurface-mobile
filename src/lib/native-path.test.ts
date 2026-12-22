// AI-generated (Claude)
import { pathToFileURL } from 'node:url';
import { expect, it } from 'vitest';

import { fromNativePath, toNativePath } from './native-path';

it.each(['/a/logbook.ssrf', '/a/Dive #3.ssrf', '/a/100% wreck?.xml', '/a/Tauchgänge 2026.ssrf'])(
  'names the same file in both directions: %s',
  (path) => {
    expect(toNativePath(fromNativePath(path))).toBe(path);
    // What the system hands over for the file, rather than our own encoding of it.
    expect(toNativePath(pathToFileURL(path).href)).toBe(path);
  },
);

it('leaves a plain path alone', () => {
  expect(toNativePath('/a/100%.ssrf')).toBe('/a/100%.ssrf');
});
