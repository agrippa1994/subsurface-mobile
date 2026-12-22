// AI-generated (Claude)
import { QueryClient } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import { setPersistTarget } from '../logbook-persist';
import { queryKeys } from '../query-keys';
import { uploadAndTag } from './upload';

const native = vi.hoisted(() => ({
  getDive: vi.fn(),
  updateDive: vi.fn(),
  saveToXML: vi.fn(),
}));
vi.mock('../../../modules/ssrf-core/src', () => native);

it('retries local bookkeeping without repeating the upload or overwriting edited tags', async () => {
  const client = new QueryClient();
  client.setQueryData(queryKeys.log(), { path: '/log' });
  client.setQueryData(queryKeys.ssiLogbook(), { nextNumber: 8 });
  client.setQueryData(queryKeys.ssiDownload(), { dives: [] });
  setPersistTarget('/log');
  native.saveToXML.mockImplementationOnce(() => { throw new Error('disk full'); });
  const upload = vi.fn(async () => {
    native.getDive.mockReturnValueOnce({ tags: ['new'] }).mockReturnValue({ tags: ['new', 'ssi'] });
  });
  const result = await uploadAndTag(client, 1, upload);
  if (result.saved) throw new Error('expected disk failure');
  expect(client.getQueryData(queryKeys.ssiLogbook())).toBeUndefined();
  expect(client.getQueryState(queryKeys.ssiDownload())?.isInvalidated).toBe(true);
  expect(native.updateDive.mock.calls[0][1].tags).toEqual(['new', 'ssi']);
  await result.retryLocal();
  expect(upload).toHaveBeenCalledOnce();
  expect(native.updateDive).toHaveBeenCalledOnce();
  expect(native.saveToXML).toHaveBeenCalledTimes(2);
  client.setQueryData(queryKeys.log(), { path: '/log' });
  await expect(result.retryLocal()).rejects.toThrow('logbook changed');
  expect(native.getDive).toHaveBeenCalledTimes(2);
});
