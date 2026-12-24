// AI-generated (Claude)
// What the logbook holds beside the dives: equipment, configurations, packing lists and the
// files attached to them. Read as one, and saved without touching the dives.

import { File } from 'expo-file-system';
import { strFromU8 } from 'fflate';

import { discard, makeParent } from './files';
import { bookDirectory, replaceBookFile, storageQueue } from './logbook-file';
import {
  BOOK,
  decodeConfigurations,
  decodeEquipment,
  encodeConfigurations,
  encodeEquipment,
  encodeManifest,
  limit,
  manifest,
} from '@/models/book-format';
import type { Configuration, Equipment } from '@/models/inventory';
import type { Packing } from '@/models/packing';

export type EquipmentBook = {
  /** The three metadata files as read, to detect a concurrent change. */
  revision: string;
  id: string;
  attachments: string[];
  items: Equipment[];
  packing: Packing[];
  configurations: Configuration[];
};

const inBook = (path: string) => new File(bookDirectory(), path);

/** Equipment metadata, decoded and validated. Payloads are never read. */
export function equipmentBook(): EquipmentBook {
  return readEquipment().book;
}

function readEquipment() {
  const m = inBook(BOOK.manifest).bytesSync();
  const equipment = inBook(BOOK.equipment).bytesSync();
  const configurations = inBook(BOOK.configurations).bytesSync();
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
 * replaced on its own (see `replaceBookFile`), in an order that leaves a valid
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
      const source = added[path] ?? inBook(path);
      if (source.exists) total += source.size ?? 0;
    }
    total +=
      equipment.length +
      configurations.length -
      sizeOf(BOOK.equipment) -
      sizeOf(BOOK.configurations);
    if (total > limit) throw new Error('Backup size limit');

    const copied: File[] = [];
    try {
      for (const path of additions) {
        const dest = inBook(path);
        makeParent(dest);
        added[path].copySync(dest);
        copied.push(dest);
      }
      replaceBookFile(BOOK.manifest, unionManifest);
    } catch (error) {
      copied.forEach(discard);
      throw error;
    }
    replaceBookFile(BOOK.equipment, equipment);
    replaceBookFile(BOOK.configurations, configurations);
    replaceBookFile(BOOK.manifest, finalManifest);
    removed.forEach((path) => discard(inBook(path)));
  });
}

function sizeOf(path: string) {
  return inBook(path).size ?? 0;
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
    const total = [BOOK.manifest, BOOK.equipment, BOOK.dives, ...current.attachments].reduce(
      (n, path) => n + sizeOf(path),
      bytes.length,
    );
    if (total > limit) throw Error('Backup size limit');
    replaceBookFile(BOOK.configurations, bytes);
    return { ...current, ...decoded, revision: revisionFor(bytes) };
  });
}
