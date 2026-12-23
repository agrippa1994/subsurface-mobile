// AI-generated (Claude)
// The steps every change to the logbook takes. The native module is mocked.

import { QueryClient } from '@tanstack/react-query';
import { beforeEach, expect, it, vi } from 'vitest';

import { flush, hasPendingChanges, setPersistTarget, subscribeSaveFailures } from './logbook-persist';
import { commitLogbook } from './logbook-write';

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
  await expect(commitLogbook(client, change, { applied })).resolves.toBe(7);
  expect(steps).toEqual(['change', 'applied', 'save', 'reread']);
  expect(hasPendingChanges()).toBe(false);
});

it('marks a change for saving in the same breath', async () => {
  const commit = commitLogbook(client, change);
  expect(hasPendingChanges()).toBe(true);
  await commit;
});

it('resets what was read when ids do not hold, which the result may say', async () => {
  await commitLogbook(client, async () => 1, { refresh: 'reset' });
  await commitLogbook(client, () => 1, { refresh: (result) => (result ? 'reset' : 'reread') });
  expect(steps).toEqual(['save', 'reset', 'save', 'reset']);
});

it('does nothing more for a change that was refused, or that changed nothing', async () => {
  await expect(commitLogbook(client, diskFull)).rejects.toThrow();
  await commitLogbook(client, () => 0, { changed: (count) => count > 0 });
  expect(steps).toEqual([]);
  expect(hasPendingChanges()).toBe(false);
});

// A caller that took this for a failure would make the change again: the same dive twice.
it('succeeds when only the file could not be written, and has that told once', async () => {
  const failures: unknown[] = [];
  const unsubscribe = subscribeSaveFailures((error) => failures.push(error));
  saveToXML.mockImplementationOnce(diskFull);
  await expect(commitLogbook(client, change)).resolves.toBe(7);
  unsubscribe();
  expect(steps).toEqual(['change', 'reread']);
  expect(failures).toEqual([new Error('disk full')]);
  expect(hasPendingChanges()).toBe(true);
  // The next write takes it along, without the change being made again.
  await flush();
  expect(steps).toEqual(['change', 'reread', 'save']);
  expect(hasPendingChanges()).toBe(false);
});
