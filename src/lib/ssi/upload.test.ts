// AI-generated (Claude)
import { QueryClient } from '@tanstack/react-query';
import { beforeEach, expect, it, vi } from 'vitest';
import { flush, hasPendingChanges, setPersistTarget } from '../logbook-persist';
import { queryKeys } from '../query-keys';
import { uploadAndTag } from './upload';

const native = vi.hoisted(() => ({
  getDive: vi.fn(),
  updateDive: vi.fn(),
  saveToXML: vi.fn(),
}));
vi.mock('../../../modules/ssrf-core/src', () => native);
vi.mock('../logbook-load', () => ({ ensureLogbookLoaded: async () => undefined }));

beforeEach(async () => {
  vi.resetAllMocks();
  setPersistTarget('/log');
  await flush().catch(() => undefined);
  native.saveToXML.mockClear();
});

it('tags the dive as it is after the upload, and leaves a failed write to the next save', async () => {
  const client = new QueryClient();
  client.setQueryData(queryKeys.ssiLogbook(), { nextNumber: 8 });
  client.setQueryData(queryKeys.ssiDownload(), { dives: [] });
  native.saveToXML.mockImplementationOnce(() => {
    throw new Error('disk full');
  });
  const upload = vi.fn(async () => {
    native.getDive.mockReturnValue({ tags: ['new'] });
  });
  await expect(uploadAndTag(client, 1, upload)).resolves.toEqual({ tagged: true });
  expect(client.getQueryData(queryKeys.ssiLogbook())).toBeUndefined();
  expect(client.getQueryState(queryKeys.ssiDownload())?.isInvalidated).toBe(true);
  expect(native.updateDive.mock.calls[0][1].tags).toEqual(['new', 'ssi']);
  expect(hasPendingChanges()).toBe(true);
});

it('retries the tag without repeating the upload', async () => {
  const client = new QueryClient();
  native.getDive.mockReturnValue({ tags: ['new'] });
  native.updateDive.mockImplementationOnce(() => {
    throw new Error('sync running');
  });
  const upload = vi.fn(async () => undefined);
  const result = await uploadAndTag(client, 1, upload);
  if (result.tagged) throw new Error('expected the tag to be missing');
  expect(result.error).toEqual(new Error('sync running'));
  await result.retry();
  expect(upload).toHaveBeenCalledOnce();
  expect(native.updateDive).toHaveBeenCalledTimes(2);
  // Tagged by now, by whatever hand.
  native.getDive.mockReturnValue({ tags: ['new', 'ssi'] });
  await result.retry();
  expect(native.updateDive).toHaveBeenCalledTimes(2);
  // The same file, loaded again.
  setPersistTarget('/log');
  await expect(result.retry()).rejects.toThrow('logbook changed');
});
