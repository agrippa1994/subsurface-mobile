// AI-generated (Codex)
import { expect, it } from 'vitest';
import { strToU8 } from 'fflate';
import { snapshot } from '../portable';
import { additionalFiles, compatible, gitManifest, remoteSnapshot } from './managed';

const id = '12345678-1234-4123-a123-123456789abc';
const data = strToU8('<divelog/>');
const files = snapshot(
  id,
  data,
  [{ id, name: 'Wing', price: '12', files: ['attachments/equipment/a.jpg'] }],
  [{ id, name: 'Kit', itemIds: [id] }],
  { 'attachments/equipment/a.jpg': data },
);
const read = async (_: string, path: string) =>
  path === 'book/manifest.json'
    ? gitManifest(files['manifest.json'], 'book/legacy.xml')
    : (files[path.slice(5)] ?? null);
it('keeps a custom legacy path and commits sibling files including attachment removals', async () => {
  const none = async () => null;
  expect(await remoteSnapshot(none, 'old', 'book/legacy.xml', data)).toBeNull();
  const pairs = await additionalFiles(none, 'old', 'book/legacy.xml', '/local/logbook.ssrf', files);
  expect(pairs).toContain('book/manifest.json');
  expect(pairs).toContain('/local/attachments/equipment/a.jpg');
  expect(pairs.some((p) => p.endsWith('.zip'))).toBe(false);
  expect(await remoteSnapshot(read, 'new', 'book/legacy.xml', data)).toEqual(files);
  await expect(remoteSnapshot(read, 'new', 'book/other.xml', data)).rejects.toThrow();
  expect(
    (
      await additionalFiles(
        read,
        'new',
        'book/legacy.xml',
        '/local/logbook.ssrf',
        snapshot(id, data),
      )
    ).slice(-2),
  ).toEqual(['book/attachments/equipment/a.jpg', '']);
});
it('refuses incomplete sets, foreign identities, collisions and divergent sidecars', async () => {
  expect(compatible(files, snapshot(id, data), true)).toBe(false);
  expect(compatible(files, snapshot(id.slice(0, -1) + 'd', data), false)).toBe(false);
  await expect(
    remoteSnapshot(
      async (_, p) => (p === 'manifest.json' ? files[p] : null),
      'head',
      'logbook.ssrf',
      data,
    ),
  ).rejects.toThrow();
  await expect(
    additionalFiles(
      async (_, p) => (p === 'equipment.json' ? data : null),
      'old',
      'logbook.ssrf',
      '/local/logbook.ssrf',
      files,
    ),
  ).rejects.toThrow();
});
