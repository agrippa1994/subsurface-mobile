// AI-generated (Claude)
import { expect, it, vi } from 'vitest';
import { IncomingFiles } from './incoming-files';

it.each(['failed', 'cancelled', 'success'] as const)('allows redelivery after %s', async result => {
  const queue = new IncomingFiles();
  const process = vi.fn(async () => result);
  const first = queue.offer('file', process);
  expect(await queue.offer('file', process)).toBeUndefined();
  expect(await first).toBe(result);
  expect(await queue.offer('file', process)).toBe(result);
  expect(process).toHaveBeenCalledTimes(2);
});

it('releases the URL even when copying rejects', async () => {
  const queue = new IncomingFiles();
  await expect(queue.offer('content://file', async () => { throw new Error('copy'); })).rejects.toThrow('copy');
  expect(await queue.offer('content://file', async () => 'success')).toBe('success');
});
