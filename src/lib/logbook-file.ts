// AI-generated (Claude)
// Where the logbook lives on the device.
//
// The SSRF file is the source of truth (see docs/tasks/00-overview-and-
// conventions.md): there is no database, the app keeps one working logbook in
// its documents directory and the native module re-serializes to it on every
// mutation. Documents survives app updates and is what iTunes/Files share when
// that gets switched on.

import { checkBook, extractZip, writeZip } from './zip-file';
import { strToU8, strFromU8 } from 'fflate';
import { fromNativePath, toNativePath } from './native-path';
import type { Packing } from '@/models/packing';
import { uuid } from 'expo';
import {
  validate,
  decodeConfigurations,
  decodeEquipment,
  encodeConfigurations,
  encodeEquipment,
  encodeManifest,
  manifest,
  snapshot,
  type Configuration,
  type Equipment,
  limit,
  archiveLimit,
  unarchive,
  type Snapshot,
} from '@/models/portable';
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
  if (active().exists) recoverMetadata();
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

/** Where the logbook is. Not to be written to: see `saveEquipment` and `restore`. */
export function bookDirectory(): Directory {
  return active();
}

// Our writer always puts the manifest first. Other ZIPs include Suunto
// imports and must continue to reach the existing format detector.
export function isBackup(path: string) {
  const file = new File(fromNativePath(path));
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
  const file = new File(fromNativePath(path));
  if (file.size > archiveLimit) throw new Error('Backup exceeds size limit');
  return unarchive(file.bytesSync());
}

export class InvalidBackupError extends Error {}

/** Copies the logbook as it is on disk, natively: attachments never pass through JS. */
function copyBook(dir: Directory) {
  if (dir.exists) dir.delete();
  dir.create();
  for (const name of manifest(new File(active(), 'manifest.json').bytesSync()).paths) {
    const f = new File(dir, name);
    if (!f.parentDirectory.exists) f.parentDirectory.create({ intermediates: true });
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
    if (dir.exists) dir.delete();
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
      if (dir.exists) dir.delete();
      throw new InvalidBackupError(String(error));
    }
  } else if (files instanceof Directory) {
    if (files.uri !== dir.uri) {
      if (dir.exists) dir.delete();
      // Through an object of its own: a move changes where the moved one points.
      new Directory(files.uri).moveSync(dir);
    }
    checkBook(staging());
  } else stage(files);
  const candidate = toNativePath(new File(staging(), LOGBOOK_FILENAME).uri);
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
    if (retired.exists) retired.delete();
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

export type EquipmentBook = {
  /** The three metadata files as read, to detect a concurrent change. */
  revision: string;
  id: string;
  attachments: string[];
  items: Equipment[];
  packing: Packing[];
  configurations: Configuration[];
};

const METADATA = ['manifest.json', 'equipment.json', 'configurations.json'] as const;

/** Equipment metadata, decoded and validated. Payloads are never read. */
export function equipmentBook(): EquipmentBook {
  return readEquipment().book;
}
function readEquipment() {
  const [m, equipment, configurations] = METADATA.map((name) =>
    new File(active(), name).bytesSync(),
  );
  const { id, paths } = manifest(m);
  const revisionFor = (bytes: Uint8Array) =>
    [m, equipment, bytes].map((value) => strFromU8(value)).join('\0');
  const book: EquipmentBook = {
    revision: revisionFor(configurations),
    id,
    attachments: paths.filter((path) => path.startsWith('attachments/')),
    items: decodeEquipment(equipment, paths),
    ...decodeConfigurations(configurations),
  };
  return { book, revisionFor };
}

const OWNED_ATTACHMENT = /^attachments\/(equipment|receipts)\//;

/**
 * Writes changed equipment metadata. `added` maps new attachment paths to the
 * picked files, which are checked for size and copied straight to disk.
 *
 * No step rewrites the SSRF or an existing payload. Each metadata file is
 * replaced on its own (see `replaceFile`), in an order that leaves a valid
 * book after every step: new payloads, a manifest listing old and new, the
 * items, the configurations, the final manifest, and only then removal of
 * payloads nothing refers to any more.
 */
export function saveEquipment(
  base: EquipmentBook,
  next: Pick<EquipmentBook, 'items' | 'configurations'>,
  added: Record<string, File> = {},
  beforeWrite?: () => void,
) {
  return storageQueue(async () => {
    beforeWrite?.();
    const current = equipmentBook();
    if (current.revision !== base.revision) throw new Error('Logbook changed');
    const referenced = new Set(next.items.flatMap((item) => item.files ?? []));
    const additions = Object.keys(added).filter((path) => referenced.has(path));
    if (additions.some((path) => current.attachments.includes(path)))
      throw new Error('Attachment exists');
    const removed = current.attachments.filter(
      (path) => OWNED_ATTACHMENT.test(path) && !referenced.has(path),
    );
    const final = [...current.attachments.filter((p) => !removed.includes(p)), ...additions];
    const union = [...current.attachments, ...additions];
    // Validate everything, sizes included, before the first byte is written.
    const equipment = encodeEquipment(next.items);
    const configurations = encodeConfigurations(next.configurations, current.packing);
    const finalManifest = encodeManifest(current.id, final);
    const unionManifest = encodeManifest(current.id, union);
    decodeEquipment(equipment, manifest(finalManifest).paths);
    decodeConfigurations(configurations);
    manifest(unionManifest);
    let total = 0;
    for (const path of manifest(finalManifest).paths) {
      const source = added[path] ?? new File(active(), path);
      if (source.exists) total += source.size ?? 0;
    }
    total +=
      equipment.length +
      configurations.length -
      sizeOf('equipment.json') -
      sizeOf('configurations.json');
    if (total > limit) throw new Error('Backup size limit');

    const copied: File[] = [];
    try {
      for (const path of additions) {
        const dest = new File(active(), path);
        if (!dest.parentDirectory.exists) dest.parentDirectory.create({ intermediates: true });
        added[path].copySync(dest);
        copied.push(dest);
      }
      replaceFile('manifest.json', unionManifest);
    } catch (error) {
      for (const file of copied) if (file.exists) file.delete();
      throw error;
    }
    replaceFile('equipment.json', equipment);
    replaceFile('configurations.json', configurations);
    replaceFile('manifest.json', finalManifest);
    for (const path of removed) {
      const file = new File(active(), path);
      if (file.exists) file.delete();
    }
  });
}

function sizeOf(name: string) {
  return new File(active(), name).size ?? 0;
}

/**
 * Replaces one metadata file. The new bytes land in `<name>.next` first; the
 * old file is deleted and the new one renamed into place. `recoverMetadata`
 * finishes a replacement cut short between those two steps.
 */
function replaceFile(name: string, data: Uint8Array) {
  const next = new File(active(), name + '.next');
  if (next.exists) next.delete();
  next.writeSync(data);
  const file = new File(active(), name);
  if (file.exists) file.delete();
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

// Checking an item must never rewrite the inventory or collect attachments.
export function savePacking(
  base: EquipmentBook,
  packing: Packing[],
  beforeWrite?: () => void,
) {
  return storageQueue(async () => {
    beforeWrite?.();
    const { book: current, revisionFor } = readEquipment();
    if (current.revision !== base.revision) throw Error('Logbook changed');
    const bytes = encodeConfigurations(current.configurations, packing);
    const decoded = decodeConfigurations(bytes);
    const total = [
      'manifest.json',
      'equipment.json',
      'logbook.ssrf',
      ...current.attachments,
    ].reduce((n, path) => n + sizeOf(path), bytes.length);
    if (total > limit) throw Error('Backup size limit');
    replaceFile('configurations.json', bytes);
    return { ...current, ...decoded, revision: revisionFor(bytes) };
  });
}
