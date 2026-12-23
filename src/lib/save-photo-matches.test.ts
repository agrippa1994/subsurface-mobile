// AI-generated (Claude)
import { QueryClient } from '@tanstack/react-query';
import { beforeEach, expect, it, vi } from 'vitest';
import { savePhotoMatches } from './save-photo-matches';
import { setPersistTarget } from './logbook-persist';

const native = vi.hoisted(() => ({ updateDives: vi.fn(), saveToXML: vi.fn() }));
vi.mock('../../modules/ssrf-core/src', () => native);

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
  expect(await savePhotoMatches(client, groups)).toMatchObject({ saved: true });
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
  await expect(savePhotoMatches(client, groups)).rejects.toThrow('invalid');
  expect(native.saveToXML).not.toHaveBeenCalled();
});
