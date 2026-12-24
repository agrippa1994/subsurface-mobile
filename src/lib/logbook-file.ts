// AI-generated (Claude)
// Where the logbook lives on the device.
//
// The SSRF file is the source of truth (see docs/tasks/00-overview-and-
// conventions.md): there is no database, the app keeps one working logbook in
// its documents directory and the native module re-serializes to it on every
// mutation. Documents survives app updates and is what iTunes/Files share when
// that gets switched on.

import { uuid } from 'expo';
import { Directory, File, FileMode, Paths } from 'expo-file-system';
import { strToU8 } from 'fflate';

import { discard, makeParent } from './files';
import { fromNativePath, toNativePath } from './native-path';
import { serialQueue } from './serial';
import { checkBook, extractZip, writeZip } from './zip-file';
import { BOOK, manifest, snapshot, validate, type Snapshot } from '@/models/book-format';

/** The working logbook. Everything the user imports is merged into this file. */
export function logbookFile(): File {
  return new File(active(), BOOK.dives);
}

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
  discard(dir);
  dir.create();
  for (const [path, data] of Object.entries(files)) {
    const file = new File(dir, path);
    makeParent(file);
    file.writeSync(data);
  }
  return dir;
}

function recover() {
  if (!previous().exists) return;
  discard(active());
  previous().moveSync(active());
}

let swapping = false;
export function ensureLogbook(): string {
  if (!swapping) recover();
  if (active().exists) recoverMetadata();
  if (!active().exists) {
    const legacy = new File(Paths.document, BOOK.dives);
    // Copy directly so the ZIP limit never blocks a large legacy installation.
    const dir = stage(snapshot(uuid.v4(), strToU8(EMPTY_LOGBOOK)));
    if (legacy.exists) {
      new File(dir, BOOK.dives).delete();
      legacy.copySync(new File(dir, BOOK.dives));
    }
    dir.moveSync(active());
  }
  const target = logbookFile();
  if (!target.exists) throw new Error(`Missing ${BOOK.dives}`);
  return toNativePath(target.uri);
}

/** Where the logbook is. Not to be written to: see `replaceBookFile` and `restore`. */
export function bookDirectory(): Directory {
  return active();
}

// Our writer always puts the manifest first. Other ZIPs include Suunto
// imports and must continue to reach the existing format detector.
export function isBackup(path: string) {
  const file = new File(fromNativePath(path));
  const nameEnds = 30 + BOOK.manifest.length;
  if (file.size < nameEnds) return false;
  const handle = file.open(FileMode.ReadOnly);
  try {
    const header = handle.readBytesSync(nameEnds);
    return (
      header[0] === 80 &&
      header[1] === 75 &&
      header[2] === 3 &&
      header[3] === 4 &&
      header[26] === BOOK.manifest.length &&
      header[27] === 0 &&
      String.fromCharCode(...header.subarray(30)) === BOOK.manifest
    );
  } finally {
    handle.close();
  }
}

export class InvalidBackupError extends Error {}

/** Copies the logbook as it is on disk, natively: attachments never pass through JS. */
function copyBook(dir: Directory) {
  discard(dir);
  dir.create();
  for (const name of manifest(new File(active(), BOOK.manifest).bytesSync()).paths) {
    const f = new File(dir, name);
    makeParent(f);
    new File(active(), name).copySync(f);
  }
}

/** A copy of the logbook for work that must not see later edits. The caller deletes it. */
export function freezeBook(): Directory {
  const dir = staging();
  copyBook(dir);
  return dir;
}

export async function exportBackup(dest: File) {
  const dir = freezeBook();
  try {
    await writeZip(dir, dest);
  } finally {
    discard(dir);
  }
}

// A pending previous directory is the rollback journal. Only its final
// rename commits the transaction. Keep replaced books for manual recovery.
export async function restore<T>(
  /** The book's files, a ZIP of them, or a directory holding them, which is used up. */
  files: Snapshot | File | Directory,
  install: (source: string, target: string) => T | Promise<T>,
  publish: (result: T) => Promise<void>,
  advance?: () => Promise<void>,
) {
  const dir = staging();
  if (files instanceof File) {
    try {
      await extractZip(files, dir);
    } catch (error) {
      discard(dir);
      throw new InvalidBackupError(String(error));
    }
  } else if (files instanceof Directory) {
    if (files.uri !== dir.uri) {
      discard(dir);
      // Through an object of its own: a move changes where the moved one points.
      new Directory(files.uri).moveSync(dir);
    }
    checkBook(staging());
  } else stage(files);
  const candidate = toNativePath(new File(staging(), BOOK.dives).uri);
  const target = toNativePath(logbookFile().uri);
  const result = await install(candidate, candidate);
  swapping = true;
  try {
    active().moveSync(previous());
    staging().moveSync(active());
    await advance?.();
    const retired = new Directory(
      Paths.document,
      advance ? 'logbook-retired' : 'replaced-' + uuid.v4(),
    );
    discard(retired);
    previous().moveSync(retired);
  } catch (error) {
    recover();
    await publish(await install(target, target));
    throw error;
  } finally {
    swapping = false;
  }
  await publish(result);
}

/** The files kept beside the dives, which change without the dives. */
const METADATA = [BOOK.manifest, BOOK.equipment, BOOK.configurations] as const;

/**
 * Replaces one of them. The new bytes land in `<name>.next` first; the old file is
 * deleted and the new one renamed into place. `recoverMetadata` finishes a replacement
 * cut short between those two steps.
 */
export function replaceBookFile(name: (typeof METADATA)[number], data: Uint8Array) {
  const next = new File(active(), name + '.next');
  discard(next);
  next.writeSync(data);
  const file = new File(active(), name);
  discard(file);
  next.moveSync(file);
}

/** A `.next` with its original gone is complete; one beside it never committed. */
function recoverMetadata() {
  for (const name of METADATA) {
    const next = new File(active(), name + '.next');
    if (!next.exists) continue;
    const file = new File(active(), name);
    if (file.exists) next.delete();
    else next.moveSync(file);
  }
}
