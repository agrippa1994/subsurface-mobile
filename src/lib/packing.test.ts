import { expect, it } from 'vitest';
import { strToU8 } from 'fflate';
import { compose, merge, paste } from './packing';
import {
  archive,
  unarchive,
  encodeConfigurations,
  decodeConfigurations,
  emptyMetadata,
  snapshot,
} from './portable';
import { remoteSnapshot } from './git/managed';

const id = '12345678-1234-4123-a123-123456789abc';
const base = {
  id,
  name: 'Base',
  template: true,
  lines: paste('• Mask\r\n- [x] Fins\n☑ Mask', 'Travel'),
};
it('copies only selected templates and strips list markers', () => {
  const packing = [
    base,
    { ...base, id: 'n', lines: paste('☐ Suit\n✓ Gloves\n- Boots\n[ ] Boot socks') },
    { ...base, id: 'd', lines: paste('Drysuit\nDry gloves') },
  ];
  const lines = compose({ packing, items: [], configurations: [] }, [id, 'n'], [], []);
  expect(lines.map((l) => l.label)).toEqual([
    'Mask',
    'Fins',
    'Suit',
    'Gloves',
    'Boots',
    'Boot socks',
  ]);
  lines[0].packed = true;
  expect(base.lines[0]).toEqual({ label: 'Mask', section: 'Travel', packed: false });
});
it('keeps distinct identical gear and de-duplicates normalized text', () => {
  const lines = compose(
    {
      items: ['a', 'b'].map((id) => ({ id, name: 'Dive light' })),
      configurations: [{ id, name: 'Night', itemIds: ['a', 'b'] }],
    },
    [],
    [id],
    ['b'],
  );
  expect(merge([...paste(' DIVE   light\nMask\n mask '), ...lines]).map((i) => i.gear)).toEqual([
    undefined,
    'a',
    'b',
  ]);
});
it('round trips through ZIP and Git and rejects packed templates', async () => {
  const files = snapshot(id, strToU8('log'));
  expect(decodeConfigurations(files['configurations.json']).packing).toEqual([]);
  expect(emptyMetadata(files)).toBe(true);
  files['configurations.json'] = encodeConfigurations([], [base]);
  expect(emptyMetadata(files)).toBe(false);
  const zip = unarchive(archive(files));
  const git = await remoteSnapshot(
    async (_, path) => zip[path],
    'HEAD',
    'logbook.ssrf',
    zip['logbook.ssrf'],
  );
  expect(decodeConfigurations(git!['configurations.json']).packing).toEqual([base]);
  expect(() =>
    decodeConfigurations(
      encodeConfigurations([], [{ ...base, lines: [{ ...base.lines[0], packed: true }] }]),
    ),
  ).toThrow();
});
