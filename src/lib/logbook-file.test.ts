// AI-generated (Codex)
import { afterEach, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
  readFileSync,
  renameSync,
  truncateSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { File } from 'expo-file-system';
import {
  discardReplacedBooks,
  exportBackup,
  isBackup,
  ensureLogbook,
  restore,
  stage,
  stageZip,
} from './logbook-file';
import { equipmentBook, saveEquipment, savePacking } from './equipment-book';
import { limit, snapshot, validate } from '@/models/book-format';
import { archive, unarchive } from '../../tests/harness/backup';
import { checkBook } from './zip-file';
import { readBook } from '../../tests/harness/filesystem';

const root = vi.hoisted(() => ({ path: '' }));
vi.mock('expo', async () => ({ uuid: { v4: (await import('node:crypto')).randomUUID } }));
vi.mock('expo-file-system', async () =>
  (await import('../../tests/harness/filesystem')).filesystem(root),
);
afterEach(() => rmSync(root.path, { recursive: true, force: true }));
function migrate() {
  root.path = mkdtempSync(join(tmpdir(), 'portable-'));
  writeFileSync(join(root.path, 'logbook.ssrf'), 'original');
  writeFileSync(join(root.path, 'private-key'), 'secret');
  ensureLogbook();
  return readBook(join(root.path, 'logbook'));
}
it('migrates once, preserves bytes and excludes unrelated files', () => {
  const original = migrate();
  expect(readFileSync(ensureLogbook(), 'utf8')).toBe('original');
  expect(validate(readBook(join(root.path, 'logbook'))).id).toBe(validate(original).id);
  expect(Object.keys(original)).toHaveLength(4);
});
it('rolls back a failed branch advance and recovers interrupted swaps on startup', async () => {
  const original = migrate();
  const next = snapshot('12345678-1234-4123-a123-123456789abc', strToU8('replacement'));
  const install = (source: string) => readFileSync(source, 'utf8');
  const publish = vi.fn(async (_value: string) => {});
  const advance = async () => {
    throw new Error('branch');
  };
  await expect(
    restore(stage(next), { install, publish, advance, keepOld: true }),
  ).rejects.toThrow('branch');
  expect(publish).toHaveBeenCalledWith('original');
  expect(readBook(join(root.path, 'logbook'))).toEqual(original);
  stage(next);
  renameSync(join(root.path, 'logbook'), join(root.path, 'logbook-previous'));
  renameSync(join(root.path, 'logbook-staging'), join(root.path, 'logbook'));
  ensureLogbook();
  expect(readBook(join(root.path, 'logbook'))).toEqual(original);
  await restore(stage(next), { install, publish });
  expect(readBook(join(root.path, 'logbook'))).toEqual(next);
});

it('keeps no book the diver replaced, and of those a sync replaced the last', async () => {
  const books = [migrate()];
  const install = () => true;
  const publish = async () => {};
  const swap = async (dives: string, keepOld?: boolean) => {
    const book = snapshot('12345678-1234-4123-a123-123456789abc', strToU8(dives));
    books.push(book);
    await restore(stage(book), { install, publish, keepOld });
  };
  const folders = () => readdirSync(root.path).filter((name) => name !== 'private-key').sort();
  await swap('synced', true);
  await swap('synced again', true);
  expect(readBook(join(root.path, 'logbook-retired'))).toEqual(books[1]);
  expect(readBook(join(root.path, 'logbook'))).toEqual(books[2]);
  await swap('opened');
  expect(folders()).toEqual(['logbook', 'logbook.ssrf']);
  expect(readBook(join(root.path, 'logbook'))).toEqual(books[3]);
});

it('removes the books an earlier version kept, and nothing else', () => {
  migrate();
  const old = `replaced-${randomUUID()}`;
  mkdirSync(join(root.path, old, 'attachments'), { recursive: true });
  writeFileSync(join(root.path, old, 'logbook.ssrf'), 'old');
  mkdirSync(join(root.path, 'replaced-parts'));
  const before = readdirSync(root.path);
  discardReplacedBooks();
  expect(readdirSync(root.path)).toEqual(before.filter((name) => name !== old));
});

it('recognizes a complete backup without taking over other ZIP imports', () => {
  const original = migrate();
  const path = join(root.path, 'incoming.zip');
  writeFileSync(path, archive(original));
  expect(isBackup(path)).toBe(true);
  expect({ ...unarchive(new File(path).bytesSync()) }).toEqual(original);
  writeFileSync(path, zipSync({ 'dive.xml': strToU8('<dive/>') }));
  expect(isBackup(path)).toBe(false);
});

it('streams multiple chunks in both directions and rejects corruption before installation', async () => {
  const original = migrate();
  const bytes = new Uint8Array(1100000);
  bytes[1099999] = 42;
  const files = snapshot(validate(original).id, original['logbook.ssrf'], [], [], {
    'attachments/receipts/a.pdf': bytes,
  });
  const zip = new File(root.path, 'backup.zip');
  const install = vi.fn(() => true);
  const publish = async () => {};
  const options = { install, publish };
  await restore(stage(files), options);
  await exportBackup(zip);
  expect({ ...unarchive(zip.bytesSync()) }['attachments/receipts/a.pdf'].at(-1)).toBe(42);
  await restore(stage(original), options);
  await restore(await stageZip(zip), options);
  expect(readBook(join(root.path, 'logbook'))['attachments/receipts/a.pdf'].at(-1)).toBe(42);
  const damaged = zip.bytesSync();
  damaged[700000] ^= 1;
  zip.writeSync(damaged);
  await expect(stageZip(zip)).rejects.toThrow();
  expect(readBook(join(root.path, 'logbook'))['attachments/receipts/a.pdf'].at(-1)).toBe(42);
});
it('takes attachments of any size up to the total', () => {
  expect(limit).toBe(256 * 1024 * 1024);
  const files = migrate();
  const attachment = 'attachments/receipts/a.pdf';
  const dir = stage(
    snapshot(validate(files).id, files['logbook.ssrf'], [], [], { [attachment]: new Uint8Array(1) }),
  );
  const path = join(root.path, 'logbook-staging', attachment);
  truncateSync(path, 33 * 1024 * 1024);
  expect(checkBook(dir)).toContain(attachment);
  truncateSync(path, limit);
  expect(() => checkBook(dir)).toThrow(/oversized/);
});

function receipt(name: string, bytes: Uint8Array | string) {
  const path = join(root.path, name);
  writeFileSync(path, bytes);
  return new File(path);
}
it('saves inventory and attachments together and refuses stale drafts', async () => {
  const original = migrate();
  const book = equipmentBook();
  const id = validate(original).id;
  const path = 'attachments/receipts/a.pdf';
  const items = [
    {
      id,
      name: 'Wing',
      status: 'retired' as const,
      services: [{ date: '2025-01-01', cost: '42', notes: 'Valve' }],
      files: [path],
    },
  ];
  const configurations = [{ id, name: 'Travel', itemIds: [id] }];
  await saveEquipment(book, { items, configurations }, { [path]: receipt('in.pdf', 'receipt') });
  const saved = equipmentBook();
  expect(saved.items).toEqual(items);
  expect(saved.configurations).toEqual(configurations);
  expect(saved.attachments).toEqual([path]);
  expect(readBook(join(root.path, 'logbook'))['logbook.ssrf']).toEqual(original['logbook.ssrf']);
  // The draft was made against the book before the first save.
  await expect(saveEquipment(book, { items: [], configurations: [] })).rejects.toThrow();
  const zip = new File(join(root.path, 'equipment.zip'));
  await exportBackup(zip);
  expect(unarchive(zip.bytesSync())).toEqual(readBook(join(root.path, 'logbook')));
});
it('changes metadata without rewriting the SSRF or existing payloads', async () => {
  migrate();
  const id = '12345678-1234-4123-a123-123456789abc';
  const photo = 'attachments/equipment/p.jpg';
  await saveEquipment(
    equipmentBook(),
    { items: [{ id, name: 'Wing', files: [photo] }], configurations: [] },
    { [photo]: receipt('p.jpg', 'jpeg') },
  );
  const ssrf = join(root.path, 'logbook', 'logbook.ssrf');
  const payload = join(root.path, 'logbook', photo);
  const before = [statSync(ssrf).ino, statSync(payload).ino, statSync(ssrf).mtimeMs];
  await saveEquipment(equipmentBook(), {
    items: [{ id, name: 'Renamed', files: [photo] }],
    configurations: [],
  });
  expect([statSync(ssrf).ino, statSync(payload).ino, statSync(ssrf).mtimeMs]).toEqual(before);
  // Dropping the photo removes its payload and its manifest entry.
  await saveEquipment(equipmentBook(), { items: [{ id, name: 'Renamed' }], configurations: [] });
  expect(existsSync(payload)).toBe(false);
  expect(equipmentBook().attachments).toEqual([]);
  expect(validate(readBook(join(root.path, 'logbook'))).paths).toHaveLength(4);
});
it('refuses an oversized pick before copying anything', async () => {
  migrate();
  const id = '12345678-1234-4123-a123-123456789abc';
  const photo = 'attachments/equipment/big.jpg';
  const big = receipt('big.jpg', 'x');
  Object.defineProperty(big, 'size', { value: 300 * 1024 * 1024 });
  await expect(
    saveEquipment(
      equipmentBook(),
      { items: [{ id, name: 'Wing', files: [photo] }], configurations: [] },
      { [photo]: big },
    ),
  ).rejects.toThrow('size limit');
  expect(existsSync(join(root.path, 'logbook', photo))).toBe(false);
  expect(equipmentBook().items).toEqual([]);
});
it('reads a book whose manifest lists a missing payload, and still saves it', async () => {
  migrate();
  const id = '12345678-1234-4123-a123-123456789abc';
  const photo = 'attachments/equipment/p.jpg';
  await saveEquipment(
    equipmentBook(),
    { items: [{ id, name: 'Wing', files: [photo] }], configurations: [] },
    { [photo]: receipt('p.jpg', 'jpeg') },
  );
  rmSync(join(root.path, 'logbook', photo));
  const book = equipmentBook();
  expect(book.items[0].files).toEqual([photo]);
  await saveEquipment(book, { items: [{ ...book.items[0], name: 'Kept' }], configurations: [] });
  expect(equipmentBook().items[0].name).toBe('Kept');
});
it('finishes or discards a metadata replacement cut short', async () => {
  migrate();
  const dir = join(root.path, 'logbook');
  const id = '12345678-1234-4123-a123-123456789abc';
  const next = (items: { id: string; name: string }[]) =>
    snapshot(id, strToU8('x'), items)['equipment.json'];
  // Crash after the old file was deleted: the complete .next is promoted.
  rmSync(join(dir, 'equipment.json'));
  writeFileSync(join(dir, 'equipment.json.next'), next([{ id, name: 'Promoted' }]));
  ensureLogbook();
  expect(equipmentBook().items).toEqual([{ id, name: 'Promoted' }]);
  // Crash while writing .next: the original stays and the partial file goes.
  writeFileSync(join(dir, 'equipment.json.next'), '{"version":1,"ite');
  ensureLogbook();
  expect(existsSync(join(dir, 'equipment.json.next'))).toBe(false);
  expect(equipmentBook().items).toEqual([{ id, name: 'Promoted' }]);
});

it('protects packing writes and retains trips through inventory edits', async () => {
  migrate();
  const book = equipmentBook();
  const packing = [
    {
      id: book.id,
      name: 'Sea',
      template: false,
      lines: [{ label: 'Boots', gear: book.id, section: 'Suit', packed: true }],
    },
  ];
  await expect(
    savePacking(book, packing, () => {
      throw Error('locked');
    }),
  ).rejects.toThrow('locked');
  const committed = await savePacking(book, packing);
  expect(committed).toEqual(equipmentBook());
  await expect(savePacking(book, [])).rejects.toThrow('changed');
  await saveEquipment(equipmentBook(), { items: [], configurations: [] });
  expect(equipmentBook().packing).toEqual(packing);
});
