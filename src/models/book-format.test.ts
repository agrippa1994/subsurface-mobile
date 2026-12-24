// AI-generated (Claude)
import { applyConfiguration } from '@/models/gear';
import { expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { snapshot, validate } from '@/models/book-format';
import { archiveLimit } from '@/models/book-zip';
import { archive, unarchive } from '../../tests/harness/backup';

const id = '12345678-1234-4123-a123-123456789abc';
const item = '12345678-1234-4123-a123-123456789abd';
const config = { id, name: 'Travel', itemIds: [item] };
const files = snapshot(
  id,
  strToU8('<divelog>\r\n</divelog>'),
  [{ id: item, name: 'Flügel' }],
  [config],
  { 'attachments/receipts/a.pdf': new Uint8Array([0, 255]) },
);
it('round trips the exact SSRF, Unicode metadata and attachments', () => {
  expect({ ...unarchive(archive(files)) }).toEqual(files);
});
it('rejects unknown versions, duplicate/missing files, unsafe names and damaged data', () => {
  const zip = archive(files);
  zip[80] ^= 1;
  expect(() => unarchive(zip)).toThrow();
  expect(() => unarchive({ length: archiveLimit + 1 } as Uint8Array)).toThrow();
  expect(() =>
    unarchive(zipSync({ ...files, '../secrets': new Uint8Array() }, { level: 0 })),
  ).toThrow();
  expect(() =>
    validate({ ...files, 'equipment.json': strToU8('{"version":2,"items":[]}') }),
  ).toThrow();
  expect(() => validate({ 'manifest.json': files['manifest.json'] })).toThrow();
  expect(() =>
    snapshot(id, files['logbook.ssrf'], [
      { id, name: 'a' },
      { id, name: 'b' },
    ]),
  ).toThrow();
});
it('copies item references into tags without rewriting unknown gear or user tags', () => {
  const tags = ['reef', 'gear:' + id, 'gear:legacy'];
  const template = { ...config, itemIds: [item] };
  const result = applyConfiguration(tags, template);
  template.itemIds.length = 0;
  expect(result).toEqual([...tags, 'gear:' + item]);
  expect(applyConfiguration(result, config)).toEqual(result);
});
