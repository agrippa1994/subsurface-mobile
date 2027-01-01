// AI-generated (Claude)
import { QueryClient } from '@tanstack/react-query';
import { beforeEach, expect, it, vi } from 'vitest';
import { summary } from '../../tests/harness/dive-summary';
import { distinctLabels, reviewBulk } from '@/models/bulk-review';
import { toggleGear } from '@/models/bulk-edit';
import { commitBulk } from './bulk-write';
import { logbookStamp, setPersistTarget, flush, hasPendingChanges } from './logbook-persist';
import { withLogbookReplacement, LogbookLockedError } from '../../modules/ssrf-core/src';

const call = vi.hoisted(() => vi.fn((_method: string) => JSON.stringify({ ok: true, result: [] })));
vi.mock('../../modules/ssrf-core/src/SsrfCoreModule', () => ({ default: {} }));
vi.mock('../../modules/ssrf-core/src/native', () => ({}));
vi.mock('../../modules/ssrf-core/src/core/api/api', () => ({ call, callAsync: call }));
vi.mock('./logbook-load', () => ({ ensureLogbookLoaded: async () => undefined }));
const client = new QueryClient();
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
    logbookStamp(),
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
  await expect(commitBulk(client, review(), () => 'B')).rejects.toThrow('inventory');
  expect(call).not.toHaveBeenCalled();
});
it('keeps duplicate names distinguishable and canceling a preview writes nothing', () => {
  const lookup = new Map(items);
  const snapshot = reviewBulk(
    all,
    all,
    { gear, add: 'Light', siteUuid: 2 },
    logbookStamp(),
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
    reviewBulk(all, all, { minutes: '0' }, logbookStamp(), labels, items, String),
  ).toThrow('empty');
});
it('respects the write lock and skips inventory for unrelated edits', async () => {
  const snapshot = reviewBulk(all, all, { buddy: 'Sam' }, logbookStamp(), labels, items, String);
  const inventory = vi.fn();
  await withLogbookReplacement('Busy', async () => {
    await expect(commitBulk(client, snapshot, inventory)).rejects.toBeInstanceOf(LogbookLockedError);
    expect(call).not.toHaveBeenCalled();
  });
  await expect(commitBulk(client, snapshot, inventory)).resolves.toEqual([]);
  expect(inventory).not.toHaveBeenCalled();
});
it('keeps an unsaved edit pending and prevents reapplying a stale offset', async () => {
  const snapshot = reviewBulk(all, all, { minutes: '1' }, logbookStamp(), labels, items, String);
  call
    .mockReturnValueOnce(JSON.stringify({ ok: true, result: [] }))
    .mockReturnValueOnce(JSON.stringify({ ok: false, error: 'disk' }));
  await expect(commitBulk(client, snapshot, vi.fn())).resolves.toEqual([]);
  expect(hasPendingChanges()).toBe(true);
  await expect(commitBulk(client, snapshot, vi.fn())).rejects.toThrow('stale');
  await flush();
  expect(call.mock.calls.map(([method]) => method)).toEqual(['updateDives', 'saveToXML', 'saveToXML']);
});

it('hands the module whole tag lists, and has it refuse a second owner', async () => {
  await commitBulk(client, review(), () => 'A');
  const [, args] = call.mock.calls[0] as unknown as [string, string];
  expect(JSON.parse(args)).toMatchObject({
    rows: [{ id: 1, before: { number: 1 }, patch: { siteUuid: 2, tags: ['Light', 'gear:' + id] } }],
    exclusive: true,
    historyKind: 'bulkEdit',
  });
});
