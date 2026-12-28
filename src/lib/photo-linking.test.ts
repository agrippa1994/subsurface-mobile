// AI-generated (Claude)
import { QueryClient } from '@tanstack/react-query';
import { beforeEach, expect, it, vi } from 'vitest';
import { linkPhotos } from './photo-linking';
import { logbookStamp, markChanged, setPersistTarget } from './logbook-persist';

const native = vi.hoisted(() => ({ updateDives: vi.fn(), saveToXML: vi.fn() }));
vi.mock('../../modules/ssrf-core/src', () => native);
vi.mock('./logbook-load', () => ({ ensureLogbookLoaded: async () => undefined }));

const groups = [1, 2].map((id) => ({
  id,
  add: [{ filename: 'ssrf-photos://v1/local/' + id, offsetSec: id }],
}));
const client = new QueryClient();
const refresh = vi.spyOn(client, 'invalidateQueries');

beforeEach(() => {
  vi.resetAllMocks();
  setPersistTarget('/logbook.ssrf');
  refresh.mockResolvedValue(undefined);
});

it('links every group in one batch that owns its photos, and writes it', async () => {
  expect(await linkPhotos(client, { stamp: logbookStamp(), groups })).toBeUndefined();
  expect(native.updateDives).toHaveBeenCalledExactlyOnceWith(
    groups.map(({ id, add }) => ({ id, patch: { media: { add } } })),
    { exclusive: true, historyKind: 'linkDiveMedia' },
  );
  expect(native.saveToXML).toHaveBeenCalledExactlyOnceWith('/logbook.ssrf');
  expect(refresh).toHaveBeenCalledOnce();
});

it('writes nothing when the module refuses, which it does for all or none', async () => {
  native.updateDives.mockImplementation(() => {
    throw new Error('invalid');
  });
  await expect(linkPhotos(client, { stamp: logbookStamp(), groups })).rejects.toThrow('invalid');
  expect(native.saveToXML).not.toHaveBeenCalled();
});

it('links nothing once the logbook has moved on from the review', async () => {
  const stamp = logbookStamp();
  markChanged();
  await expect(linkPhotos(client, { stamp, groups })).rejects.toThrow(/changed/i);
  expect(native.updateDives).not.toHaveBeenCalled();
});
