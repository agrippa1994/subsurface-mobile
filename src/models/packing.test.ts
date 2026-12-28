// AI-generated (Claude)
import { expect, it } from 'vitest';
import { strToU8 } from 'fflate';
import { compose, merge, paste } from '@/models/packing';
import { encodeConfigurations, decodeConfigurations, snapshot } from '@/models/book-format';
import { archive, unarchive } from '../../tests/harness/backup';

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
      packing: [],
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
it('round trips through ZIP and rejects packed templates', () => {
  const files = snapshot(id, strToU8('log'));
  expect(decodeConfigurations(files['configurations.json']).packing).toEqual([]);
  files['configurations.json'] = encodeConfigurations([], [base]);
  const zip = unarchive(archive(files));
  expect(decodeConfigurations(zip['configurations.json']).packing).toEqual([base]);
  expect(() =>
    decodeConfigurations(
      encodeConfigurations([], [{ ...base, lines: [{ ...base.lines[0], packed: true }] }]),
    ),
  ).toThrow();
});
