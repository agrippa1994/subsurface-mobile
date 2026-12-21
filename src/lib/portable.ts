import type { Packing } from './packing';
// AI-generated (Codex)
import { strFromU8, strToU8, zipSync } from 'fflate';

export type Snapshot = Record<string, Uint8Array>;
export const attributes = [
  'category',
  'manufacturer',
  'model',
  'serial',
  'purchase',
  'price',
  'currency',
  'notes',
  'due',
  'interval',
  'suit',
  'weight',
  'cylinder',
] as const;
export const statuses = ['owned', 'rented', 'borrowed', 'retired', 'sold', 'archived'] as const;
export type Attribute = (typeof attributes)[number];
export type Status = (typeof statuses)[number];
export type Service = { date: string; cost: string; notes: string };
/** What equipment and configurations share: a stable UUID and a display name. */
export type Identity = { id: string; name: string };
export type Equipment = Identity & {
  status?: Status;
  services?: Service[];
  files?: string[];
} & Partial<Record<Attribute, string>>;
/** A named set of items, copied onto dives as individual references. */
export type Configuration = Identity & { itemIds: string[] };
export function dateOk(s: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(s) &&
    Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().startsWith(s)
  );
}
export function money(s: string) {
  return !s || (/^\d+(?:\.\d+)?$/.test(s) && Number.isFinite(Number(s)));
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
export const limit = 256 * 1024 * 1024;
const mapping = {
  dives: 'logbook.ssrf',
  equipment: 'equipment.json',
  configurations: 'configurations.json',
};
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const attachment =
  /^attachments\/(receipts|equipment|certificates)\/[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*$/;

function check(ok: unknown): asserts ok {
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
    'manifest.json': encodeManifest(id, paths),
    'logbook.ssrf': dives,
    'equipment.json': encodeEquipment(items),
    'configurations.json': encodeConfigurations(configurations),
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
  const paths = ['manifest.json', ...Object.values(mapping), ...m.attachments] as string[];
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
  const m = manifest(files['manifest.json']);
  check(
    Object.keys(files).length === m.paths.length &&
      m.paths.every((p) => files[p] instanceof Uint8Array),
  );
  check(files['logbook.ssrf'].length);
  decodeEquipment(files['equipment.json'], m.paths);
  decodeConfigurations(files['configurations.json']);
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

export function archive(files: Snapshot) {
  validate(files);
  check(Object.values(files).reduce((n, b) => n + b.length, 0) <= limit);
  return zipSync({ 'manifest.json': files['manifest.json'], ...files }, { level: 0 });
}

// Version 1 uses STORE only. Verify both directories and CRC before exposing
// any entry. No extraction to disk and no allocation based on declared sizes.
export const archiveLimit = limit + 150000;
const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let v = index;
  for (let i = 0; i < 8; i++) v = (v >>> 1) ^ (v & 1 ? 0xedb88320 : 0);
  return v;
});
export function crcUpdate(crc: number, data: Uint8Array) {
  for (let j = 0; j < data.length; j++) crc = (crc >>> 8) ^ crcTable[(crc ^ data[j]) & 255];
  return crc;
}

export type RangeReader = (start: number, length: number) => Uint8Array;
export function zipIndex(length: number, read: RangeReader) {
  check(length >= 22 && length <= archiveLimit);
  const end = length - 22;
  const view = (i: number, n: number) => {
    check(i >= 0 && i + n <= length);
    const bytes = read(i, n);
    check(bytes.length === n);
    return new DataView(bytes.buffer, bytes.byteOffset, n);
  };
  const u = (i: number) => view(i, 4).getUint32(0, true);
  const s = (i: number) => view(i, 2).getUint16(0, true);
  const count = s(end + 10);
  let c = u(end + 16),
    l = 0;
  check(
    u(end) === 0x06054b50 &&
      !u(end + 4) &&
      !s(end + 20) &&
      count === s(end + 8) &&
      count <= 256 &&
      c + u(end + 12) === end,
  );
  const entries = new Map<string, { start: number; size: number; crc: number }>();
  let total = 0;
  for (let i = 0; i < count; i++) {
    check(u(c) === 0x02014b50 && u(l) === 0x04034b50 && u(c + 42) === l);
    const n = s(c + 28),
      size = u(c + 24);
    check(
      n <= 200 &&
        n === s(l + 26) &&
        !u(c + 8) &&
        !u(l + 6) &&
        !s(l + 28) &&
        !u(c + 30) &&
        !s(c + 34),
    );
    check(
      size === u(c + 20) &&
        size === u(l + 18) &&
        size === u(l + 22) &&
        l + 30 + n + size <= u(end + 16),
    );
    const name = strFromU8(read(c + 46, n));
    check(!entries.has(name) && name === strFromU8(read(l + 30, n)));
    check(u(c + 16) === u(l + 14) && (total += size) <= limit);
    l += 30 + n;
    entries.set(name, { start: l, size, crc: u(c + 16) });
    l += size;
    c += 46 + n;
  }
  check(c === end && l === u(end + 16));
  return entries;
}

export function unarchive(bytes: Uint8Array): Snapshot {
  const entries = zipIndex(bytes.length, (i, n) => bytes.subarray(i, i + n));
  const files: Snapshot = Object.create(null);
  for (const [name, { start, size, crc }] of entries) {
    const data = bytes.subarray(start, start + size);
    check(~crcUpdate(-1, data) >>> 0 === crc);
    files[name] = data;
  }
  validate(files);
  return files;
}

export function validatePacking(lists: Packing[]) {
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

export function emptyMetadata(files: Snapshot) {
  if (Object.keys(files).length !== 4) return false;
  const { configurations, packing } = decodeConfigurations(files['configurations.json']);
  return (
    !configurations.length &&
    !packing.length &&
    !decodeEquipment(files['equipment.json'], []).length
  );
}
