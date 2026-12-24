// AI-generated (Claude)
// The files of a logbook: a manifest, the dives, and what the app keeps beside them. How each
// is written, and what is taken for one. Reading and writing them is src/lib's.

import { strFromU8, strToU8 } from 'fflate';

import {
  attributes,
  dateOk,
  money,
  statuses,
  type Configuration,
  type Equipment,
  type Identity,
} from './inventory';
import type { Packing } from './packing';

/** A book's files, by their path in it. */
export type Snapshot = Record<string, Uint8Array>;

/** What a book may take in all. */
export const limit = 256 * 1024 * 1024;
/** The files every book has. What else is in it, its attachments, the manifest lists. */
export const BOOK = {
  manifest: 'manifest.json',
  dives: 'logbook.ssrf',
  equipment: 'equipment.json',
  configurations: 'configurations.json',
} as const;
/** As the manifest names them. */
const mapping = {
  dives: BOOK.dives,
  equipment: BOOK.equipment,
  configurations: BOOK.configurations,
};
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const attachment =
  /^attachments\/(receipts|equipment|certificates)\/[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*$/;

export function check(ok: unknown): asserts ok {
  if (!ok) throw new Error('Invalid or unsupported Subsurface Mobile backup');
}
function fields(value: object, expected: string[]) {
  check(
    Object.keys(value).length === expected.length &&
      expected.every((k) => Object.prototype.hasOwnProperty.call(value, k)),
  );
}
function json(value: unknown) {
  return strToU8(JSON.stringify(value, null, 2) + '\n');
}
function sorted<T extends Identity>(items: T[]) {
  return [...items].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export function snapshot(
  id: string,
  dives: Uint8Array,
  items: Equipment[] = [],
  configurations: Configuration[] = [],
  attachments: Snapshot = {},
): Snapshot {
  const paths = Object.keys(attachments).sort();
  const files: Snapshot = {
    [BOOK.manifest]: encodeManifest(id, paths),
    [BOOK.dives]: dives,
    [BOOK.equipment]: encodeEquipment(items),
    [BOOK.configurations]: encodeConfigurations(configurations),
  };
  for (const path of paths) files[path] = attachments[path];
  validate(files);
  return files;
}

export function manifest(bytes: Uint8Array) {
  check(bytes && bytes.length <= 65536);
  const m = JSON.parse(strFromU8(bytes));
  fields(m, ['format', 'version', 'id', 'files', 'attachments']);
  fields(m.files, Object.keys(mapping));
  check(
    m.format === 'subsurface-mobile' &&
      m.version === 1 &&
      typeof m.id === 'string' &&
      uuid.test(m.id),
  );
  check(Object.entries(mapping).every(([k, v]) => m.files[k] === v));
  check(
    Array.isArray(m.attachments) &&
      m.attachments.length <= 252 &&
      m.attachments.every(
        (p: unknown) => typeof p === 'string' && p.length <= 200 && attachment.test(p),
      ),
  );
  const paths = [BOOK.manifest, ...Object.values(mapping), ...m.attachments] as string[];
  check(new Set(paths.map((p) => p.toLowerCase())).size === paths.length);
  return { id: m.id as string, paths };
}

function rows(bytes: Uint8Array, key: 'items' | 'configurations') {
  check(bytes && bytes.length <= 8 * 1024 * 1024);
  const data = JSON.parse(strFromU8(bytes));
  if (key === 'configurations' && 'packing' in data) {
    fields(data, ['version', key, 'packing']);
    validatePacking(data.packing);
  } else fields(data, ['version', key]);
  check(data.version === 1 && Array.isArray(data[key]));
  const ids = new Set<string>();
  for (const row of data[key]) {
    check(
      row &&
        typeof row.id === 'string' &&
        uuid.test(row.id) &&
        !ids.has(row.id) &&
        typeof row.name === 'string',
    );
    ids.add(row.id);
  }
  return { rows: data[key] as Identity[], packing: (data.packing ?? []) as Packing[] };
}

/** equipment.json, checked against the attachment paths the manifest declares. */
export function decodeEquipment(bytes: Uint8Array, paths: readonly string[]): Equipment[] {
  const items = rows(bytes, 'items').rows as Equipment[];
  for (const item of items) validateEquipment(item, paths);
  return items;
}

/** configurations.json. Item ids may name items this logbook no longer has. */
export function decodeConfigurations(bytes: Uint8Array) {
  const { rows: entries, packing } = rows(bytes, 'configurations');
  const configs = entries as Configuration[];
  for (const row of configs) {
    fields(row, ['id', 'name', 'itemIds']);
    check(
      Array.isArray(row.itemIds) &&
        row.itemIds.every((id: unknown) => typeof id === 'string' && uuid.test(id)) &&
        new Set(row.itemIds).size === row.itemIds.length,
    );
  }
  return { configurations: configs, packing };
}

export function validate(files: Snapshot) {
  const m = manifest(files[BOOK.manifest]);
  check(
    Object.keys(files).length === m.paths.length &&
      m.paths.every((p) => files[p] instanceof Uint8Array),
  );
  check(files[BOOK.dives].length);
  decodeEquipment(files[BOOK.equipment], m.paths);
  decodeConfigurations(files[BOOK.configurations]);
  return m;
}

/** Serialized metadata, in the form `snapshot` writes. */
export function encodeEquipment(items: Equipment[]) {
  return json({ version: 1, items: sorted(items) });
}
export function encodeConfigurations(configurations: Configuration[], packing: Packing[] = []) {
  return json({
    version: 1,
    ...(packing.length ? { packing } : {}),
    configurations: sorted(configurations).map(({ id, name, itemIds }) => ({
      id,
      name,
      itemIds: [...itemIds].sort(),
    })),
  });
}
export function encodeManifest(id: string, attachments: readonly string[]) {
  const paths = [...attachments].sort();
  check(paths.every((path) => attachment.test(path)));
  return json({ format: 'subsurface-mobile', version: 1, id, files: mapping, attachments: paths });
}

function validateEquipment(row: Equipment, paths: readonly string[]) {
  check(
    Object.keys(row).every((k) =>
      ['id', 'name', 'status', 'services', 'files', ...attributes].includes(k),
    ),
  );
  for (const k of attributes) check(!(k in row) || typeof row[k] === 'string');
  check(!('status' in row) || statuses.includes(row.status!));
  check(
    (!row.purchase || dateOk(row.purchase)) &&
      (!row.due || dateOk(row.due)) &&
      money(row.price ?? '') &&
      (!row.interval || /^[1-9]\d{0,7}$/.test(row.interval)),
  );
  if ('services' in row) {
    check(Array.isArray(row.services));
    for (const s of row.services) {
      fields(s, ['date', 'cost', 'notes']);
      check(
        typeof s.date === 'string' &&
          dateOk(s.date) &&
          typeof s.cost === 'string' &&
          money(s.cost) &&
          typeof s.notes === 'string',
      );
    }
  }
  if ('files' in row)
    check(
      Array.isArray(row.files) &&
        row.files.every(
          (p) =>
            typeof p === 'string' &&
            /^attachments\/(equipment|receipts)\//.test(p) &&
            paths.includes(p),
        ),
    );
}

function validatePacking(lists: Packing[]) {
  check(Array.isArray(lists));
  const ids = new Set<string>();
  const validId = (v: string) => typeof v === 'string' && uuid.test(v);
  for (const list of lists) {
    fields(list, ['id', 'name', 'template', 'lines']);
    check(
      validId(list.id) &&
        !ids.has(list.id) &&
        typeof list.name === 'string' &&
        list.name.trim() &&
        typeof list.template === 'boolean' &&
        Array.isArray(list.lines),
    );
    ids.add(list.id);
    for (const l of list.lines) {
      fields(l, ['label', 'section', 'packed', ...('gear' in l ? ['gear'] : [])]);
      check(
        typeof l.label === 'string' &&
          l.label.trim() &&
          typeof l.section === 'string' &&
          typeof l.packed === 'boolean' &&
          !(list.template && l.packed) &&
          (!('gear' in l) || validId(l.gear!)),
      );
    }
  }
}
