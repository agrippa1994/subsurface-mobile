// AI-generated (Claude)
import { QueryClient } from '@tanstack/react-query';
import { beforeEach, expect, it, vi } from 'vitest';
import { savePhotoMatches } from './save-photo-matches';
import { setPersistTarget } from './logbook-persist';

const native = vi.hoisted(() => ({
  getHistoryState: () => ({ revision: 1 }),
  linkDiveMedia: vi.fn(),
  getDive: vi.fn(),
  saveToXML: vi.fn(),
}));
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

it('preserves and reports the completed portion of a legacy batch', async () => {
  native.linkDiveMedia.mockImplementation(() => {
    throw new Error('second dive failed');
  });
  native.getDive
    .mockReturnValueOnce({ pictures: groups[0].add })
    .mockReturnValueOnce({ pictures: [] });
  const result = await savePhotoMatches(client, groups);
  expect(result).toMatchObject({ link: { kind: 'partial', linked: 1 }, total: 2 });
  expect(native.saveToXML).toHaveBeenCalledExactlyOnceWith('/logbook.ssrf');
  expect(refresh).toHaveBeenCalledOnce();
});

it('checks offsets and avoids writing when no requested links were applied', async () => {
  native.linkDiveMedia.mockImplementation(() => {
    throw new Error('invalid');
  });
  native.getDive.mockReturnValue({ pictures: [{ ...groups[0].add[0], offsetSec: 900 }] });
  expect((await savePhotoMatches(client, groups)).link).toMatchObject({ linked: 0 });
  expect(native.saveToXML).not.toHaveBeenCalled();
});

it('recognizes a late error after all links reached the log and never reapplies them', async () => {
  native.linkDiveMedia.mockImplementation(() => {
    throw new Error('reply failed');
  });
  native.getDive.mockImplementation((id: number) => ({ pictures: groups[id - 1].add }));
  const result = await savePhotoMatches(client, groups);
  expect(result).toMatchObject({ link: { kind: 'complete', linked: 2 }, total: 2 });
  expect(native.linkDiveMedia).toHaveBeenCalledOnce();
  expect(native.saveToXML).toHaveBeenCalledOnce();
});

it('distinguishes a disk failure from a failed refresh', async () => {
  native.saveToXML.mockImplementationOnce(() => {
    throw new Error('disk full');
  });
  expect((await savePhotoMatches(client, groups)).write).toBeDefined();
  refresh.mockRejectedValueOnce(new Error('list failed'));
  expect((await savePhotoMatches(client, groups)).refresh).toBeDefined();
  expect(native.saveToXML).toHaveBeenCalledTimes(2);
  expect(refresh).toHaveBeenCalledTimes(2);
});

it('retries only the failed write and refuses a different logbook', async () => {
  native.saveToXML.mockImplementationOnce(() => { throw new Error('disk full'); });
  const result = await savePhotoMatches(client, groups);
  setPersistTarget('/other');
  expect(await result.write?.retry()).toBe(false);
  setPersistTarget('/logbook.ssrf');
  expect(await result.write?.retry()).toBe(true);
  expect(native.linkDiveMedia).toHaveBeenCalledOnce();
  expect(native.saveToXML).toHaveBeenCalledTimes(2);
});
