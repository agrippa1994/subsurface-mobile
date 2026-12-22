import { beforeEach, expect, it, vi } from 'vitest';
import { summary } from '../../tests/harness/dive-summary';
import { distinctLabels, reviewBulk } from '@/models/bulk-review';
import { toggleGear } from '@/models/bulk-edit';
import { commitBulk } from './bulk-write';
import { logbookRevision, setPersistTarget, flush, hasPendingChanges } from './logbook-persist';
import { withLogbookReplacement, LogbookLockedError } from '../../modules/ssrf-core/src';

const call = vi.hoisted(() => vi.fn((_method: string) => JSON.stringify({ ok: true, result: 1 })));
vi.mock('../../modules/ssrf-core/src/SsrfCoreModule', () => ({ default: { call } }));
const id = '12345678-1234-4123-a123-123456789aaa';
const all = [summary({ id: 1, number: 1, when: 10000, siteUuid: 1, siteName: 'Bay' })];
const gear = toggleGear(undefined, 'A', [id]);
const labels = distinctLabels([
  [1, 'Bay'],
  [2, 'Bay'],
]);
const items = distinctLabels([
  [id, 'Light'],
  ['extra', 'Light'],
]);
function review(revision = 'A') {
  return reviewBulk(
    all,
    all,
    { gear, siteUuid: 2, add: 'Light' },
    logbookRevision(),
    labels,
    items,
    String,
    revision,
  );
}
beforeEach(async () => {
  setPersistTarget('/bulk.ssrf');
  await flush().catch(() => undefined);
  call.mockClear();
});
it('rejects inventory changes on both sides of preview', async () => {
  expect(() => review('B')).toThrow('inventory');
  await expect(commitBulk(review(), () => 'B')).rejects.toThrow('inventory');
  expect(call).not.toHaveBeenCalled();
});
it('keeps duplicate names distinguishable and canceling a preview writes nothing', () => {
  const lookup = new Map(items);
  const snapshot = reviewBulk(
    all,
    all,
    { gear, add: 'Light', siteUuid: 2 },
    logbookRevision(),
    labels,
    lookup,
    String,
    'A',
  );
  lookup.clear();
  expect(snapshot.items[0].changes).toEqual([
    { field: 'siteUuid', before: 'Bay (1)', after: 'Bay (2)' },
    { field: 'addTags', before: '—', after: 'Light' },
    { field: 'addGear', before: '—', after: 'Light (' + id + ')' },
  ]);
  expect(call).not.toHaveBeenCalled();
  expect(() =>
    reviewBulk(all, all, { minutes: '0' }, logbookRevision(), labels, items, String),
  ).toThrow('empty');
});
it('respects the write lock and skips inventory for unrelated edits', async () => {
  const snapshot = reviewBulk(all, all, { buddy: 'Sam' }, logbookRevision(), labels, items, String);
  const inventory = vi.fn();
  await withLogbookReplacement('Busy', async () => {
    await expect(commitBulk(snapshot, inventory)).rejects.toBeInstanceOf(LogbookLockedError);
    expect(call).not.toHaveBeenCalled();
  });
  await expect(commitBulk(snapshot, inventory)).resolves.toBe('saved');
  expect(inventory).not.toHaveBeenCalled();
});
it('keeps an unsaved edit pending and prevents reapplying a stale offset', async () => {
  const snapshot = reviewBulk(all, all, { minutes: '1' }, logbookRevision(), labels, items, String);
  call
    .mockReturnValueOnce(JSON.stringify({ ok: true, result: 1 }))
    .mockReturnValueOnce(JSON.stringify({ ok: false, error: 'disk' }));
  await expect(commitBulk(snapshot, vi.fn())).resolves.toBe('unsaved');
  expect(hasPendingChanges()).toBe(true);
  await expect(commitBulk(snapshot, vi.fn())).rejects.toThrow('stale');
  await flush();
  expect(call.mock.calls.map(([method]) => method)).toEqual(['bulkEdit', 'saveToXML', 'saveToXML']);
});
