// AI-generated (Claude)
// Where the logbook lives on the device.
//
// The SSRF file is the source of truth (see docs/tasks/00-overview-and-
// conventions.md): there is no database, the app keeps one working logbook in
// its documents directory and the native module re-serializes to it on every
// mutation. Documents survives app updates and is what iTunes/Files share when
// that gets switched on.

import { writeZip, extractZip } from './zip-file';
import { strToU8 } from 'fflate';
import { toNativePath } from './native-path';
import { uuid } from 'expo';
import { manifest, snapshot, validate, archiveLimit, unarchive, type Snapshot } from './portable';
import { serialQueue } from './serial';
import { Directory, File, FileMode, Paths } from 'expo-file-system';

/** The working logbook. Everything the user imports is merged into this file. */
export const LOGBOOK_FILENAME = 'logbook.ssrf';

export function logbookFile(): File {
  return new File(active(), LOGBOOK_FILENAME);
}

export { toNativePath } from './native-path';

/** What a first launch starts from: a logbook with no dives in it. */
const EMPTY_LOGBOOK = "<divelog program='subsurface' version='3'>\n  <dives/>\n</divelog>\n";

// Git, export and replacement share one queue. Editor writes are also
// blocked by withLogbookReplacement while the journal is pending.
export const storageQueue = serialQueue();
const active = () => new Directory(Paths.document, 'logbook');
const previous = () => new Directory(Paths.document, 'logbook-previous');
const staging = () => new Directory(Paths.document, 'logbook-staging');

export function stage(files: Snapshot) {
  validate(files);
  const dir = staging();
  if (dir.exists) dir.delete();
  dir.create();
  for (const [path, data] of Object.entries(files)) {
    const file = new File(dir, path);
    if (!file.parentDirectory.exists) file.parentDirectory.create({ intermediates: true });
    file.writeSync(data);
  }
  return dir;
}

function recover() {
  if (!previous().exists) return;
  if (active().exists) active().delete();
  previous().moveSync(active());
}

let swapping = false;
export function ensureLogbook(): string {
  if (!swapping) recover();
  if (!active().exists) {
    const legacy = new File(Paths.document, LOGBOOK_FILENAME);
    // Copy directly so the ZIP limit never blocks a large legacy installation.
    const dir = stage(snapshot(uuid.v4(), strToU8(EMPTY_LOGBOOK)));
    if (legacy.exists) {
      new File(dir, LOGBOOK_FILENAME).delete();
      legacy.copySync(new File(dir, LOGBOOK_FILENAME));
    }
    dir.moveSync(active());
  }
  const target = logbookFile();
  if (!target.exists) throw new Error('Missing logbook.ssrf');
  return toNativePath(target.uri);
}

export function readSnapshot(): Snapshot {
  const files: Snapshot = {};
  const m = manifest(new File(active(), 'manifest.json').bytesSync());
  for (const path of m.paths) files[path] = new File(active(), path).bytesSync();
  validate(files);
  return files;
}

// Our writer always puts the manifest first. Other ZIPs include Suunto
// imports and must continue to reach the existing format detector.
export function isBackup(path: string) {
  const file = new File('file://' + path.split('/').map(encodeURIComponent).join('/'));
  if (file.size < 43) return false;
  const handle = file.open(FileMode.ReadOnly);
  try {
    const header = handle.readBytesSync(43);
    return (
      header[0] === 80 &&
      header[1] === 75 &&
      header[2] === 3 &&
      header[3] === 4 &&
      header[26] === 13 &&
      header[27] === 0 &&
      String.fromCharCode(...header.subarray(30)) === 'manifest.json'
    );
  } finally {
    handle.close();
  }
}

export function readBackup(path: string) {
  const file = new File('file://' + path.split('/').map(encodeURIComponent).join('/'));
  if (file.size > archiveLimit) throw new Error('Backup exceeds size limit');
  return unarchive(file.bytesSync());
}

export class InvalidBackupError extends Error {}

export async function exportBackup(dest: File) {
  const dir = staging();
  if (dir.exists) dir.delete();
  dir.create();
  try {
    for (const name of manifest(new File(active(), 'manifest.json').bytesSync()).paths) {
      const f = new File(dir, name);
      if (!f.parentDirectory.exists) f.parentDirectory.create({ intermediates: true });
      new File(active(), name).copySync(f);
    }
    await writeZip(dir, dest);
  } finally {
    if (dir.exists) dir.delete();
  }
}

// A pending previous directory is the rollback journal. Only its final
// rename commits the transaction. Keep replaced books for manual recovery.
export async function restore<T>(
  files: Snapshot | File,
  install: (source: string, target: string) => T,
  publish: (result: T) => Promise<void>,
  advance?: () => Promise<void>,
) {
  const dir = staging();
  if (files instanceof File) {
    try {
      await extractZip(files, dir);
    } catch (error) {
      if (dir.exists) dir.delete();
      throw new InvalidBackupError(String(error));
    }
  } else stage(files);
  const candidate = toNativePath(new File(dir, LOGBOOK_FILENAME).uri);
  const target = toNativePath(logbookFile().uri);
  const result = install(candidate, candidate);
  swapping = true;
  try {
    active().moveSync(previous());
    staging().moveSync(active());
    await advance?.();
    const retired = new Directory(
      Paths.document,
      advance ? 'logbook-retired' : 'replaced-' + uuid.v4(),
    );
    if (retired.exists) retired.delete();
    previous().moveSync(retired);
  } catch (error) {
    recover();
    await publish(install(target, target));
    throw error;
  } finally {
    swapping = false;
  }
  await publish(result);
}
