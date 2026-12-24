// AI-generated (Claude)
// Backups in memory. The app streams them from file to file (src/lib/zip-file.ts), over the
// same index and checksum.

import { zipSync } from 'fflate';

import { crcUpdate, zipIndex } from '../../src/models/book-zip';
import { validate, type Snapshot } from '../../src/models/book-format';

export function archive(files: Snapshot): Uint8Array {
  validate(files);
  return zipSync({ 'manifest.json': files['manifest.json'], ...files }, { level: 0 });
}

export function unarchive(bytes: Uint8Array): Snapshot {
  const files: Snapshot = {};
  const entries = zipIndex(bytes.length, (start, length) => bytes.subarray(start, start + length));
  for (const [name, { start, size, crc }] of entries) {
    const data = bytes.subarray(start, start + size);
    if (~crcUpdate(-1, data) >>> 0 !== crc) throw new Error('Damaged entry ' + name);
    files[name] = data;
  }
  validate(files);
  return files;
}
