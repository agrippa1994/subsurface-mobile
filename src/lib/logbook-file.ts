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

// What `restore` puts in place of the logbook is laid out beside it first, one way or
// another, and checked there.

/** The files of a book. */
export function stage(files: Snapshot): Directory {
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

/** A backup. Throws an `InvalidBackupError` if it is none, or damaged. */
export async function stageZip(zip: File): Promise<Directory> {
  const dir = staging();
  try {
    await extractZip(zip, dir);
  } catch (error) {
    discard(dir);
    throw new InvalidBackupError(String(error));
  }
  return dir;
}

/** A folder with a book in it, which is used up. */
export function stageFolder(book: Directory): Directory {
  const dir = staging();
  if (book.uri !== dir.uri) {
    discard(dir);
    // Through an object of its own: a move changes where the moved one points.
    new Directory(book.uri).moveSync(dir);
  }
  checkBook(staging());
  return staging();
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

/** Where the book goes that another one took the place of. */
const retired = () => new Directory(Paths.document, 'logbook-retired');

/**
 * Puts a staged book in place of the logbook. Before anything is moved, `install` loads its
 * dives; `publish` tells what was loaded, in the end. A pending previous directory is the
 * rollback journal: only its rename commits the transaction, and a deletion, which can be
 * cut short, comes after that.
 */
export async function restore<T>(
  staged: Directory,
  {
    install,
    publish,
    advance,
    keepOld = false,
  }: {
    install: (source: string, target: string) => T | Promise<T>;
    publish: (result: T) => Promise<void>;
    /** Has to succeed as well, such as moving the Git branch along. */
    advance?: () => Promise<void>;
    /** Until the next one is replaced. Nobody can open it in the app, so only a sync does. */
    keepOld?: boolean;
  },
): Promise<void> {
  const candidate = toNativePath(new File(staged, BOOK.dives).uri);
  const target = toNativePath(logbookFile().uri);
  const result = await install(candidate, candidate);
  swapping = true;
  try {
    active().moveSync(previous());
    staged.moveSync(active());
    await advance?.();
    discard(retired());
    previous().moveSync(retired());
  } catch (error) {
    recover();
    await publish(await install(target, target));
    throw error;
  } finally {
    swapping = false;
  }
  await publish(result);
  if (!keepOld) discard(retired());
}

/**
 * Earlier versions kept every book that opening another one replaced, in a folder of its own
 * that nothing in the app led to. To be called once the logbook has loaded.
 */
export function discardReplacedBooks(): void {
  try {
    for (const entry of new Directory(Paths.document).list()) {
      if (entry instanceof Directory && /^replaced-[0-9a-f-]{36}$/.test(entry.name)) {
        discard(entry);
      }
    }
  } catch {
    // What is left goes at the next start: no reason not to show the logbook.
  }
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
