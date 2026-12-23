// AI-generated (Claude)
// The steps every change to the logbook takes. The native module is mocked.

import { QueryClient } from '@tanstack/react-query';
import { beforeEach, expect, it, vi } from 'vitest';

import { flush, hasPendingChanges, schedulePersist, setPersistTarget } from './logbook-persist';
import { commitLogbook, orThrow } from './logbook-write';

const steps = vi.hoisted(() => [] as string[]);
const saveToXML = vi.hoisted(() => vi.fn());
vi.mock('../../modules/ssrf-core/src', () => ({ saveToXML }));

const client = new QueryClient();
vi.spyOn(client, 'invalidateQueries').mockImplementation(async () => void steps.push('reread'));
vi.spyOn(client, 'resetQueries').mockImplementation(async () => void steps.push('reset'));
const change = () => {
  steps.push('change');
  return 7;
};
const diskFull = () => {
  throw new Error('disk full');
};

beforeEach(async () => {
  setPersistTarget('/logbook.ssrf');
  saveToXML.mockReset().mockImplementation(() => void steps.push('save'));
  await flush();
  steps.length = 0;
});

it('changes, saves and re-reads, in that order', async () => {
  const applied = () => void steps.push('applied');
  await expect(commitLogbook(client, change, { save: 'now', applied })).resolves.toEqual({
    result: 7,
    saved: true,
  });
  expect(steps).toEqual(['change', 'applied', 'save', 'reread']);
});

it('leaves the save to the debounce unless told otherwise, but marks it at once', async () => {
  const commit = commitLogbook(client, change);
  expect(hasPendingChanges()).toBe(true);
  await commit;
  expect(steps).toEqual(['change', 'reread']);
});

it('resets what was read when ids do not hold, which the result may say', async () => {
  await commitLogbook(client, async () => 1, { refresh: 'reset' });
  await commitLogbook(client, () => 1, { refresh: (result) => (result ? 'reset' : 'reread') });
  expect(steps).toEqual(['reset', 'reset']);
});

it('does nothing more for a change that was refused, or that changed nothing', async () => {
  await expect(commitLogbook(client, diskFull, { save: 'now' })).rejects.toThrow();
  await commitLogbook(client, () => 0, { save: 'now', changed: (count) => count > 0 });
  expect(steps).toEqual([]);
  expect(hasPendingChanges()).toBe(false);
});

it('says so when the file could not be written, and retries the file alone', async () => {
  saveToXML.mockImplementationOnce(diskFull).mockImplementationOnce(diskFull);
  const commit = await commitLogbook(client, change, { save: 'now' });
  if (commit.saved) throw new Error('expected a failure');
  expect(() => orThrow(commit)).toThrow('disk full');
  expect(steps).toEqual(['change', 'reread']);
  await expect(commit.retry()).rejects.toThrow('disk full');
  await expect(commit.retry()).resolves.toBe(true);
  expect(steps).toEqual(['change', 'reread', 'save']);
});

it('has nothing to retry once the logbook moved on or another was opened', async () => {
  saveToXML.mockImplementation(diskFull);
  const first = await commitLogbook(client, change, { save: 'now' });
  schedulePersist();
  expect(!first.saved && (await first.retry())).toBe(false);
  const second = await commitLogbook(client, change, { save: 'now' });
  setPersistTarget('/logbook.ssrf');
  expect(!second.saved && (await second.retry())).toBe(false);
});
