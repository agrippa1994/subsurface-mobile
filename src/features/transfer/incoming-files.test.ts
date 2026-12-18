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

it('serializes different providers offering the same filename and deduplicates queued deliveries', async () => {
  const queue = new IncomingFiles();
  let release!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  const first = queue.offer('content://one/log.ssrf', async () => {
    await waiting;
    return 'cancelled';
  });
  const process = vi.fn(async () => 'success' as const);
  const second = queue.offer('content://two/log.ssrf', process);
  expect(await queue.offer('content://two/log.ssrf', process)).toBeUndefined();
  expect(process).not.toHaveBeenCalled();
  release();
  expect(await first).toBe('cancelled');
  expect(await second).toBe('success');
  expect(process).toHaveBeenCalledOnce();
});
