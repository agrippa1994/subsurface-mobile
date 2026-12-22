// AI-generated (Claude)
// The batch behind every multi-dive edit: all or nothing in the log, and no
// success reported before the file is written. The native module is mocked.

import { beforeEach, expect, it, vi } from 'vitest';
import type { Dive } from '@/models';

const native = vi.hoisted(() => ({
  dives: [] as { id: number; when: number; tags: string[]; notes?: string }[],
  fail: new Set<number>(),
}));
const saveToXML = vi.fn();
vi.mock('../../modules/ssrf-core/src', () => ({
  saveToXML: (path: string) => saveToXML(path),
  listDives: () => native.dives,
  // All or none, as the module does it (tests/undo-redo.test.ts).
  updateDives: vi.fn((rows: { id: number; patch: { tags: string[] } }[]) => {
    if (rows.some(({ id }) => native.fail.has(id))) throw new Error('core refused');
    return rows.map(({ id, patch }) => {
      const dive = native.dives.find((d) => d.id === id)!;
      dive.tags = patch.tags;
      return dive;
    });
  }),
}));

const { assignReviewed, commitDiveChanges, DiveWriteError } = await import('./dive-changes');
const persist = await import('./logbook-persist');
const core = await import('../../modules/ssrf-core/src');

const a = '12345678-1234-4123-a123-123456789aaa';
const dive = (id: number, tags: string[] = []) => ({ id, when: 1000 + id, tags });
const reviewOf = (dives: typeof native.dives) => ({
  session: persist.logbookRevision().session,
  dives: dives.map((d) => ({ id: d.id, when: d.when, gear: [] })),
});

beforeEach(async () => {
  native.dives = [dive(1), dive(2), dive(3)];
  native.fail.clear();
  persist.setPersistTarget('/logbook.ssrf');
  await persist.flush().catch(() => undefined);
  saveToXML.mockReset();
  vi.mocked(core.updateDives).mockClear();
});

it('changes every reviewed dive and writes before it resolves', async () => {
  const done = await assignReviewed(reviewOf(native.dives), [a]);
  expect(done.map((d: Dive) => d.id)).toEqual([1, 2, 3]);
  expect(core.updateDives).toHaveBeenCalledOnce();
  expect(saveToXML).toHaveBeenCalledOnce();
  expect(native.dives.every((d) => d.tags.includes('gear:' + a))).toBe(true);
});

it('reports nothing changed, and saves nothing, when a dive is refused', async () => {
  native.fail.add(2);
  const error = await assignReviewed(reviewOf(native.dives), [a]).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(DiveWriteError);
  expect((error as InstanceType<typeof DiveWriteError>).kind).toBe('refused');
  expect(native.dives.every((d) => d.tags.length === 0)).toBe(true);
  expect(saveToXML).not.toHaveBeenCalled();
});

it('names the changed dives when the disk write fails, and a retry saves them', async () => {
  saveToXML.mockImplementationOnce(() => {
    throw new Error('disk full');
  });
  const error = (await assignReviewed(reviewOf(native.dives), [a]).catch(
    (e: unknown) => e,
  )) as InstanceType<typeof DiveWriteError>;
  expect(error.kind).toBe('not-saved');
  expect(error.ids).toEqual([1, 2, 3]);
  // Nothing left to change; the retry still finishes the save.
  expect(await commitDiveChanges([])).toEqual([]);
  expect(saveToXML).toHaveBeenCalledTimes(2);
});

it('refuses a review made in another logbook or of dives that changed since', async () => {
  const review = reviewOf(native.dives);
  native.dives[1].tags = ['gear:' + a];
  await expect(assignReviewed(review, [a])).rejects.toThrow(/changed/);
  persist.setPersistTarget('/other.ssrf');
  await expect(assignReviewed(reviewOf([]), [a])).resolves.toEqual([]);
  await expect(assignReviewed(review, [a])).rejects.toThrow(/changed/);
  expect(core.updateDives).not.toHaveBeenCalled();
});

it('accepts a review across a harmless refetch', async () => {
  const review = reviewOf(native.dives);
  native.dives = native.dives.map((d) => ({ ...d, notes: 'edited' }));
  await expect(assignReviewed(review, [a])).resolves.toHaveLength(3);
});
