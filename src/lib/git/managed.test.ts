// AI-generated (Codex)
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { Directory, File } from 'expo-file-system';
import { strToU8 } from 'fflate';
import { readBook } from '../../../tests/harness/filesystem';
import { encodeConfigurations, manifest, snapshot, type Snapshot } from '@/models/book-format';
import {
  additionalFiles,
  compatible,
  gitManifest,
  onlyDives,
  reader,
  remoteBook,
  type Extract,
} from './managed';

const root = vi.hoisted(() => ({ path: '' }));
vi.mock('expo-file-system', async () =>
  (await import('../../../tests/harness/filesystem')).filesystem(root),
);
beforeAll(() => {
  root.path = mkdtempSync(join(tmpdir(), 'managed-'));
});
afterAll(() => rmSync(root.path, { recursive: true, force: true }));

const id = '12345678-1234-4123-a123-123456789abc';
const data = strToU8('<divelog/>');
const picture = 'attachments/equipment/a.jpg';
const files = snapshot(
  id,
  data,
  [{ id, name: 'Wing', price: '12', files: [picture] }],
  [{ id, name: 'Kit', itemIds: [id] }],
  { [picture]: data },
);

let next = 0;
/** The files as a book on disk. */
function onDisk(book: Snapshot): Directory {
  const directory = join(root.path, `book-${next++}`);
  for (const [path, bytes] of Object.entries(book)) {
    mkdirSync(dirname(join(directory, path)), { recursive: true });
    writeFileSync(join(directory, path), bytes);
  }
  return new Directory(directory);
}
/** A repository holding these files. */
function repository(committed: Snapshot): { extract: Extract; read: ReturnType<typeof reader> } {
  const extract: Extract = async (_, path, destination) => {
    if (committed[path]) writeFileSync(destination.uri, committed[path]);
    return path in committed;
  };
  return { extract, read: reader(extract, new File(root.path, 'scratch')) };
}
/** The files as they are committed when the logbook is `book/legacy.xml`. */
const committed = Object.fromEntries(
  Object.entries(files).map(([path, bytes]) => [
    path === 'logbook.ssrf' ? 'book/legacy.xml' : 'book/' + path,
    path === 'manifest.json' ? gitManifest(bytes, 'book/legacy.xml') : bytes,
  ]),
);
async function fetched(from: Snapshot, path = 'book/legacy.xml') {
  const { extract, read } = repository(from);
  const book = new Directory(root.path, `fetched-${next++}`);
  const dives = new File(root.path, 'dives');
  writeFileSync(dives.uri, data);
  return (await remoteBook(extract, read, 'head', path, dives, book)) ? book : null;
}

it('keeps a custom legacy path and commits sibling files including attachment removals', async () => {
  expect(await fetched({})).toBeNull();
  const empty = repository({}).read;
  const local = '/local/logbook.ssrf';
  const book = manifest(files['manifest.json']);
  const changes = await additionalFiles(empty, 'old', 'book/legacy.xml', local, book);
  expect(changes).toContainEqual({
    pathInRepo: 'book/manifest.json',
    source: '/local/manifest.json',
  });
  expect(changes).toContainEqual({ pathInRepo: 'book/' + picture, source: '/local/' + picture });
  expect(changes.some(({ pathInRepo }) => pathInRepo.endsWith('.zip'))).toBe(false);

  expect(readBook((await fetched(committed))!.uri)).toEqual(files);
  await expect(fetched(committed, 'book/other.xml')).rejects.toThrow();
  const without = manifest(snapshot(id, data)['manifest.json']);
  const removal = await additionalFiles(
    repository(committed).read,
    'new',
    'book/legacy.xml',
    local,
    without,
  );
  expect(removal.at(-1)).toEqual({ pathInRepo: 'book/' + picture, source: null });
  // Nothing that was read on the way is left behind.
  expect(readdirSync(root.path)).not.toContain('scratch');
});

it('refuses incomplete sets, foreign identities, collisions and divergent sidecars', async () => {
  const ours = onDisk(files);
  expect(await compatible(ours, onDisk(files), true)).toBe(true);
  expect(await compatible(ours, onDisk(snapshot(id, data)), true)).toBe(false);
  expect(await compatible(ours, onDisk(snapshot(id, data)), false)).toBe(true);
  expect(await compatible(ours, onDisk(snapshot(id.slice(0, -1) + 'd', data)), false)).toBe(false);
  // Other dives are what a merge is for; another picture of the same size is not.
  expect(await compatible(ours, onDisk({ ...files, 'logbook.ssrf': strToU8('<other/>') }), true)).toBe(
    true,
  );
  expect(await compatible(ours, onDisk({ ...files, [picture]: strToU8('<DIVELOG/>') }), true)).toBe(
    false,
  );

  const { [`book/${picture}`]: _, ...incomplete } = committed;
  await expect(fetched(incomplete)).rejects.toThrow(/Incomplete/);
  await expect(fetched({ 'book/equipment.json': data })).rejects.toThrow(/Unmanaged/);
  await expect(
    additionalFiles(
      repository({ 'equipment.json': data }).read,
      'old',
      'logbook.ssrf',
      '/local/logbook.ssrf',
      manifest(files['manifest.json']),
    ),
  ).rejects.toThrow(/Unmanaged/);
});

it('tells a book of dives alone from one with equipment, lists or attachments', () => {
  const bare = snapshot(id, data);
  const list = { id, name: 'Trip', template: false, lines: [] };
  expect(onlyDives(onDisk(bare))).toBe(true);
  expect(onlyDives(onDisk(files))).toBe(false);
  expect(
    onlyDives(onDisk({ ...bare, 'configurations.json': encodeConfigurations([], [list]) })),
  ).toBe(false);
});
